export type GroupCode = 'A' | 'B' | 'C';
export type OperatorRoleType = 'OPERATOR' | 'KL' | 'SHAIN';
export type ShiftCode = 'DAY' | 'NIGHT';
export type Locale = 'pt' | 'jp';
export type MonthStatus = 'RASCUNHO' | 'PUBLICADO';

export type TrafficLightStatus =
  | 'VERDE'
  | 'AMARELO_KL'
  | 'AMARELO_REDUCOES'
  | 'VERMELHO';

export interface Operator {
  id: string;
  group: GroupCode | 'KL-A' | 'KL-C' | 'SHAIN';
  name: string;
  roleLabel: string;
  roleType: OperatorRoleType;
  canHsr8: boolean;
  canMaisena: boolean;
  only4m2p: boolean;
  onlyHsr8AndMaisena: boolean;
  canCoringa: boolean;
  isTrainee: boolean;
  active: boolean;
  /** Optional generic operational restriction note — NEVER medical notes */
  operationalNote?: string;
  /** Optional fixed slot for SHAIN operators (e.g. A7, A8) */
  fixedArea?: string;
  /** Optional list of allowed areas overriding default (generic rule) */
  allowedAreas?: string[];
  /** Optional training mirror target operator ID */
  mirrorOfId?: string;
  /** Optional mirror suffix (default '#') */
  mirrorSuffix?: string;
}

export interface AreaConfig {
  code: string;
  description: string;
  machines: string;
  usualOperators: string;
  weight: number;
  isHsr8: boolean;
  allowedForRestricted4m2p: boolean;
  slotsPerDay: number;
  isFavorable: boolean;
  isHeavy: boolean;
  isLineSlot: boolean;
  /** Operational sector, e.g. GBARERU, DAD or ICBARERU. */
  sector?: string;
  /** Equipment/process category used by allocation rules. */
  positionType?: 'ECII' | 'HSR8' | 'MAISENA' | 'DAD' | 'ICBARERU' | 'A7_100OVER' | 'OTHER';
  /** Inactive positions remain in historical schedules but cannot be allocated in new schedules. */
  active?: boolean;
}

export interface ReductionRule {
  id: string;
  order: number;
  areaCode: string;
  description: string;
  available: boolean;
}

export interface MirrorTrainingRule {
  traineeName: string;
  instructorName: string;
  suffix: string;
  priorMonthDays: number;
  currentMonthDays: number;
  totalTargetDays: number;
}

export interface OperatorAreaRestrictionRule {
  operatorName: string;
  allowedAreas: string[];
  reason: string;
}

export interface MaisenaRule {
  primaryName: string;
  backupName: string;
}

export interface LocalRulesConfig {
  mirrorTraining: MirrorTrainingRule[];
  operatorAreaRestrictions: OperatorAreaRestrictionRule[];
  maisena?: MaisenaRule;
  hsr8Only: Array<{ operatorName: string; allowMaisena: boolean }>;
  a7Weight?: number;
  kls?: Partial<Record<GroupCode, string>>;
}

export interface BalanceThresholds {
  loadTolerance: number; // default 0.4
  favorToleranceDays: number; // default 1
}

export interface ScheduleCellChange {
  dateKey: string;
  operatorId: string;
  from: string;
  to: string;
}

export interface MonthSchedule {
  monthKey: string; // 'YYYY-MM'
  status: MonthStatus;
  publishedAt?: string;
  publishedBy?: string;
  /** cells[operatorId][dayNumberStr] = area code (e.g. 'A1', 'CORINGA', '休', 'FALTA', 'A10#', 'KL', 'MAISENA') */
  cells: Record<string, Record<string, string>>;
  /** Optional manual area switches inside the same day: switches[dateKey][operatorId] = count */
  dailySwitchCount?: Record<string, Record<string, number>>;
  version: number;
  updatedBy: string;
  updatedAt: string;
}

export interface AbsenceRecord {
  id: string;
  dateKey: string; // 'YYYY-MM-DD'
  operatorId: string;
  originalArea: string;
  coveredByOperatorId?: string;
  coveredByType: 'CORINGA' | 'KL' | 'REDUCAO' | 'BACKUP_MAISENA' | 'SEM_COBERTURA' | 'NAO_DESFALCA';
  reductionArea?: string;
  secondaryVacancyOperatorId?: string;
  secondaryVacancyArea?: string;
  notes?: string;
  createdBy: string;
  createdAt: string;
}

export interface ShiftHandover {
  id: string;
  dateKey: string;
  shiftFrom: ShiftCode;
  shiftTo: ShiftCode;
  notes: string;
  openIssues: string;
  author: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export type AuditCategory =
  | 'ESCALA'
  | 'FALTA'
  | 'TROCA'
  | 'CADASTRO'
  | 'PUBLICACAO'
  | 'IMPORTACAO'
  | 'TURNO'
  | 'GERAL';

export interface AuditEntry {
  id: string;
  dateKey?: string;
  action: string;
  category: AuditCategory;
  summary: string;
  details: Record<string, unknown>;
  actor: string;
  createdAt: string;
}

export interface HaidaiConfigState {
  operators: Operator[];
  areas: AreaConfig[];
  reductions: ReductionRule[];
  emergencySteps: string[];
  thresholds: BalanceThresholds;
  lineTarget: number;
  rules: LocalRulesConfig;
  absences: AbsenceRecord[];
  activeShift: ShiftCode;
  cycleBaseDate: string; // '2026-12-01'
  cycleDayOffsets?: Partial<Record<GroupCode, number[]>>;
}

export interface SyncMeta {
  stateVersion: number;
  updatedBy: string;
  updatedAt: string;
}

export interface HaidaiSnapshot {
  config: HaidaiConfigState;
  stateMeta: SyncMeta;
  months: Record<string, MonthSchedule>;
  handovers: ShiftHandover[];
  auditLog: AuditEntry[];
  lastSyncedAt?: string;
}

export type RuleSeverity = 'error' | 'warning';

export interface RuleViolation {
  id: string;
  dateKey: string;
  operatorId: string;
  operatorName: string;
  code:
    | 'CONSECUTIVE_HEAVY'
    | 'MAX_SWITCHES_DAY'
    | 'HSR8_UNAUTHORIZED'
    | 'CORINGA_UNAUTHORIZED'
    | 'MAISENA_UNAUTHORIZED'
    | 'RESTRICTED_4M2P'
    | 'HSR8_ONLY'
    | 'OPERATOR_AREA_RESTRICTION'
    | 'MIRROR_MISMATCH';
  severity: RuleSeverity;
  message: string;
  areaCode: string;
}

export interface AbsenceCoveragePlanItem {
  absentOperatorId: string;
  absentOperatorName: string;
  originalArea: string;
  impactsLine: boolean;
  coveredByType: 'CORINGA' | 'KL' | 'REDUCAO' | 'BACKUP_MAISENA' | 'SEM_COBERTURA' | 'NAO_DESFALCA';
  substituteOperatorId?: string;
  substituteOperatorName?: string;
  reductionArea?: string;
  reductionDescription?: string;
  actionLabel: string;
  isSecondary?: boolean;
  triggeredByAbsentId?: string;
}

export interface DayCoverageEvaluation {
  dateKey: string;
  lineTarget: number;
  lineCovered: number;
  presentRotatingCount: number;
  reservesPlanned: number;
  reservesAvailable: number;
  reservesWithHsr8: number;
  reservesWithoutHsr8: number;
  klsAvailable: number;
  reductionsAvailable: number;
  greenLimit: number;
  yellowLimit: number;
  absencesImpactingLine: number;
  totalAbsencesReported: number;
  status: TrafficLightStatus;
  statusLabel: string;
  isGroupACDay: boolean;
  plan: AbsenceCoveragePlanItem[];
  emergencySteps: string[];
}

export type ComparisonGroup = 'Com HSR8' | 'Sem HSR8' | 'Fora';
export type LoadStatus = 'OK' | 'Revisar';
export type BalanceTag = 'FAVORECIDO' | 'SOBRECARREGADO' | 'OK' | '-';

export interface OperatorBalanceRow {
  operatorId: string;
  group: string;
  name: string;
  areaCounts: Record<string, number>;
  daysWorked: number;
  totalLoad: number;
  avgLoadPerDay: number;
  deviationVsGeneral: number;
  absences: number;
  favorableDays: number;
  heavyDays: number;
  comparisonGroup: ComparisonGroup;
  favorableDeviation: number | null;
  heavyDeviation: number | null;
  loadStatus: LoadStatus;
  balanceTag: BalanceTag;
}

export interface BalanceSummary {
  rows: OperatorBalanceRow[];
  generalAvgLoad: number;
  maxAvgLoad: number;
  minAvgLoad: number;
  avgFavorableByGroup: Record<'Com HSR8' | 'Sem HSR8', number>;
  avgHeavyByGroup: Record<'Com HSR8' | 'Sem HSR8', number>;
  favoredCount: number;
  overloadedCount: number;
  totalAbsences: number;
  trackedAreas: string[];
}
