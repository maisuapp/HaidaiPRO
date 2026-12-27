import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  exportHaidaiToWorkbook,
  parseHaidaiWorkbook,
  type ParsedLocalRulesFile,
} from '../../src/domain/excel';
import { countLineCoverageForDay } from '../../src/domain/absences';
import { calculateMonthBalance } from '../../src/domain/balance';
import { calculateTrainingProgress, validateMonthRules } from '../../src/domain/rules';
import { getMonthDays } from '../../src/domain/cycle';

const XLSX_PATH = path.resolve('dados', 'Haidai_Rodizio_v6_Dez2026-v2.xlsx');
const RULES_PATH = path.resolve('dados', 'regras.local.json');
const HAS_REAL_DATA = fs.existsSync(XLSX_PATH);

describe.skipIf(!HAS_REAL_DATA)('Validação local com planilha real (dados/)', () => {
  it('importa 37 operadores, 23 vagas em todos os 31 dias, progresso 25/30 e sanitiza saúde', () => {
    const buf = fs.readFileSync(XLSX_PATH);
    const rules = fs.existsSync(RULES_PATH)
      ? (JSON.parse(fs.readFileSync(RULES_PATH, 'utf8')) as ParsedLocalRulesFile)
      : undefined;

    const imported = parseHaidaiWorkbook(buf, rules, 'Teste Local');

    expect(imported.summary.monthKey).toBe('2026-12');
    expect(imported.summary.rotatingCount).toBe(37);
    expect(imported.summary.groupCounts).toEqual({ A: 12, B: 13, C: 12 });
    expect(imported.summary.klCount).toBe(2);
    expect(imported.summary.shainCount).toBe(2);
    expect(imported.summary.lineTarget).toBe(23);
    expect(imported.summary.sanitizedNotesCount).toBeGreaterThanOrEqual(2);

    // Ensure NO medical wording survived anywhere in imported operator metadata
    for (const op of imported.config.operators) {
      expect(op.roleLabel.toLowerCase()).not.toMatch(/\b(dor|m[aã]os?|incha[çc]o|p[eé]s?|laudo|cirurgia|atestado)\b/i);
    }

    // Verify 23 line slots & exact per-area slots on all 31 days of December 2026
    const lineAreas = imported.config.areas.filter((a) => a.isLineSlot);
    for (const dk of getMonthDays('2026-12')) {
      const counts = countLineCoverageForDay(imported.month, dk, imported.config);
      let total = 0;
      for (const area of lineAreas) {
        expect(counts[area.code], `${dk} ${area.code}`).toBe(area.slotsPerDay);
        total += counts[area.code] ?? 0;
      }
      expect(total, `Total na linha em ${dk}`).toBe(23);
    }

    // Training progress: 5 nov + 20 dec = 25/30
    const progress = calculateTrainingProgress(imported.month, imported.config);
    expect(progress.length).toBe(1);
    expect(progress[0].completedDays).toBe(25);
    expect(progress[0].targetDays).toBe(30);

    // Balance matches official sheet summary (~3.39 avg load, 12 favored, 7 overloaded)
    const balance = calculateMonthBalance(imported.month, imported.config);
    expect(balance.generalAvgLoad).toBeCloseTo(3.39, 1);
    expect(balance.favoredCount).toBe(12);
    expect(balance.overloadedCount).toBe(7);

    // Golden-rule violations check (reported count only, no names printed)
    const violations = validateMonthRules(imported.month, imported.config);
    console.log(
      `[test:local] Import OK: 37 ops, 23 vagas/dia × 31d, média=${balance.generalAvgLoad.toFixed(2)}, fav=${balance.favoredCount}, sobrec=${balance.overloadedCount}, alertas_regra=${violations.length}, sanitizados=${imported.summary.sanitizedNotesCount}`,
    );

    // Round-trip export -> re-import without data loss
    const wbOut = exportHaidaiToWorkbook(
      {
        config: imported.config,
        stateMeta: { stateVersion: 1, updatedBy: 'Teste', updatedAt: new Date().toISOString() },
        months: { '2026-12': imported.month },
        handovers: [],
        auditLog: [],
      },
      '2026-12',
    );
    const outArray = XLSX.write(wbOut, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const reimported = parseHaidaiWorkbook(outArray, rules, 'Reimport');
    expect(reimported.summary.rotatingCount).toBe(37);
    expect(reimported.summary.lineTarget).toBe(23);
    const reBal = calculateMonthBalance(reimported.month, reimported.config);
    expect(reBal.generalAvgLoad).toBeCloseTo(balance.generalAvgLoad, 2);
  });
});
