import type {
  AbsenceCoveragePlanItem,
  DayCoverageEvaluation,
  HaidaiConfigState,
  MonthSchedule,
  Operator,
  TrafficLightStatus,
} from '../types';
import {
  baseAreaCode,
  isAbsenceCell,
  isGroupACDay,
  isRestCell,
  isTrainingCell,
} from './cycle';
import { getAreaMap, getKlOperators, getRotatingOperators } from './rules';

function getCellForDay(month: MonthSchedule | undefined, operatorId: string, dayNum: string): string {
  return (month?.cells?.[operatorId]?.[dayNum] ?? '').trim();
}

export function countLineCoverageForDay(
  month: MonthSchedule | undefined,
  dateKey: string,
  config: HaidaiConfigState,
): Record<string, number> {
  const dayNum = String(Number(dateKey.slice(8, 10)));
  const counts: Record<string, number> = {};
  for (const area of config.areas) {
    if (area.isLineSlot || area.code === 'CORINGA' || area.code === 'A7') {
      counts[area.code] = 0;
    }
  }
  if (!month) return counts;
  for (const op of getRotatingOperators(config.operators)) {
    const raw = getCellForDay(month, op.id, dayNum);
    if (isRestCell(raw) || isAbsenceCell(raw) || isTrainingCell(raw)) continue;
    const code = baseAreaCode(raw);
    counts[code] = (counts[code] ?? 0) + 1;
  }
  return counts;
}

export function getTrafficLightLabel(status: TrafficLightStatus): string {
  switch (status) {
    case 'VERDE':
      return 'VERDE – A reserva Coringa cobre tudo';
    case 'AMARELO_KL':
      return 'AMARELO (KL) – Reserva esgotada; KL assume posição';
    case 'AMARELO_REDUCOES':
      return 'AMARELO (REDUÇÕES) – Aplicar reduções de emergência';
    case 'VERMELHO':
      return 'VERMELHO – EMERGÊNCIA! Seguir plano de contingência';
  }
}

/**
 * Evaluates absence coverage for a given day with an optional simulated list of absent operator IDs.
 * Priority order:
 *   0) Maisena rule: if Maisena titular is absent and backup is working HSR8, backup moves to MAISENA
 *      and backup's HSR8 slot becomes a secondary absence vacancy to cover.
 *   1) Coringa present (preserving HSR8-capable Coringas for HSR8 slots)
 *   2) KL present
 *   3) Editable reduction order (A17-2, A18-2, A6, A10, A9, A5)
 *   4) Emergency plan (VERMELHO)
 */
export function evaluateDayCoverage(
  month: MonthSchedule | undefined,
  dateKey: string,
  config: HaidaiConfigState,
  simulatedAbsentIds: string[] = [],
): DayCoverageEvaluation {
  const dayNum = String(Number(dateKey.slice(8, 10)));
  const areaMap = getAreaMap(config.areas);
  const rotating = getRotatingOperators(config.operators);
  const kls = getKlOperators(config.operators);

  const lineTarget =
    config.lineTarget ||
    config.areas.filter((a) => a.isLineSlot).reduce((sum, a) => sum + a.slotsPerDay, 0) ||
    23;

  // Determine who is absent (existing FALTA in schedule + simulated)
  const absentSet = new Set<string>(simulatedAbsentIds);
  for (const op of rotating) {
    const val = getCellForDay(month, op.id, dayNum);
    if (isAbsenceCell(val)) absentSet.add(op.id);
  }
  for (const kl of kls) {
    const val = getCellForDay(month, kl.id, dayNum);
    if (isAbsenceCell(val)) absentSet.add(kl.id);
  }

  // Also map original scheduled areas before FALTA using persisted absence records when available
  const originalAreaOverride = new Map<string, string>();
  for (const rec of config.absences) {
    if (rec.dateKey === dateKey) {
      originalAreaOverride.set(rec.operatorId, rec.originalArea);
    }
  }

  const lineCounts = countLineCoverageForDay(month, dateKey, config);
  const lineCovered = config.areas
    .filter((a) => a.isLineSlot)
    .reduce((sum, a) => sum + (lineCounts[a.code] ?? 0), 0);

  let reservesPlanned = 0;
  const freeHsr8Reserves: Operator[] = [];
  const freeNonHsr8Reserves: Operator[] = [];

  for (const op of rotating) {
    const raw = getCellForDay(month, op.id, dayNum);
    const code = baseAreaCode(raw);
    if (code === 'CORINGA') {
      reservesPlanned += 1;
      if (!absentSet.has(op.id)) {
        if (op.canHsr8) freeHsr8Reserves.push(op);
        else freeNonHsr8Reserves.push(op);
      }
    }
  }

  const availableKls = kls.filter((kl) => {
    const raw = getCellForDay(month, kl.id, dayNum);
    return !isRestCell(raw) && !isAbsenceCell(raw) && !absentSet.has(kl.id);
  });

  const activeReductions = [...config.reductions]
    .filter((r) => r.available)
    .sort((a, b) => a.order - b.order);

  // Build absence queue (real + simulated)
  interface QueueItem {
    operator: Operator;
    originalArea: string;
    isSecondary: boolean;
    triggeredByAbsentId?: string;
  }

  const queue: QueueItem[] = [];
  const maisenaRule = config.rules.maisena;
  const backupOp = maisenaRule
    ? rotating.find((o) => o.name.toLowerCase() === maisenaRule.backupName.toLowerCase())
    : undefined;

  for (const absId of absentSet) {
    const op = config.operators.find((o) => o.id === absId);
    if (!op) continue;
    const raw = getCellForDay(month, op.id, dayNum);
    const origArea =
      originalAreaOverride.get(op.id) ??
      (isAbsenceCell(raw) ? 'LINHA' : baseAreaCode(raw));
    queue.push({ operator: op, originalArea: origArea, isSecondary: false });
  }

  // Sort queue: MAISENA first, then HSR8 slots, then regular line slots, then non-impacting
  queue.sort((a, b) => {
    const score = (item: QueueItem) => {
      if (item.originalArea === 'MAISENA') return 0;
      if (areaMap.get(item.originalArea)?.isHsr8) return 1;
      if (areaMap.get(item.originalArea)?.isLineSlot) return 2;
      return 3;
    };
    return score(a) - score(b);
  });

  const plan: AbsenceCoveragePlanItem[] = [];
  let usedCoringa = 0;
  let usedKl = 0;
  let usedReductions = 0;
  let uncovered = 0;
  let absencesImpactingLine = 0;

  const remainingHsr8Reserves = [...freeHsr8Reserves];
  const remainingNonHsr8Reserves = [...freeNonHsr8Reserves];
  const remainingKls = [...availableKls];
  const remainingReductions = [...activeReductions];

  const expandedQueue = [...queue];
  for (let i = 0; i < expandedQueue.length; i += 1) {
    const item = expandedQueue[i];
    const op = item.operator;
    const areaCode = baseAreaCode(item.originalArea);
    const area = areaMap.get(areaCode);

    // Determine whether this absence impacts the 23 line slots
    const isNonImpacting =
      op.roleType !== 'OPERATOR' ||
      op.isTrainee ||
      isTrainingCell(item.originalArea) ||
      areaCode === 'CORINGA' ||
      areaCode === 'A7' ||
      areaCode === 'A8' ||
      areaCode === 'KL' ||
      areaCode === '休' ||
      areaCode === '';

    if (isNonImpacting && !item.isSecondary) {
      plan.push({
        absentOperatorId: op.id,
        absentOperatorName: op.name,
        originalArea: areaCode || '-',
        impactsLine: false,
        coveredByType: 'NAO_DESFALCA',
        actionLabel:
          areaCode === 'CORINGA'
            ? 'Reserva ausente (reduz folga do dia)'
            : areaCode === 'A7' || op.isTrainee
              ? 'Treino/apoio (não desfalca os 23 da linha)'
              : 'Não desfalca os 23 da linha',
      });
      continue;
    }

    absencesImpactingLine += 1;

    // Special Maisena backup handoff: if titular is absent and backup is on duty & not absent
    if (
      areaCode === 'MAISENA' &&
      maisenaRule &&
      op.name.toLowerCase() === maisenaRule.primaryName.toLowerCase() &&
      backupOp &&
      !absentSet.has(backupOp.id)
    ) {
      const backupRaw = getCellForDay(month, backupOp.id, dayNum);
      const backupArea = baseAreaCode(backupRaw);
      if (!isRestCell(backupRaw) && !isAbsenceCell(backupRaw) && backupArea !== 'MAISENA') {
        plan.push({
          absentOperatorId: op.id,
          absentOperatorName: op.name,
          originalArea: 'MAISENA',
          impactsLine: true,
          coveredByType: 'BACKUP_MAISENA',
          substituteOperatorId: backupOp.id,
          substituteOperatorName: backupOp.name,
          actionLabel: `${backupOp.name} assume MAISENA; vaga ${backupArea} vira falta a cobrir`,
        });
        expandedQueue.push({
          operator: backupOp,
          originalArea: backupArea,
          isSecondary: true,
          triggeredByAbsentId: op.id,
        });
        continue;
      }
    }

    const needsHsr8 = Boolean(area?.isHsr8);
    const needsMaisena = areaCode === 'MAISENA';

    // Step 1: Try Coringa reserve (preserving HSR8 reserves for HSR8 slots)
    let chosenReserve: Operator | undefined;
    if (needsMaisena) {
      const idx = remainingHsr8Reserves.findIndex((r) => r.canMaisena);
      if (idx >= 0) chosenReserve = remainingHsr8Reserves.splice(idx, 1)[0];
      else {
        const idx2 = remainingNonHsr8Reserves.findIndex((r) => r.canMaisena);
        if (idx2 >= 0) chosenReserve = remainingNonHsr8Reserves.splice(idx2, 1)[0];
      }
    } else if (needsHsr8) {
      if (remainingHsr8Reserves.length > 0) {
        chosenReserve = remainingHsr8Reserves.shift();
      }
    } else {
      // Non-HSR8 slot: prefer non-HSR8 reserve first to preserve HSR8 reserves
      if (remainingNonHsr8Reserves.length > 0) {
        chosenReserve = remainingNonHsr8Reserves.shift();
      } else if (remainingHsr8Reserves.length > 0) {
        chosenReserve = remainingHsr8Reserves.shift();
      }
    }

    if (chosenReserve) {
      usedCoringa += 1;
      plan.push({
        absentOperatorId: op.id,
        absentOperatorName: op.name,
        originalArea: areaCode,
        impactsLine: true,
        coveredByType: 'CORINGA',
        substituteOperatorId: chosenReserve.id,
        substituteOperatorName: chosenReserve.name,
        actionLabel: `Coringa ${chosenReserve.name} assume ${areaCode}`,
        isSecondary: item.isSecondary,
        triggeredByAbsentId: item.triggeredByAbsentId,
      });
      continue;
    }

    // Step 2: KL on duty
    if (remainingKls.length > 0 && (!needsHsr8 || remainingKls.some((k) => k.canHsr8))) {
      const klIdx = needsHsr8 ? remainingKls.findIndex((k) => k.canHsr8) : 0;
      const kl = remainingKls.splice(klIdx, 1)[0];
      usedKl += 1;
      plan.push({
        absentOperatorId: op.id,
        absentOperatorName: op.name,
        originalArea: areaCode,
        impactsLine: true,
        coveredByType: 'KL',
        substituteOperatorId: kl.id,
        substituteOperatorName: kl.name,
        actionLabel: `KL ${kl.name} assume ${areaCode}`,
        isSecondary: item.isSecondary,
        triggeredByAbsentId: item.triggeredByAbsentId,
      });
      continue;
    }

    // Step 3: Editable reductions
    if (remainingReductions.length > 0) {
      const red = remainingReductions.shift()!;
      usedReductions += 1;
      plan.push({
        absentOperatorId: op.id,
        absentOperatorName: op.name,
        originalArea: areaCode,
        impactsLine: true,
        coveredByType: 'REDUCAO',
        reductionArea: red.areaCode,
        reductionDescription: red.description,
        actionLabel: `Redução ${red.areaCode}: ${red.description} (libera 1 p/ ${areaCode})`,
        isSecondary: item.isSecondary,
        triggeredByAbsentId: item.triggeredByAbsentId,
      });
      continue;
    }

    // Step 4: Emergency (VERMELHO)
    uncovered += 1;
    plan.push({
      absentOperatorId: op.id,
      absentOperatorName: op.name,
      originalArea: areaCode,
      impactsLine: true,
      coveredByType: 'SEM_COBERTURA',
      actionLabel: `EMERGÊNCIA: sem reserva para ${areaCode}. Acionar gerência / folguista.`,
      isSecondary: item.isSecondary,
      triggeredByAbsentId: item.triggeredByAbsentId,
    });
  }

  const reservesAvailable = freeHsr8Reserves.length + freeNonHsr8Reserves.length;
  const klsAvailable = availableKls.length;
  const reductionsAvailable = activeReductions.length;
  const greenLimit = reservesAvailable;
  const yellowLimit = reservesAvailable + klsAvailable + reductionsAvailable;

  let status: TrafficLightStatus = 'VERDE';
  if (uncovered > 0 || absencesImpactingLine > yellowLimit) {
    status = 'VERMELHO';
  } else if (usedReductions > 0) {
    status = 'AMARELO_REDUCOES';
  } else if (usedKl > 0) {
    status = 'AMARELO_KL';
  } else if (usedCoringa > 0 || absencesImpactingLine <= greenLimit) {
    status = 'VERDE';
  }

  const presentRotatingCount = rotating.filter((op) => {
    const raw = getCellForDay(month, op.id, dayNum);
    return !isRestCell(raw) && !isAbsenceCell(raw) && !op.isTrainee;
  }).length;

  return {
    dateKey,
    lineTarget,
    lineCovered,
    presentRotatingCount,
    reservesPlanned,
    reservesAvailable,
    reservesWithHsr8: freeHsr8Reserves.length,
    reservesWithoutHsr8: freeNonHsr8Reserves.length,
    klsAvailable,
    reductionsAvailable,
    greenLimit,
    yellowLimit,
    absencesImpactingLine,
    totalAbsencesReported: absentSet.size,
    status,
    statusLabel: getTrafficLightLabel(status),
    isGroupACDay: isGroupACDay(dateKey, config.cycleBaseDate),
    plan,
    emergencySteps: config.emergencySteps,
  };
}
