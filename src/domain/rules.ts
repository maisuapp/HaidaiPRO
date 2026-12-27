import type {
  AreaConfig,
  HaidaiConfigState,
  MonthSchedule,
  Operator,
  RuleViolation,
} from '../types';
import {
  addDays,
  baseAreaCode,
  getMonthDays,
  isAbsenceCell,
  isRestCell,
  isTrainingCell,
  toMonthKey,
} from './cycle';

/**
 * Mirrors an instructor's cell value to a trainee's cell value:
 * 休 -> 休, FALTA -> FALTA, else `<area>#`
 */
export function computeMirroredCell(instructorCell: string, suffix = '#'): string {
  const trimmed = instructorCell.trim();
  if (!trimmed || trimmed === '休') return '休';
  if (trimmed.toUpperCase() === 'FALTA') return 'FALTA';
  const clean = baseAreaCode(trimmed);
  return `${clean}${suffix}`;
}

export function getEffectiveCell(
  months: Record<string, MonthSchedule>,
  operatorId: string,
  dateKey: string,
): string {
  const monthKey = toMonthKey(dateKey);
  const day = String(Number(dateKey.slice(8, 10)));
  return months[monthKey]?.cells?.[operatorId]?.[day]?.trim() ?? '';
}

export function getRotatingOperators(operators: Operator[]): Operator[] {
  return operators.filter(
    (op) => op.active && op.roleType === 'OPERATOR' && (op.group === 'A' || op.group === 'B' || op.group === 'C'),
  );
}

export function getKlOperators(operators: Operator[]): Operator[] {
  return operators.filter((op) => op.active && op.roleType === 'KL');
}

export function getAreaMap(areas: AreaConfig[]): Map<string, AreaConfig> {
  const map = new Map<string, AreaConfig>();
  for (const area of areas) {
    map.set(area.code.toUpperCase(), area);
  }
  return map;
}

export function getAllowedAreasForOperator(
  operator: Operator,
  config: HaidaiConfigState,
): string[] | null {
  if (operator.allowedAreas && operator.allowedAreas.length > 0) {
    return operator.allowedAreas.map((a) => a.toUpperCase());
  }
  const match = config.rules.operatorAreaRestrictions.find(
    (r) => r.operatorName.toLowerCase() === operator.name.toLowerCase(),
  );
  if (match && match.allowedAreas.length > 0) {
    return match.allowedAreas.map((a) => a.toUpperCase());
  }
  return null;
}

export function isOperatorHsr8Only(operator: Operator, config: HaidaiConfigState): {
  only: boolean;
  allowMaisena: boolean;
} {
  if (operator.onlyHsr8AndMaisena) {
    return { only: true, allowMaisena: operator.canMaisena };
  }
  const match = config.rules.hsr8Only.find(
    (r) => r.operatorName.toLowerCase() === operator.name.toLowerCase(),
  );
  if (match) return { only: true, allowMaisena: match.allowMaisena };
  return { only: false, allowMaisena: false };
}

/**
 * Validates an entire month against the golden rules without auto-modifying anything.
 */
export function validateMonthRules(
  month: MonthSchedule,
  config: HaidaiConfigState,
  allMonths: Record<string, MonthSchedule> = {},
): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const areaMap = getAreaMap(config.areas);
  const monthsCtx = { ...allMonths, [month.monthKey]: month };
  const days = getMonthDays(month.monthKey);
  const opByName = new Map(config.operators.map((o) => [o.name.toLowerCase(), o]));

  for (const op of getRotatingOperators(config.operators)) {
    const allowedOverride = getAllowedAreasForOperator(op, config);
    const hsr8OnlyInfo = isOperatorHsr8Only(op, config);

    for (const dateKey of days) {
      const dayNum = String(Number(dateKey.slice(8, 10)));
      const rawCell = (month.cells[op.id]?.[dayNum] ?? '').trim();
      if (isRestCell(rawCell) || isAbsenceCell(rawCell)) continue;

      const code = baseAreaCode(rawCell);
      const area = areaMap.get(code);
      const training = isTrainingCell(rawCell) || op.isTrainee;

      // 1. Max 1 switch per day
      const switchCount = month.dailySwitchCount?.[dateKey]?.[op.id] ?? 0;
      if (switchCount > 1) {
        violations.push({
          id: `${dateKey}:${op.id}:MAX_SWITCHES_DAY`,
          dateKey,
          operatorId: op.id,
          operatorName: op.name,
          code: 'MAX_SWITCHES_DAY',
          severity: 'error',
          areaCode: rawCell,
          message: `Mais de 1 troca de área no mesmo dia (${switchCount} trocas).`,
        });
      }

      // 2. HSR8 authorization
      if (area?.isHsr8 && !op.canHsr8 && !training) {
        violations.push({
          id: `${dateKey}:${op.id}:HSR8_UNAUTHORIZED`,
          dateKey,
          operatorId: op.id,
          operatorName: op.name,
          code: 'HSR8_UNAUTHORIZED',
          severity: 'error',
          areaCode: rawCell,
          message: `Operador sem habilitação HSR8 alocado em ${code}.`,
        });
      }

      // 3. Coringa authorization
      if (code === 'CORINGA' && !op.canCoringa) {
        violations.push({
          id: `${dateKey}:${op.id}:CORINGA_UNAUTHORIZED`,
          dateKey,
          operatorId: op.id,
          operatorName: op.name,
          code: 'CORINGA_UNAUTHORIZED',
          severity: 'warning',
          areaCode: rawCell,
          message: 'Operador bloqueado para função Coringa.',
        });
      }

      // 4. Maisena authorization
      if (code === 'MAISENA' && !op.canMaisena) {
        violations.push({
          id: `${dateKey}:${op.id}:MAISENA_UNAUTHORIZED`,
          dateKey,
          operatorId: op.id,
          operatorName: op.name,
          code: 'MAISENA_UNAUTHORIZED',
          severity: 'error',
          areaCode: rawCell,
          message: 'Operador sem autorização para MAISENA.',
        });
      }

      // 5. 4-machine / 2-person restriction
      if (op.only4m2p && area && !area.allowedForRestricted4m2p && code !== 'CORINGA') {
        violations.push({
          id: `${dateKey}:${op.id}:RESTRICTED_4M2P`,
          dateKey,
          operatorId: op.id,
          operatorName: op.name,
          code: 'RESTRICTED_4M2P',
          severity: 'error',
          areaCode: rawCell,
          message: `Restrição operacional (4 máq. / 2 pessoas): área ${code} não permitida.`,
        });
      }

      // 6. HSR8-only (+ optional Maisena)
      if (hsr8OnlyInfo.only) {
        const okHsr8 = Boolean(area?.isHsr8);
        const okMaisena = hsr8OnlyInfo.allowMaisena && code === 'MAISENA';
        if (!okHsr8 && !okMaisena) {
          violations.push({
            id: `${dateKey}:${op.id}:HSR8_ONLY`,
            dateKey,
            operatorId: op.id,
            operatorName: op.name,
            code: 'HSR8_ONLY',
            severity: 'error',
            areaCode: rawCell,
            message: hsr8OnlyInfo.allowMaisena
              ? `Operador restrito a HSR8 ou MAISENA (está em ${code}).`
              : `Operador restrito somente a HSR8 (está em ${code}).`,
          });
        }
      }

      // 7. Operator-specific allowed areas
      if (allowedOverride && !allowedOverride.includes(code)) {
        violations.push({
          id: `${dateKey}:${op.id}:OPERATOR_AREA_RESTRICTION`,
          dateKey,
          operatorId: op.id,
          operatorName: op.name,
          code: 'OPERATOR_AREA_RESTRICTION',
          severity: 'warning',
          areaCode: rawCell,
          message: `Área ${code} fora da lista permitida (${allowedOverride.join(', ')}).`,
        });
      }

      // 8. Consecutive heavy areas (ignore trainees shadowing '#')
      if (area?.isHeavy && !training) {
        const prevDate = addDays(dateKey, -1);
        const prevRaw = getEffectiveCell(monthsCtx, op.id, prevDate);
        if (!isRestCell(prevRaw) && !isAbsenceCell(prevRaw)) {
          const prevCode = baseAreaCode(prevRaw);
          if (areaMap.get(prevCode)?.isHeavy) {
            violations.push({
              id: `${dateKey}:${op.id}:CONSECUTIVE_HEAVY`,
              dateKey,
              operatorId: op.id,
              operatorName: op.name,
              code: 'CONSECUTIVE_HEAVY',
              severity: 'warning',
              areaCode: rawCell,
              message: `Área pesada em dias consecutivos (${prevCode} → ${code}).`,
            });
          }
        }
      }
    }
  }

  // 9. Training mirror consistency
  for (const rule of config.rules.mirrorTraining) {
    const trainee = opByName.get(rule.traineeName.toLowerCase());
    const instructor = opByName.get(rule.instructorName.toLowerCase());
    if (!trainee || !instructor) continue;
    for (const dateKey of days) {
      const dayNum = String(Number(dateKey.slice(8, 10)));
      const instrVal = (month.cells[instructor.id]?.[dayNum] ?? '').trim();
      const trainVal = (month.cells[trainee.id]?.[dayNum] ?? '').trim();
      const expected = computeMirroredCell(instrVal, rule.suffix || '#');
      if (trainVal !== expected) {
        violations.push({
          id: `${dateKey}:${trainee.id}:MIRROR_MISMATCH`,
          dateKey,
          operatorId: trainee.id,
          operatorName: trainee.name,
          code: 'MIRROR_MISMATCH',
          severity: 'warning',
          areaCode: trainVal || '-',
          message: `Espelhamento divergente do instrutor: esperado "${expected}", encontrado "${trainVal || '-'}".`,
        });
      }
    }
  }

  return violations;
}

/** Applies mirror rules after editing an instructor's cell. */
export function applyMirrorRulesForDay(
  cells: Record<string, Record<string, string>>,
  dayNum: string,
  config: HaidaiConfigState,
): Record<string, Record<string, string>> {
  const opByName = new Map(config.operators.map((o) => [o.name.toLowerCase(), o]));
  let next = cells;
  for (const rule of config.rules.mirrorTraining) {
    const trainee = opByName.get(rule.traineeName.toLowerCase());
    const instructor = opByName.get(rule.instructorName.toLowerCase());
    if (!trainee || !instructor) continue;
    const instrVal = next[instructor.id]?.[dayNum] ?? '休';
    const expected = computeMirroredCell(instrVal, rule.suffix || '#');
    if (next[trainee.id]?.[dayNum] !== expected) {
      next = {
        ...next,
        [trainee.id]: {
          ...(next[trainee.id] ?? {}),
          [dayNum]: expected,
        },
      };
    }
  }
  return next;
}

export interface TrainingProgress {
  traineeName: string;
  instructorName: string;
  priorMonthDays: number;
  currentMonthDays: number;
  completedDays: number;
  targetDays: number;
  percent: number;
}

export function calculateTrainingProgress(
  month: MonthSchedule,
  config: HaidaiConfigState,
): TrainingProgress[] {
  const opByName = new Map(config.operators.map((o) => [o.name.toLowerCase(), o]));
  const days = getMonthDays(month.monthKey);
  return config.rules.mirrorTraining.map((rule) => {
    const trainee = opByName.get(rule.traineeName.toLowerCase());
    let workedThisMonth = 0;
    if (trainee) {
      for (const dk of days) {
        const dayNum = String(Number(dk.slice(8, 10)));
        const val = (month.cells[trainee.id]?.[dayNum] ?? '').trim();
        if (!isRestCell(val) && !isAbsenceCell(val)) {
          workedThisMonth += 1;
        }
      }
    }
    const currentDays = trainee ? workedThisMonth : rule.currentMonthDays;
    const completed = rule.priorMonthDays + currentDays;
    return {
      traineeName: rule.traineeName,
      instructorName: rule.instructorName,
      priorMonthDays: rule.priorMonthDays,
      currentMonthDays: currentDays,
      completedDays: completed,
      targetDays: rule.totalTargetDays,
      percent: Math.min(100, Math.round((completed / Math.max(1, rule.totalTargetDays)) * 100)),
    };
  });
}
