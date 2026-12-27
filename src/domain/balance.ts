import type {
  BalanceSummary,
  BalanceTag,
  ComparisonGroup,
  HaidaiConfigState,
  LoadStatus,
  MonthSchedule,
  Operator,
  OperatorBalanceRow,
} from '../types';
import { baseAreaCode, getMonthDays, isAbsenceCell, isRestCell } from './cycle';
import { getAreaMap, getRotatingOperators, isOperatorHsr8Only } from './rules';

export function getComparisonGroup(op: Operator, config: HaidaiConfigState): ComparisonGroup {
  if (op.isTrainee) return 'Fora';
  if (op.canMaisena) return 'Fora';
  if (op.only4m2p) return 'Fora';
  if (isOperatorHsr8Only(op, config).only) return 'Fora';
  return op.canHsr8 ? 'Com HSR8' : 'Sem HSR8';
}

export function calculateMonthBalance(
  month: MonthSchedule,
  config: HaidaiConfigState,
): BalanceSummary {
  const areaMap = getAreaMap(config.areas);
  const days = getMonthDays(month.monthKey);
  const rotating = getRotatingOperators(config.operators);

  // Areas tracked in balance: all line slots + CORINGA + A7
  const trackedAreas = config.areas
    .filter((a) => a.isLineSlot || a.code === 'CORINGA' || a.code === 'A7')
    .map((a) => a.code);
  const trackedSet = new Set(trackedAreas.map((c) => c.toUpperCase()));

  const prelimRows: Array<{
    op: Operator;
    areaCounts: Record<string, number>;
    daysWorked: number;
    totalLoad: number;
    avgLoadPerDay: number;
    absences: number;
    favorableDays: number;
    heavyDays: number;
    comparisonGroup: ComparisonGroup;
  }> = [];

  for (const op of rotating) {
    const counts: Record<string, number> = {};
    for (const code of trackedAreas) counts[code] = 0;

    let daysWorked = 0;
    let totalLoad = 0;
    let absences = 0;
    let favorableDays = 0;
    let heavyDays = 0;

    for (const dateKey of days) {
      const dayNum = String(Number(dateKey.slice(8, 10)));
      const raw = (month.cells[op.id]?.[dayNum] ?? '').trim();
      if (isRestCell(raw)) continue;
      if (isAbsenceCell(raw)) {
        absences += 1;
        continue;
      }
      const code = baseAreaCode(raw);
      const area = areaMap.get(code);
      if (trackedSet.has(code)) {
        counts[code] = (counts[code] ?? 0) + 1;
      }
      const weight = area?.weight ?? (code === 'A7' ? config.rules.a7Weight ?? 4.5 : 0);
      totalLoad += weight;
      daysWorked += 1;
      if (area?.isFavorable) favorableDays += 1;
      if (area?.isHeavy) heavyDays += 1;
    }

    prelimRows.push({
      op,
      areaCounts: counts,
      daysWorked,
      totalLoad: Number(totalLoad.toFixed(2)),
      avgLoadPerDay: daysWorked > 0 ? totalLoad / daysWorked : 0,
      absences,
      favorableDays,
      heavyDays,
      comparisonGroup: getComparisonGroup(op, config),
    });
  }

  const withDays = prelimRows.filter((r) => r.daysWorked > 0);
  const generalAvgLoad =
    withDays.length > 0
      ? withDays.reduce((s, r) => s + r.avgLoadPerDay, 0) / withDays.length
      : 0;
  const maxAvgLoad =
    withDays.length > 0 ? Math.max(...withDays.map((r) => r.avgLoadPerDay)) : 0;
  const minAvgLoad =
    withDays.length > 0 ? Math.min(...withDays.map((r) => r.avgLoadPerDay)) : 0;

  const avgGroup = (grp: 'Com HSR8' | 'Sem HSR8', field: 'favorableDays' | 'heavyDays') => {
    const members = prelimRows.filter((r) => r.comparisonGroup === grp && r.daysWorked > 0);
    if (members.length === 0) return 0;
    return members.reduce((s, r) => s + r[field], 0) / members.length;
  };

  const avgFavorableByGroup = {
    'Com HSR8': avgGroup('Com HSR8', 'favorableDays'),
    'Sem HSR8': avgGroup('Sem HSR8', 'favorableDays'),
  };
  const avgHeavyByGroup = {
    'Com HSR8': avgGroup('Com HSR8', 'heavyDays'),
    'Sem HSR8': avgGroup('Sem HSR8', 'heavyDays'),
  };

  const loadTol = config.thresholds.loadTolerance;
  const favorTol = config.thresholds.favorToleranceDays;

  let favoredCount = 0;
  let overloadedCount = 0;
  let totalAbsences = 0;

  const rows: OperatorBalanceRow[] = prelimRows.map((r) => {
    totalAbsences += r.absences;
    const deviationVsGeneral = r.avgLoadPerDay - generalAvgLoad;
    const loadStatus: LoadStatus =
      Math.abs(deviationVsGeneral) > loadTol ? 'Revisar' : 'OK';

    let favorableDeviation: number | null = null;
    let heavyDeviation: number | null = null;
    let balanceTag: BalanceTag = '-';

    if (r.comparisonGroup !== 'Fora') {
      favorableDeviation = r.favorableDays - avgFavorableByGroup[r.comparisonGroup];
      heavyDeviation = r.heavyDays - avgHeavyByGroup[r.comparisonGroup];
      if (favorableDeviation > favorTol || heavyDeviation < -favorTol) {
        balanceTag = 'FAVORECIDO';
        favoredCount += 1;
      } else if (favorableDeviation < -favorTol || heavyDeviation > favorTol) {
        balanceTag = 'SOBRECARREGADO';
        overloadedCount += 1;
      } else {
        balanceTag = 'OK';
      }
    }

    return {
      operatorId: r.op.id,
      group: r.op.group,
      name: r.op.name,
      areaCounts: r.areaCounts,
      daysWorked: r.daysWorked,
      totalLoad: r.totalLoad,
      avgLoadPerDay: Number(r.avgLoadPerDay.toFixed(4)),
      deviationVsGeneral: Number(deviationVsGeneral.toFixed(4)),
      absences: r.absences,
      favorableDays: r.favorableDays,
      heavyDays: r.heavyDays,
      comparisonGroup: r.comparisonGroup,
      favorableDeviation:
        favorableDeviation === null ? null : Number(favorableDeviation.toFixed(2)),
      heavyDeviation: heavyDeviation === null ? null : Number(heavyDeviation.toFixed(2)),
      loadStatus,
      balanceTag,
    };
  });

  return {
    rows,
    generalAvgLoad: Number(generalAvgLoad.toFixed(4)),
    maxAvgLoad: Number(maxAvgLoad.toFixed(4)),
    minAvgLoad: Number(minAvgLoad.toFixed(4)),
    avgFavorableByGroup,
    avgHeavyByGroup,
    favoredCount,
    overloadedCount,
    totalAbsences,
    trackedAreas,
  };
}
