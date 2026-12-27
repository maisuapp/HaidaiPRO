import * as XLSX from 'xlsx';
import type {
  AreaConfig,
  GroupCode,
  HaidaiConfigState,
  HaidaiSnapshot,
  LocalRulesConfig,
  MonthSchedule,
  Operator,
  ReductionRule,
} from '../types';
import { DEFAULT_CYCLE_BASE_DATE, getMonthDays } from './cycle';
import { calculateMonthBalance } from './balance';
import { computeMirroredCell } from './rules';

const MEDICAL_PATTERNS: RegExp[] = [
  /\bdor(es)?\b/i,
  /\bm[aã]os?\b/i,
  /\bincha[çc]o\b/i,
  /\bles[aã]o\b/i,
  /\bsa[uú]de\b/i,
  /\bm[eé]dic[oa]s?\b/i,
  /\bcoluna\b/i,
  /\bjoelhos?\b/i,
  /\bp[eé]s?\b/i,
  /\bombros?\b/i,
  /\bcirurgia\b/i,
  /\btendinite\b/i,
  /\blaudo\b/i,
  /\bh[eé]rnia\b/i,
  /\bdoen[çc]a\b/i,
  /\batestado\b/i,
  /\bfisioterapia\b/i,
  /restri[çc][aã]o\s+m[eé]dica/i,
  /\bdefici[eê]ncia\b/i,
];

/**
 * Scrubs any medical / health notes from imported text.
 * Per security rule (Section 2): NEVER import medical observations; use only "Restrição operacional".
 */
export function sanitizeRoleLabel(raw: string): { roleLabel: string; operationalNote?: string } {
  const cleaned = raw.trim();
  if (!cleaned) return { roleLabel: 'Operador' };
  const hasMedical = MEDICAL_PATTERNS.some((re) => re.test(cleaned));
  if (hasMedical) {
    // Strip the parenthetical health description and keep only safe operational hints
    const withoutParen = cleaned
      .replace(/\([^)]*\)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const safeLabel = withoutParen ? `${withoutParen} (Restrição operacional)` : 'Operador (Restrição operacional)';
    return {
      roleLabel: safeLabel,
      operationalNote: 'Restrição operacional',
    };
  }
  return { roleLabel: cleaned };
}

function asBoolSN(val: unknown): boolean {
  const s = String(val ?? '').trim().toUpperCase();
  return s === 'S' || s === 'SIM' || s === 'YES' || s === 'Y' || s === 'TRUE' || s === '1';
}

function slugId(prefix: string, name: string, idx: number): string {
  const base = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  return `${prefix}-${idx + 1}-${base || 'op'}`;
}

function detectMonthKeyFromSheet(ws: XLSX.WorkSheet): string {
  const title = String(ws['A1']?.v ?? '').toUpperCase();
  if (title.includes('DEZEMBRO') && title.includes('2026')) return '2026-12';
  const match = title.match(/(20\d{2})[-/](\d{1,2})/);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}`;
  const ptMonths: Record<string, string> = {
    JANEIRO: '01',
    FEVEREIRO: '02',
    MARCO: '03',
    MARÇO: '03',
    ABRIL: '04',
    MAIO: '05',
    JUNHO: '06',
    JULHO: '07',
    AGOSTO: '08',
    SETEMBRO: '09',
    OUTUBRO: '10',
    NOVEMBRO: '11',
    DEZEMBRO: '12',
  };
  for (const [mName, mm] of Object.entries(ptMonths)) {
    if (title.includes(mName)) {
      const ym = title.match(/20\d{2}/);
      if (ym) return `${ym[0]}-${mm}`;
    }
  }
  return '2026-12';
}

export interface ParsedLocalRulesFile {
  espelhamentoTreinamento?: Array<{
    treinando: string;
    instrutor: string;
    sufixo?: string;
    diasNovembro?: number;
    diasDezembro?: number;
    totalDiasUteis?: number;
  }>;
  restricaoAreasOperador?: Array<{
    operador: string;
    areasPermitidas: string[];
    motivo?: string;
  }>;
  maisena?: {
    titular: string;
    substitutoFolga: string;
    substitutoFalta?: string;
  };
  somenteHsr8?: Array<{
    operador: string;
    permiteMaisena?: boolean;
  }>;
  a7ApoioTreino?: {
    peso?: number;
  };
  kls?: Partial<Record<GroupCode, string>>;
}

export function normalizeLocalRules(raw?: ParsedLocalRulesFile | null): LocalRulesConfig {
  if (!raw) {
    return {
      mirrorTraining: [],
      operatorAreaRestrictions: [],
      hsr8Only: [],
      a7Weight: 4.5,
    };
  }
  return {
    mirrorTraining: (raw.espelhamentoTreinamento ?? []).map((m) => ({
      traineeName: m.treinando,
      instructorName: m.instrutor,
      suffix: m.sufixo || '#',
      priorMonthDays: m.diasNovembro ?? 0,
      currentMonthDays: m.diasDezembro ?? 0,
      totalTargetDays: m.totalDiasUteis ?? 30,
    })),
    operatorAreaRestrictions: (raw.restricaoAreasOperador ?? []).map((r) => ({
      operatorName: r.operador,
      allowedAreas: r.areasPermitidas,
      reason: r.motivo || 'Restrição operacional',
    })),
    maisena: raw.maisena
      ? {
          primaryName: raw.maisena.titular,
          backupName: raw.maisena.substitutoFolga || raw.maisena.substitutoFalta || '',
        }
      : undefined,
    hsr8Only: (raw.somenteHsr8 ?? []).map((s) => ({
      operatorName: s.operador,
      allowMaisena: Boolean(s.permiteMaisena),
    })),
    a7Weight: raw.a7ApoioTreino?.peso ?? 4.5,
    kls: raw.kls,
  };
}

export interface WorkbookImportResult {
  config: HaidaiConfigState;
  month: MonthSchedule;
  warnings: string[];
  summary: {
    monthKey: string;
    operatorCount: number;
    rotatingCount: number;
    groupCounts: Record<GroupCode, number>;
    klCount: number;
    shainCount: number;
    areaCount: number;
    lineTarget: number;
    reductionCount: number;
    sanitizedNotesCount: number;
  };
}

export function parseHaidaiWorkbook(
  data: ArrayBuffer | Uint8Array,
  localRulesInput?: ParsedLocalRulesFile | null,
  importedBy = 'Importação .xlsx',
): WorkbookImportResult {
  const wb = XLSX.read(data, { type: 'array', cellDates: false });
  const warnings: string[] = [];
  let sanitizedNotesCount = 0;

  const areasSheet = wb.Sheets['Areas'];
  const opsSheet = wb.Sheets['Operadores'];
  const escalaSheet = wb.Sheets['Escala'];
  const faltasSheet = wb.Sheets['Faltas'];

  if (!escalaSheet) {
    throw new Error('Aba "Escala" não encontrada no arquivo .xlsx.');
  }

  // 1. Parse Areas + Thresholds
  const areas: AreaConfig[] = [];
  let loadTolerance = 0.4;
  let favorToleranceDays = 1.0;

  if (areasSheet) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(areasSheet, { header: 1, defval: '' });
    let areasStartRow = 4;
    for (let r = 0; r < Math.min(10, rows.length); r += 1) {
      const c0 = String(rows[r]?.[0] ?? '').trim().toLowerCase();
      if (c0 === 'código' || c0 === 'codigo') {
        areasStartRow = r + 1;
        break;
      }
    }
    for (let r = areasStartRow; r < rows.length; r += 1) {
      const row = rows[r] ?? [];
      const code = String(row[0] ?? '').trim().toUpperCase();
      if (!code || code.startsWith('GL-') || code === 'KL' || code === 'A8') continue;
      // Avoid duplicate A7 metadata row at bottom (e.g., row 31 "Fixo SHAIN")
      if (areas.some((a) => a.code === code)) continue;

      const slotsRaw = Number(row[7]);
      const slotsPerDay = Number.isFinite(slotsRaw) && slotsRaw > 0 ? slotsRaw : 0;
      const isLineSlot =
        code !== 'CORINGA' &&
        code !== 'FALTA' &&
        code !== 'A7' &&
        slotsPerDay > 0;

      areas.push({
        code,
        description: String(row[1] ?? code).trim(),
        machines: String(row[2] ?? '-').trim(),
        usualOperators: String(row[3] ?? '-').trim(),
        weight: Number(row[4]) || 0,
        isHsr8: asBoolSN(row[5]),
        allowedForRestricted4m2p: asBoolSN(row[6]),
        slotsPerDay,
        isFavorable: asBoolSN(row[8]),
        isHeavy: asBoolSN(row[9]),
        isLineSlot,
      });

      const paramLabel = String(row[11] ?? '').toLowerCase();
      const paramVal = Number(row[12]);
      if (Number.isFinite(paramVal) && paramLabel.includes('carga')) {
        loadTolerance = paramVal;
      } else if (Number.isFinite(paramVal) && paramLabel.includes('favorec')) {
        favorToleranceDays = paramVal;
      }
    }
  } else {
    warnings.push('Aba "Areas" não encontrada; usando lista padrão vazia.');
  }

  // 2. Parse Operadores (sanitizing ALL medical text!)
  const opMetaByName = new Map<string, Partial<Operator>>();
  if (opsSheet) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(opsSheet, { header: 1, defval: '' });
    let opsStartRow = 4;
    for (let r = 0; r < Math.min(10, rows.length); r += 1) {
      const c0 = String(rows[r]?.[0] ?? '').trim().toLowerCase();
      const c1 = String(rows[r]?.[1] ?? '').trim().toLowerCase();
      if (c0 === 'grupo' && c1 === 'nome') {
        opsStartRow = r + 1;
        break;
      }
    }
    for (let r = opsStartRow; r < rows.length; r += 1) {
      const row = rows[r] ?? [];
      const grpRaw = String(row[0] ?? '').trim().toUpperCase();
      const name = String(row[1] ?? '').trim();
      if (!name || !['A', 'B', 'C'].includes(grpRaw)) continue;
      const rawRole = String(row[2] ?? '').trim();
      const sanitized = sanitizeRoleLabel(rawRole);
      if (sanitized.operationalNote) sanitizedNotesCount += 1;

      const isTrainee =
        rawRole.toLowerCase().includes('treinamento') ||
        rawRole.toLowerCase().includes('acompanha');

      opMetaByName.set(name.toLowerCase(), {
        group: grpRaw as GroupCode,
        name,
        roleLabel: sanitized.roleLabel,
        operationalNote: sanitized.operationalNote,
        roleType: 'OPERATOR',
        canHsr8: asBoolSN(row[3]),
        canMaisena: asBoolSN(row[4]),
        only4m2p: asBoolSN(row[5]),
        onlyHsr8AndMaisena: asBoolSN(row[6]),
        canCoringa: asBoolSN(row[7]),
        isTrainee,
      });
    }
  }

  // 3. Parse Escala (rows + day columns)
  const monthKey = detectMonthKeyFromSheet(escalaSheet);
  const escalaRows = XLSX.utils.sheet_to_json<unknown[]>(escalaSheet, { header: 1, defval: '' });

  // Locate header row containing "Grupo" and "Nome"
  let headerRowIdx = 4;
  for (let r = 0; r < Math.min(10, escalaRows.length); r += 1) {
    const c0 = String(escalaRows[r]?.[0] ?? '').trim().toLowerCase();
    const c1 = String(escalaRows[r]?.[1] ?? '').trim().toLowerCase();
    if (c0 === 'grupo' && c1 === 'nome') {
      headerRowIdx = r;
      break;
    }
  }

  const headerRow = escalaRows[headerRowIdx] ?? [];
  const dayCols: Array<{ colIdx: number; dayNum: number }> = [];
  for (let c = 4; c < headerRow.length; c += 1) {
    const cellAddr = XLSX.utils.encode_cell({ r: headerRowIdx, c });
    const rawCell = escalaSheet[cellAddr];
    const v = rawCell?.v;
    let dayNum = 0;
    if (typeof v === 'number' && v >= 1 && v <= 31) {
      dayNum = Math.round(v);
    } else if (typeof v === 'number' && v > 40000) {
      // Excel serial date
      const parsed = XLSX.SSF.parse_date_code(v);
      dayNum = parsed?.d ?? 0;
    } else if (typeof v === 'string' && /^\d{1,2}$/.test(v.trim())) {
      dayNum = Number(v.trim());
    }
    if (dayNum >= 1 && dayNum <= 31 && !dayCols.some((d) => d.dayNum === dayNum)) {
      dayCols.push({ colIdx: c, dayNum });
    }
  }

  const operators: Operator[] = [];
  const cells: Record<string, Record<string, string>> = {};
  let opIdx = 0;

  for (let r = headerRowIdx + 1; r < escalaRows.length; r += 1) {
    const row = escalaRows[r] ?? [];
    const grp = String(row[0] ?? '').trim().toUpperCase();
    const name = String(row[1] ?? '').trim();
    if (!name || !grp) continue;
    if (!['A', 'B', 'C', 'KL-A', 'KL-C', 'SHAIN'].includes(grp)) continue;

    const meta = opMetaByName.get(name.toLowerCase());
    const rawRole = String(row[3] ?? '').trim();
    const roleSan = meta ? { roleLabel: meta.roleLabel || 'Operador', operationalNote: meta.operationalNote } : sanitizeRoleLabel(rawRole);
    if (!meta && roleSan.operationalNote) sanitizedNotesCount += 1;

    const roleType = grp === 'SHAIN' ? 'SHAIN' : grp.startsWith('KL') ? 'KL' : 'OPERATOR';
    const id = slugId(grp.toLowerCase(), name, opIdx);
    opIdx += 1;

    const op: Operator = {
      id,
      group: grp as Operator['group'],
      name,
      roleLabel: roleSan.roleLabel,
      roleType,
      canHsr8: meta?.canHsr8 ?? asBoolSN(row[2]),
      canMaisena: meta?.canMaisena ?? false,
      only4m2p: meta?.only4m2p ?? false,
      onlyHsr8AndMaisena: meta?.onlyHsr8AndMaisena ?? false,
      canCoringa: meta?.canCoringa ?? false,
      isTrainee: meta?.isTrainee ?? false,
      active: true,
      operationalNote: roleSan.operationalNote,
    };

    const rowCells: Record<string, string> = {};
    for (const { colIdx, dayNum } of dayCols) {
      const val = String(row[colIdx] ?? '').trim();
      rowCells[String(dayNum)] = val;
    }

    if (roleType === 'SHAIN') {
      const firstArea = Object.values(rowCells).find((v) => v && v !== '休') || 'A7';
      op.fixedArea = firstArea;
    }

    operators.push(op);
    cells[op.id] = rowCells;
  }

  // 4. Parse Faltas (lineTarget, reductions, emergency steps)
  let lineTarget = areas.filter((a) => a.isLineSlot).reduce((sum, a) => sum + a.slotsPerDay, 0) || 23;
  const reductions: ReductionRule[] = [];
  const emergencySteps: string[] = [];

  if (faltasSheet) {
    const fRows = XLSX.utils.sheet_to_json<unknown[]>(faltasSheet, { header: 1, defval: '' });
    for (let r = 0; r < fRows.length; r += 1) {
      const row = fRows[r] ?? [];
      const label = String(row[0] ?? '').trim();
      if (label.toLowerCase().includes('necessários na linha')) {
        const val = Number(row[1]);
        if (Number.isFinite(val) && val > 0) lineTarget = val;
      }
      if (label.toLowerCase().includes('reduções de emergência')) {
        for (let rr = r + 2; rr < fRows.length; rr += 1) {
          const rRow = fRows[rr] ?? [];
          const idx = Number(rRow[0]);
          const areaCode = String(rRow[1] ?? '').trim().toUpperCase();
          if (!areaCode || !Number.isFinite(idx)) break;
          reductions.push({
            id: `red-${idx}-${areaCode}`,
            order: Number(rRow[4]) || idx,
            areaCode,
            description: String(rRow[2] ?? '').trim(),
            available: asBoolSN(rRow[3]),
          });
        }
      }
      if (label.toLowerCase().includes('plano de emergência')) {
        for (let er = r + 1; er < fRows.length; er += 1) {
          const step = String(fRows[er]?.[0] ?? '').trim();
          if (!step) break;
          // Avoid leaking real KL names inside generic emergency plan text
          const sanitizedStep = step.replace(/\([^)]*\/[^)]*\)/g, '(KLs presentes)');
          emergencySteps.push(sanitizedStep);
        }
      }
    }
  }

  if (reductions.length === 0) {
    reductions.push(
      { id: 'red-1-A17-2', order: 1, areaCode: 'A17-2', description: 'A17-1 e A17-2 rodam juntas com 1 operador', available: true },
      { id: 'red-2-A18-2', order: 2, areaCode: 'A18-2', description: 'A18-1 e A18-2 rodam juntas com 1 operador', available: true },
      { id: 'red-3-A6', order: 3, areaCode: 'A6', description: 'A6 passa de 2 para 1 operador', available: true },
      { id: 'red-4-A10', order: 4, areaCode: 'A10', description: 'A10 passa de 2 para 1 operador', available: true },
      { id: 'red-5-A9', order: 5, areaCode: 'A9', description: 'A9 passa de 2 para 1 operador', available: true },
      { id: 'red-6-A5', order: 6, areaCode: 'A5', description: 'A5 passa de 2 para 1 operador', available: true },
    );
  }

  if (emergencySteps.length === 0) {
    emergencySteps.push(
      '1. Avise o gerente/encarregado imediatamente.',
      '2. Acione os KLs presentes para cobrir posição na linha.',
      '3. Chame operadores do grupo de folga (hora extra voluntária).',
      '4. Aplique todas as reduções configuradas antes de mexer nas áreas pesadas.',
      '5. Respeite as regras de proteção (máx. 1 troca/dia, sem pesada consecutiva, restrições).',
      '6. Se ainda faltar gente, priorize áreas de 6 máquinas.',
      '7. Registre FALTA, substituto e confira o Balanço.',
    );
  }

  // 5. Normalize and apply optional local rules (from dados/regras.local.json)
  const rules = normalizeLocalRules(localRulesInput);
  const opByName = new Map(operators.map((o) => [o.name.toLowerCase(), o]));

  // Infer mirror training rule if none supplied and trainee/instructor pattern exists
  if (rules.mirrorTraining.length === 0) {
    for (const op of operators) {
      if (op.isTrainee && op.roleType === 'OPERATOR') {
        rules.mirrorTraining.push({
          traineeName: op.name,
          instructorName: '',
          suffix: '#',
          priorMonthDays: 5,
          currentMonthDays: Object.values(cells[op.id] ?? {}).filter(
            (v) => v && v !== '休' && v.toUpperCase() !== 'FALTA',
          ).length,
          totalTargetDays: 30,
        });
      }
    }
  }

  for (const r of rules.operatorAreaRestrictions) {
    const op = opByName.get(r.operatorName.toLowerCase());
    if (op) op.allowedAreas = r.allowedAreas;
  }
  for (const h of rules.hsr8Only) {
    const op = opByName.get(h.operatorName.toLowerCase());
    if (op) {
      op.onlyHsr8AndMaisena = true;
      if (h.allowMaisena) op.canMaisena = true;
    }
  }
  for (const mt of rules.mirrorTraining) {
    const trainee = opByName.get(mt.traineeName.toLowerCase());
    const instructor = opByName.get(mt.instructorName.toLowerCase());
    if (trainee && instructor) {
      trainee.isTrainee = true;
      trainee.mirrorOfId = instructor.id;
      trainee.mirrorSuffix = mt.suffix || '#';
      // Populate uncached Excel mirror formula cells when blank
      const traineeRow = cells[trainee.id] ?? {};
      const instrRow = cells[instructor.id] ?? {};
      for (const { dayNum } of dayCols) {
        const key = String(dayNum);
        if (!traineeRow[key] || traineeRow[key].trim() === '') {
          traineeRow[key] = computeMirroredCell(instrRow[key] ?? '休', mt.suffix || '#');
        }
      }
      cells[trainee.id] = traineeRow;
    }
  }

  const groupCounts: Record<GroupCode, number> = { A: 0, B: 0, C: 0 };
  let klCount = 0;
  let shainCount = 0;
  for (const op of operators) {
    if (op.roleType === 'OPERATOR' && (op.group === 'A' || op.group === 'B' || op.group === 'C')) {
      groupCounts[op.group] += 1;
    } else if (op.roleType === 'KL') {
      klCount += 1;
    } else if (op.roleType === 'SHAIN') {
      shainCount += 1;
    }
  }

  if (sanitizedNotesCount > 0) {
    warnings.push(
      `${sanitizedNotesCount} observação(ões) sensível(is) substituída(s) por "Restrição operacional" (Seção 2).`,
    );
  }

  const config: HaidaiConfigState = {
    operators,
    areas,
    reductions: reductions.sort((a, b) => a.order - b.order),
    emergencySteps,
    thresholds: {
      loadTolerance,
      favorToleranceDays,
    },
    lineTarget,
    rules,
    absences: [],
    activeShift: 'DAY',
    cycleBaseDate: DEFAULT_CYCLE_BASE_DATE,
  };

  const month: MonthSchedule = {
    monthKey,
    status: 'RASCUNHO',
    cells,
    dailySwitchCount: {},
    version: 1,
    updatedBy: importedBy,
    updatedAt: new Date().toISOString(),
  };

  return {
    config,
    month,
    warnings,
    summary: {
      monthKey,
      operatorCount: operators.length,
      rotatingCount: groupCounts.A + groupCounts.B + groupCounts.C,
      groupCounts,
      klCount,
      shainCount,
      areaCount: areas.length,
      lineTarget,
      reductionCount: reductions.length,
      sanitizedNotesCount,
    },
  };
}

export function exportHaidaiToWorkbook(snapshot: HaidaiSnapshot, monthKey: string): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const month = snapshot.months[monthKey];
  const { config } = snapshot;
  const days = getMonthDays(monthKey);

  // Sheet 1: Escala
  const escalaHeader = [
    'Grupo',
    'Nome',
    'HSR8',
    'Restr.',
    ...days.map((d) => Number(d.slice(8, 10))),
  ];
  const escalaData: (string | number)[][] = [
    [`ESCALA DE RODÍZIO – HAIDAI (${monthKey})`, '', '', '', ...days.map(() => '')],
    [`Status: ${month?.status ?? 'RASCUNHO'}`, '', '', '', ...days.map(() => '')],
    [],
    escalaHeader,
  ];
  for (const op of config.operators) {
    const row: (string | number)[] = [
      op.group,
      op.name,
      op.canHsr8 ? 'S' : 'N',
      op.operationalNote ? 'Restrição operacional' : op.roleLabel,
      ...days.map((dk) => month?.cells?.[op.id]?.[String(Number(dk.slice(8, 10)))] ?? ''),
    ];
    escalaData.push(row);
  }
  const wsEscala = XLSX.utils.aoa_to_sheet(escalaData);
  XLSX.utils.book_append_sheet(wb, wsEscala, 'Escala');

  // Sheet 2: Operadores
  const opsData: (string | number)[][] = [
    ['Grupo', 'Nome', 'Função', 'HSR8', 'Maisena', 'Só 4m/2p', 'Só HSR8/Maisena', 'Coringa', 'Treinando'],
    ...config.operators
      .filter((o) => o.roleType === 'OPERATOR')
      .map((op) => [
        op.group,
        op.name,
        op.roleLabel,
        op.canHsr8 ? 'S' : 'N',
        op.canMaisena ? 'S' : 'N',
        op.only4m2p ? 'S' : 'N',
        op.onlyHsr8AndMaisena ? 'S' : 'N',
        op.canCoringa ? 'S' : 'N',
        op.isTrainee ? 'S' : 'N',
      ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(opsData), 'Operadores');

  // Sheet 3: Areas
  const areaData: (string | number)[][] = [
    ['Código', 'Descrição', 'Máquinas', 'Operadores', 'Peso', 'HSR8', 'Restr. 4m/2p', 'Vagas/dia', 'Favorável', 'Pesado'],
    ...config.areas.map((a) => [
      a.code,
      a.description,
      a.machines,
      a.usualOperators,
      a.weight,
      a.isHsr8 ? 'S' : 'N',
      a.allowedForRestricted4m2p ? 'S' : 'N',
      a.slotsPerDay,
      a.isFavorable ? 'S' : 'N',
      a.isHeavy ? 'S' : 'N',
    ]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(areaData), 'Areas');

  // Sheet 4: Balanco
  if (month) {
    const bal = calculateMonthBalance(month, config);
    const balData: (string | number)[][] = [
      [
        'Grupo',
        'Operador',
        ...bal.trackedAreas,
        'Dias trab.',
        'Carga total',
        'Média/dia',
        'Desvio vs média',
        'Faltas',
        'Favoráveis',
        'Pesados',
        'Perfil',
        'Status Carga',
        'Equilíbrio',
      ],
      ...bal.rows.map((r) => [
        r.group,
        r.name,
        ...bal.trackedAreas.map((code) => r.areaCounts[code] ?? 0),
        r.daysWorked,
        r.totalLoad,
        Number(r.avgLoadPerDay.toFixed(2)),
        Number(r.deviationVsGeneral.toFixed(2)),
        r.absences,
        r.favorableDays,
        r.heavyDays,
        r.comparisonGroup,
        r.loadStatus,
        r.balanceTag,
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(balData), 'Balanco');
  }

  // Sheet 5: Faltas / Reduções
  const faltasData: (string | number)[][] = [
    ['Ordem', 'Área', 'Descrição', 'Disponível'],
    ...config.reductions.map((r) => [r.order, r.areaCode, r.description, r.available ? 'S' : 'N']),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(faltasData), 'Faltas');

  return wb;
}

export function downloadHaidaiXlsx(snapshot: HaidaiSnapshot, monthKey: string): void {
  const wb = exportHaidaiToWorkbook(snapshot, monthKey);
  XLSX.writeFile(wb, `haidai-${monthKey}.xlsx`);
}

export function downloadHaidaiJson(snapshot: HaidaiSnapshot): void {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `haidai-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
