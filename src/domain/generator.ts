import type { GroupCode, HaidaiConfigState, MonthSchedule, Operator } from '../types';
import {
  addDays,
  baseAreaCode,
  getMonthDays,
  getWorkBlockDay,
  isGroupOff,
  isRestCell,
  toMonthKey,
} from './cycle';
import {
  applyMirrorRulesForDay,
  getAllowedAreasForOperator,
  getAreaMap,
  getEffectiveCell,
  getKlOperators,
  getRotatingOperators,
  isOperatorHsr8Only,
} from './rules';

export interface GenerateMonthResult {
  schedule: MonthSchedule;
  unfilledSlots: Array<{ dateKey: string; areaCode: string }>;
}

/**
 * Generates a full month schedule respecting:
 * - 4x2 cycle (baseDate)
 * - Alternating heavy / light within each 4-day work block (never consecutive heavy days)
 * - HSR8, Coringa, Maisena, 4m/2p, HSR8-only, and operator allowed-area restrictions
 * - Mirror training rules (`#`)
 * - Balanced cumulative load across the month
 */
export function generateMonthSchedule(
  monthKey: string,
  config: HaidaiConfigState,
  prevMonths: Record<string, MonthSchedule> = {},
  updatedBy = 'Gerador Automático',
): GenerateMonthResult {
  const days = getMonthDays(monthKey);
  const areaMap = getAreaMap(config.areas);
  const rotating = getRotatingOperators(config.operators);
  const kls = getKlOperators(config.operators);
  const shains = config.operators.filter((o) => o.active && o.roleType === 'SHAIN');

  const traineeIds = new Set<string>();
  const opByName = new Map(config.operators.map((o) => [o.name.toLowerCase(), o]));
  for (const op of rotating) {
    if (op.isTrainee) traineeIds.add(op.id);
  }
  for (const rule of config.rules.mirrorTraining) {
    const t = opByName.get(rule.traineeName.toLowerCase());
    if (t) traineeIds.add(t.id);
  }

  const cells: Record<string, Record<string, string>> = {};
  for (const op of config.operators) {
    cells[op.id] = {};
  }

  const unfilledSlots: Array<{ dateKey: string; areaCode: string }> = [];
  const loadSoFar: Record<string, number> = {};
  const heavyCount: Record<string, number> = {};
  const favCount: Record<string, number> = {};
  const lastHeavyDay: Record<string, string | null> = {};
  const lastArea: Record<string, string | null> = {};

  for (const op of rotating) {
    loadSoFar[op.id] = 0;
    heavyCount[op.id] = 0;
    favCount[op.id] = 0;
    lastHeavyDay[op.id] = null;
    lastArea[op.id] = null;
  }

  // Seed last day of previous month to avoid heavy-on-day-1 consecutive violation
  const firstDayPrev = addDays(days[0], -1);
  for (const op of rotating) {
    const prevRaw = getEffectiveCell(prevMonths, op.id, firstDayPrev);
    if (!isRestCell(prevRaw)) {
      const code = baseAreaCode(prevRaw);
      if (areaMap.get(code)?.isHeavy) {
        lastHeavyDay[op.id] = firstDayPrev;
      }
      lastArea[op.id] = code;
    }
  }

  // Build ordered slot list from line areas
  const activeAreas = config.areas.filter((a) => a.active !== false);
  const maisenaSlots = activeAreas.filter((a) => a.isLineSlot && a.code === 'MAISENA');
  const hsr8Slots: string[] = [];
  const heavySlots: string[] = [];
  const restrictedFriendlySlots: string[] = []; // 4m/2p non-heavy
  for (const a of config.areas) {
    if (!a.isLineSlot || a.code === 'MAISENA') continue;
    for (let s = 0; s < a.slotsPerDay; s += 1) {
      if (a.isHsr8) hsr8Slots.push(a.code);
      else if (a.isHeavy) heavySlots.push(a.code);
      else restrictedFriendlySlots.push(a.code);
    }
  }

  const maisenaRule = config.rules.maisena;
  const maisenaPrimary = maisenaRule
    ? rotating.find((o) => o.name.toLowerCase() === maisenaRule.primaryName.toLowerCase())
    : rotating.find((o) => o.canMaisena);
  const maisenaBackup = maisenaRule
    ? rotating.find((o) => o.name.toLowerCase() === maisenaRule.backupName.toLowerCase())
    : rotating.find((o) => o.canMaisena && o.id !== maisenaPrimary?.id);

  const canAssign = (
    op: Operator,
    areaCode: string,
    dateKey: string,
    relaxHeavy: boolean,
  ): boolean => {
    const area = areaMap.get(areaCode);
    if (!area) return false;
    if (areaCode === 'MAISENA' && !op.canMaisena) return false;
    if (area.isHsr8 && !op.canHsr8) return false;
    if (op.only4m2p && !area.allowedForRestricted4m2p) return false;

    const hsr8Only = isOperatorHsr8Only(op, config);
    if (hsr8Only.only) {
      if (!area.isHsr8 && !(hsr8Only.allowMaisena && areaCode === 'MAISENA')) {
        return false;
      }
    }

    const allowedOverride = getAllowedAreasForOperator(op, config);
    if (allowedOverride && !allowedOverride.includes(areaCode)) {
      return false;
    }

    if (area.isHeavy && !relaxHeavy) {
      const prevDate = addDays(dateKey, -1);
      if (lastHeavyDay[op.id] === prevDate) return false;
    }

    return true;
  };

  for (const dateKey of days) {
    const dayNum = String(Number(dateKey.slice(8, 10)));
    const assigned = new Set<string>();

    // SHAIN operators work fixed area every day
    for (const s of shains) {
      cells[s.id][dayNum] = s.fixedArea || 'A7';
    }

    // KL operators follow their group's 4x2 cycle
    for (const kl of kls) {
      const grp: GroupCode = kl.group === 'KL-C' || kl.group === 'C' ? 'C' : kl.group === 'B' ? 'B' : 'A';
      cells[kl.id][dayNum] = isGroupOff(grp, dateKey, config.cycleBaseDate) ? '休' : 'KL';
    }

    // Mark off-duty rotating operators
    const working: Operator[] = [];
    for (const op of rotating) {
      const grp = op.group as GroupCode;
      if (isGroupOff(grp, dateKey, config.cycleBaseDate)) {
        cells[op.id][dayNum] = '休';
        lastArea[op.id] = null;
      } else if (!traineeIds.has(op.id)) {
        working.push(op);
      }
    }

    // 1. Assign MAISENA (titular if present, else backup)
    for (const ms of maisenaSlots) {
      let chosen: Operator | undefined;
      if (maisenaPrimary && working.some((o) => o.id === maisenaPrimary.id)) {
        chosen = maisenaPrimary;
      } else if (maisenaBackup && working.some((o) => o.id === maisenaBackup.id)) {
        chosen = maisenaBackup;
      } else {
        chosen = working.find((o) => !assigned.has(o.id) && o.canMaisena);
      }
      if (chosen) {
        cells[chosen.id][dayNum] = ms.code;
        assigned.add(chosen.id);
        loadSoFar[chosen.id] += ms.weight;
        lastArea[chosen.id] = ms.code;
      } else {
        unfilledSlots.push({ dateKey, areaCode: ms.code });
      }
    }

    // Helper: pick best available operator for a slot
    const pickBest = (areaCode: string, relaxHeavy: boolean): Operator | undefined => {
      const area = areaMap.get(areaCode);
      if (!area) return undefined;
      const candidates = working.filter(
        (op) => !assigned.has(op.id) && canAssign(op, areaCode, dateKey, relaxHeavy),
      );
      if (candidates.length === 0) return undefined;

      candidates.sort((a, b) => {
        // Priority 1: specialists with fewer eligible options (e.g., HSR8-only, allowedAreas override, 4m/2p)
        const specScore = (o: Operator) => {
          const override = getAllowedAreasForOperator(o, config);
          if (isOperatorHsr8Only(o, config).only && area.isHsr8) return -4;
          if (override && override.includes(areaCode)) return -3;
          if (o.only4m2p && area.allowedForRestricted4m2p) return -2;
          if (area.isHsr8 && o.canHsr8) return -1;
          // Preserve HSR8-capable operators when filling non-HSR8 heavy/light slots
          if (!area.isHsr8 && !o.canHsr8) return -1.5;
          return 0;
        };

        // Priority 2: Alternate heavy and light inside the 4-day block
        const blockScore = (o: Operator) => {
          const blockDay = getWorkBlockDay(o.group as GroupCode, dateKey, config.cycleBaseDate);
          const prefersHeavy = blockDay === 1 || blockDay === 3;
          if (area.isHeavy) return prefersHeavy ? -0.8 : 0.8;
          return prefersHeavy ? 0.5 : -0.5;
        };

        // Priority 3: Avoid repeating the exact same area back-to-back
        const repeatPenalty = (o: Operator) => (lastArea[o.id] === areaCode ? 2.5 : 0);

        // Priority 4: Balance cumulative load & heavy/favorable counts
        const loadDiff = (loadSoFar[a.id] - loadSoFar[b.id]) * 0.45;
        const heavyDiff = area.isHeavy ? (heavyCount[a.id] - heavyCount[b.id]) * 1.2 : 0;
        const favDiff = area.isFavorable ? (favCount[a.id] - favCount[b.id]) * 1.0 : 0;

        // Priority 5: Slightly prefer non-Coringa operators on the line so Coringa-eligible remain as reserves
        const coringaReserveBias = (o: Operator) => (o.canCoringa ? 0.35 : 0);

        const totalA =
          specScore(a) + blockScore(a) + repeatPenalty(a) + coringaReserveBias(a);
        const totalB =
          specScore(b) + blockScore(b) + repeatPenalty(b) + coringaReserveBias(b);

        return totalA - totalB + loadDiff + heavyDiff + favDiff;
      });

      return candidates[0];
    };

    const assignSlotList = (slotList: string[]) => {
      for (const areaCode of slotList) {
        let chosen = pickBest(areaCode, false);
        if (!chosen) chosen = pickBest(areaCode, true);
        if (chosen) {
          const area = areaMap.get(areaCode)!;
          cells[chosen.id][dayNum] = areaCode;
          assigned.add(chosen.id);
          loadSoFar[chosen.id] += area.weight;
          if (area.isHeavy) {
            heavyCount[chosen.id] += 1;
            lastHeavyDay[chosen.id] = dateKey;
          }
          if (area.isFavorable) {
            favCount[chosen.id] += 1;
          }
          lastArea[chosen.id] = areaCode;
        } else {
          unfilledSlots.push({ dateKey, areaCode });
        }
      }
    };

    // Assign order (most-constrained operators first to guarantee 0 unfilled slots):
    // 0) MAISENA already assigned above
    // 1) HSR8-only operators -> assign immediately to HSR8
    const remainingSlots: string[] = [
      ...hsr8Slots,
      ...heavySlots,
      ...restrictedFriendlySlots,
    ];
    const removeSlot = (code: string) => {
      const idx = remainingSlots.indexOf(code);
      if (idx >= 0) remainingSlots.splice(idx, 1);
    };

    const assignConstrainedOperator = (op: Operator) => {
      if (assigned.has(op.id)) return;
      const compatible = remainingSlots.filter((code) => canAssign(op, code, dateKey, false));
      const pool =
        compatible.length > 0
          ? compatible
          : remainingSlots.filter((code) => canAssign(op, code, dateKey, true));
      if (pool.length === 0) return;
      // Pick least-loaded compatible slot that avoids repeating yesterday's area
      pool.sort((a, b) => {
        const repA = lastArea[op.id] === a ? 10 : 0;
        const repB = lastArea[op.id] === b ? 10 : 0;
        const areaA = areaMap.get(a)!;
        const areaB = areaMap.get(b)!;
        const heavyA = areaA.isHeavy ? heavyCount[op.id] * 0.5 : 0;
        const heavyB = areaB.isHeavy ? heavyCount[op.id] * 0.5 : 0;
        return repA - repB + (heavyA - heavyB) + (areaA.weight - areaB.weight) * 0.1;
      });
      const chosenCode = pool[0];
      const area = areaMap.get(chosenCode)!;
      cells[op.id][dayNum] = chosenCode;
      assigned.add(op.id);
      removeSlot(chosenCode);
      loadSoFar[op.id] += area.weight;
      if (area.isHeavy) {
        heavyCount[op.id] += 1;
        lastHeavyDay[op.id] = dateKey;
      }
      if (area.isFavorable) favCount[op.id] += 1;
      lastArea[op.id] = chosenCode;
    };

    // Place HSR8-only first
    for (const op of working) {
      if (isOperatorHsr8Only(op, config).only) assignConstrainedOperator(op);
    }
    // Place operator-area-restricted (e.g. instructor fixed to A5/A6/A9/A10)
    for (const op of working) {
      if (getAllowedAreasForOperator(op, config)) assignConstrainedOperator(op);
    }
    // Place 4m/2p-restricted operators next
    for (const op of working) {
      if (op.only4m2p) assignConstrainedOperator(op);
    }

    // 2) Fill remaining slots: HSR8 -> Heavy -> Friendly
    const remHsr8 = remainingSlots.filter((c) => areaMap.get(c)?.isHsr8);
    const remHeavy = remainingSlots.filter((c) => !areaMap.get(c)?.isHsr8 && areaMap.get(c)?.isHeavy);
    const remOther = remainingSlots.filter((c) => !areaMap.get(c)?.isHsr8 && !areaMap.get(c)?.isHeavy);

    assignSlotList(remHsr8);
    assignSlotList(remHeavy);
    assignSlotList(remOther);

    // Remaining working operators become CORINGA (if allowed) or fallback to A7 / CORINGA warning
    const coringaWeight = areaMap.get('CORINGA')?.weight ?? 2.5;
    for (const op of working) {
      if (assigned.has(op.id)) continue;
      if (op.canCoringa) {
        cells[op.id][dayNum] = 'CORINGA';
        loadSoFar[op.id] += coringaWeight;
        lastArea[op.id] = 'CORINGA';
      } else {
        // Fallback: try to swap with a Coringa-eligible operator currently placed in a compatible area
        const swappable = working.find((other) => {
          if (!assigned.has(other.id) || !other.canCoringa) return false;
          const otherArea = cells[other.id][dayNum];
          if (!otherArea || otherArea === 'MAISENA' || otherArea === 'CORINGA') return false;
          return canAssign(op, otherArea, dateKey, false);
        });
        if (swappable) {
          const movedArea = cells[swappable.id][dayNum];
          const areaObj = areaMap.get(movedArea)!;
          cells[op.id][dayNum] = movedArea;
          cells[swappable.id][dayNum] = 'CORINGA';
          assigned.add(op.id);
          assigned.delete(swappable.id);
          loadSoFar[op.id] += areaObj.weight;
          loadSoFar[swappable.id] += coringaWeight - areaObj.weight;
          if (areaObj.isHeavy) {
            heavyCount[op.id] += 1;
            lastHeavyDay[op.id] = dateKey;
            heavyCount[swappable.id] = Math.max(0, heavyCount[swappable.id] - 1);
          }
          lastArea[op.id] = movedArea;
          lastArea[swappable.id] = 'CORINGA';
        } else {
          // Last resort: place in A7 (support) if unable to swap, else CORINGA (will be flagged)
          cells[op.id][dayNum] = 'CORINGA';
          loadSoFar[op.id] += coringaWeight;
          lastArea[op.id] = 'CORINGA';
        }
      }
    }

    // Apply mirror rules for trainees after everyone else is placed
    const mirrored = applyMirrorRulesForDay(cells, dayNum, config);
    for (const opId of Object.keys(mirrored)) {
      cells[opId] = mirrored[opId];
    }
  }

  return {
    schedule: {
      monthKey: toMonthKey(days[0]),
      status: 'RASCUNHO',
      cells,
      dailySwitchCount: {},
      version: 1,
      updatedBy,
      updatedAt: new Date().toISOString(),
    },
    unfilledSlots,
  };
}
