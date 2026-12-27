import { describe, expect, it } from 'vitest';
import {
  getCycleModulo,
  getMonthDays,
  getOffGroup,
  getWorkingGroups,
  isGroupACDay,
} from '../../src/domain/cycle';
import {
  applyMirrorRulesForDay,
  calculateTrainingProgress,
  computeMirroredCell,
  validateMonthRules,
} from '../../src/domain/rules';
import { countLineCoverageForDay, evaluateDayCoverage } from '../../src/domain/absences';
import { calculateMonthBalance } from '../../src/domain/balance';
import { generateMonthSchedule } from '../../src/domain/generator';
import { sanitizeRoleLabel } from '../../src/domain/excel';
import { createSyntheticConfig } from '../../src/domain/synthetic';

describe('Ciclo 4x2 (base 2026-12-01)', () => {
  it('calcula folgas corretas em dezembro/2026 e janeiro/2027', () => {
    expect(getCycleModulo('2026-12-01')).toBe(0);
    expect(getOffGroup('2026-12-01')).toBe('C');
    expect(getWorkingGroups('2026-12-01')).toEqual(['A', 'B']);

    expect(getOffGroup('2026-12-02')).toBe('A');
    expect(getOffGroup('2026-12-03')).toBe('A');
    expect(getOffGroup('2026-12-04')).toBe('B');
    expect(getOffGroup('2026-12-05')).toBe('B');
    expect(isGroupACDay('2026-12-04')).toBe(true);
    expect(getOffGroup('2026-12-06')).toBe('C');
    expect(getOffGroup('2026-12-07')).toBe('C');

    // Virada para janeiro/2027 (diff = 31 => m = 1 => folga A)
    expect(getCycleModulo('2027-01-01')).toBe(1);
    expect(getOffGroup('2027-01-01')).toBe('A');
    expect(getOffGroup('2027-01-02')).toBe('A');
    expect(getOffGroup('2027-01-03')).toBe('B');
    expect(isGroupACDay('2027-01-03')).toBe(true);
    expect(getOffGroup('2027-01-04')).toBe('B');
    expect(getOffGroup('2027-01-05')).toBe('C');
    expect(getOffGroup('2027-01-06')).toBe('C');
  });
});

describe('Gerador de mês e cobertura de 23 vagas', () => {
  it('gera dezembro/2026 e janeiro/2027 cobrindo as 23 vagas todos os dias', () => {
    const config = createSyntheticConfig();
    const dec = generateMonthSchedule('2026-12', config);
    expect(dec.unfilledSlots).toHaveLength(0);

    for (const dk of getMonthDays('2026-12')) {
      const counts = countLineCoverageForDay(dec.schedule, dk, config);
      const total = config.areas
        .filter((a) => a.isLineSlot)
        .reduce((s, a) => s + (counts[a.code] ?? 0), 0);
      expect(total).toBe(23);
    }

    const jan = generateMonthSchedule('2027-01', config, { '2026-12': dec.schedule });
    expect(jan.unfilledSlots).toHaveLength(0);

    for (const dk of getMonthDays('2027-01')) {
      const counts = countLineCoverageForDay(jan.schedule, dk, config);
      const total = config.areas
        .filter((a) => a.isLineSlot)
        .reduce((s, a) => s + (counts[a.code] ?? 0), 0);
      expect(total).toBe(23);
    }
  });
});

describe('Regras de ouro e espelhamento de treinamento', () => {
  it('espelha 休 -> 休, FALTA -> FALTA e área -> área#', () => {
    expect(computeMirroredCell('休')).toBe('休');
    expect(computeMirroredCell('FALTA')).toBe('FALTA');
    expect(computeMirroredCell('A10')).toBe('A10#');
    expect(computeMirroredCell('A6#')).toBe('A6#');
  });

  it('sinaliza violação de área pesada consecutiva, HSR8 e espelhamento sem alterar automaticamente', () => {
    const config = createSyntheticConfig();
    const { schedule } = generateMonthSchedule('2026-12', config);

    // Inject consecutive heavy area for op-a-03 on days 4 and 5
    schedule.cells['op-a-03']['4'] = 'A1';
    schedule.cells['op-a-03']['5'] = 'A2';
    // Inject HSR8 violation for non-HSR8 operator op-a-04 on day 1
    schedule.cells['op-a-04']['1'] = 'A16-1';
    // Inject switch violation (>1 switch/day)
    schedule.dailySwitchCount = { '2026-12-01': { 'op-a-03': 2 } };
    // Break mirror sync
    schedule.cells['op-c-06']['2'] = 'A10';
    schedule.cells['op-c-07']['2'] = 'A5#';

    const violations = validateMonthRules(schedule, config);
    expect(violations.some((v) => v.code === 'CONSECUTIVE_HEAVY')).toBe(true);
    expect(violations.some((v) => v.code === 'HSR8_UNAUTHORIZED')).toBe(true);
    expect(violations.some((v) => v.code === 'MAX_SWITCHES_DAY')).toBe(true);
    expect(violations.some((v) => v.code === 'MIRROR_MISMATCH')).toBe(true);

    // Confirm auto-mirror helper fixes trainee cell when explicitly called
    const fixed = applyMirrorRulesForDay(schedule.cells, '2', config);
    expect(fixed['op-c-07']['2']).toBe('A10#');
  });

  it('calcula progresso de treinamento 5 nov + 20 dez = 25/30', () => {
    const config = createSyntheticConfig();
    const { schedule } = generateMonthSchedule('2026-12', config);
    const prog = calculateTrainingProgress(schedule, config);
    expect(prog[0].priorMonthDays).toBe(5);
    expect(prog[0].currentMonthDays).toBe(20);
    expect(prog[0].completedDays).toBe(25);
    expect(prog[0].targetDays).toBe(30);
  });
});

describe('Faltas, Semáforo e Regra Maisena', () => {
  it('classifica VERDE, AMARELO KL, AMARELO REDUÇÕES e VERMELHO corretamente', () => {
    const config = createSyntheticConfig();
    const { schedule } = generateMonthSchedule('2026-12', config);

    // Day 2026-12-01 (A+B: 25 working for 23 slots => 2 Coringa, 1 KL, 6 reductions)
    const okEval = evaluateDayCoverage(schedule, '2026-12-01', config, []);
    expect(okEval.status).toBe('VERDE');
    const gLim = okEval.greenLimit;
    const yLim = okEval.yellowLimit;
    expect(gLim).toBe(2);
    expect(yLim).toBe(9);

    // Pick non-Maisena non-Coringa line operators
    const lineOps = config.operators.filter((o) => {
      if (o.roleType !== 'OPERATOR' || o.isTrainee) return false;
      const cell = schedule.cells[o.id]['1'];
      return cell && cell !== '休' && cell !== 'CORINGA' && cell !== 'MAISENA';
    });

    const greenEval = evaluateDayCoverage(
      schedule,
      '2026-12-01',
      config,
      lineOps.slice(0, gLim).map((o) => o.id),
    );
    expect(greenEval.status).toBe('VERDE');

    const klEval = evaluateDayCoverage(
      schedule,
      '2026-12-01',
      config,
      lineOps.slice(0, gLim + 1).map((o) => o.id),
    );
    expect(klEval.status).toBe('AMARELO_KL');

    const redEval = evaluateDayCoverage(
      schedule,
      '2026-12-01',
      config,
      lineOps.slice(0, gLim + 2).map((o) => o.id),
    );
    expect(redEval.status).toBe('AMARELO_REDUCOES');

    const emergencyEval = evaluateDayCoverage(
      schedule,
      '2026-12-01',
      config,
      lineOps.slice(0, yLim + 1).map((o) => o.id),
    );
    expect(emergencyEval.status).toBe('VERMELHO');
  });

  it('aciona backup de Maisena e transforma a vaga HSR8 dele em falta secundária', () => {
    const config = createSyntheticConfig();
    const { schedule } = generateMonthSchedule('2026-12', config);
    // Day 2026-12-04 is A+C day: A01 (primary Maisena) and C01 (backup on HSR8) both work
    const ev = evaluateDayCoverage(schedule, '2026-12-04', config, ['op-a-01']);
    expect(ev.isGroupACDay).toBe(true);
    expect(ev.plan.some((p) => p.coveredByType === 'BACKUP_MAISENA')).toBe(true);
    expect(ev.plan.some((p) => p.isSecondary && p.absentOperatorId === 'op-c-01')).toBe(true);
  });
});

describe('Balanço e sanitização de notas médicas', () => {
  it('calcula carga média e exclui perfis especiais do grupo de comparação', () => {
    const config = createSyntheticConfig();
    const { schedule } = generateMonthSchedule('2026-12', config);
    const bal = calculateMonthBalance(schedule, config);
    expect(bal.rows).toHaveLength(37);
    expect(bal.generalAvgLoad).toBeGreaterThan(2);
    expect(bal.generalAvgLoad).toBeLessThan(5);
    expect(bal.rows.find((r) => r.operatorId === 'op-a-01')?.comparisonGroup).toBe('Fora');
    expect(bal.rows.find((r) => r.operatorId === 'op-c-04')?.comparisonGroup).toBe('Fora');
    expect(bal.rows.find((r) => r.operatorId === 'op-c-07')?.comparisonGroup).toBe('Fora');
    expect(bal.rows.find((r) => r.operatorId === 'op-b-01')?.comparisonGroup).toBe('Fora');
  });

  it('remove observações médicas e substitui por "Restrição operacional"', () => {
    const a = sanitizeRoleLabel('Operador (sem HSR8 - laudo medico; roda A7)');
    expect(a.operationalNote).toBe('Restrição operacional');
    expect(a.roleLabel.toLowerCase()).not.toContain('laudo');
    expect(a.roleLabel).toContain('Restrição operacional');

    const b = sanitizeRoleLabel('Operador (sem HSR8 - fisioterapia; treino A7)');
    expect(b.operationalNote).toBe('Restrição operacional');
    expect(b.roleLabel.toLowerCase()).not.toContain('fisioterapia');
  });
});
