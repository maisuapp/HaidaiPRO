import type { GroupCode } from '../types';

export const DEFAULT_CYCLE_BASE_DATE = '2026-12-01';

const JP_WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;
const PT_WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;
const PT_MONTHS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatDateKey(year: number, month1Based: number, day: number): string {
  const mm = String(month1Based).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function toMonthKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function getDaysInMonth(monthKey: string): number {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function getMonthDays(monthKey: string): string[] {
  const [y, m] = monthKey.split('-').map(Number);
  const count = getDaysInMonth(monthKey);
  return Array.from({ length: count }, (_, idx) => formatDateKey(y, m, idx + 1));
}

export function addMonths(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function addDays(dateKey: string, delta: number): string {
  const d = parseDateKey(dateKey);
  d.setUTCDate(d.getUTCDate() + delta);
  return formatDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function diffDays(dateKey: string, baseDateKey: string = DEFAULT_CYCLE_BASE_DATE): number {
  const msPerDay = 86_400_000;
  return Math.round((parseDateKey(dateKey).getTime() - parseDateKey(baseDateKey).getTime()) / msPerDay);
}

/**
 * Ciclo 4x2:
 * Base: 2026-12-01
 * m = ((diffDias % 6) + 6) % 6
 * Folga: A se m ∈ {1, 2}; B se m ∈ {3, 4}; C se m ∈ {5, 0}
 */
export function getCycleModulo(dateKey: string, baseDateKey: string = DEFAULT_CYCLE_BASE_DATE): number {
  const diff = diffDays(dateKey, baseDateKey);
  return ((diff % 6) + 6) % 6;
}

export function getOffGroup(dateKey: string, baseDateKey: string = DEFAULT_CYCLE_BASE_DATE): GroupCode {
  const m = getCycleModulo(dateKey, baseDateKey);
  if (m === 1 || m === 2) return 'A';
  if (m === 3 || m === 4) return 'B';
  return 'C';
}

export function getWorkingGroups(dateKey: string, baseDateKey: string = DEFAULT_CYCLE_BASE_DATE): GroupCode[] {
  const off = getOffGroup(dateKey, baseDateKey);
  return (['A', 'B', 'C'] as GroupCode[]).filter((g) => g !== off);
}

export function isGroupOff(
  group: GroupCode,
  dateKey: string,
  baseDateKey: string = DEFAULT_CYCLE_BASE_DATE,
): boolean {
  return getOffGroup(dateKey, baseDateKey) === group;
}

export function isGroupACDay(dateKey: string, baseDateKey: string = DEFAULT_CYCLE_BASE_DATE): boolean {
  return getOffGroup(dateKey, baseDateKey) === 'B';
}

/**
 * Returns 1..4 index inside the 4-day work block for a given group on dateKey,
 * or 0 if the group is off.
 */
export function getWorkBlockDay(
  group: GroupCode,
  dateKey: string,
  baseDateKey: string = DEFAULT_CYCLE_BASE_DATE,
): number {
  const m = getCycleModulo(dateKey, baseDateKey);
  if (group === 'A') {
    if (m === 1 || m === 2) return 0;
    return m >= 3 ? m - 2 : 4; // m=3→1, m=4→2, m=5→3, m=0→4
  }
  if (group === 'B') {
    if (m === 3 || m === 4) return 0;
    return m >= 5 ? m - 4 : m + 2; // m=5→1, m=0→2, m=1→3, m=2→4
  }
  // C
  if (m === 5 || m === 0) return 0;
  return m; // m=1→1, m=2→2, m=3→3, m=4→4
}

export function getWeekdayJP(dateKey: string): string {
  return JP_WEEKDAYS[parseDateKey(dateKey).getUTCDay()];
}

export function getWeekdayPT(dateKey: string): string {
  return PT_WEEKDAYS[parseDateKey(dateKey).getUTCDay()];
}

export function getDayOfWeek(dateKey: string): number {
  return parseDateKey(dateKey).getUTCDay();
}

export function formatMonthLabel(monthKey: string, locale: 'pt' | 'jp' = 'pt'): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (locale === 'jp') return `${y}年${m}月`;
  return `${PT_MONTHS[m - 1]} / ${y}`;
}

export function formatDateBR(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  return `${d}/${m}/${y}`;
}

export function getTodayDateKey(): string {
  const now = new Date();
  return formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Normalize an area code by removing trailing '#' (training shadow marker) */
export function baseAreaCode(raw: string): string {
  return raw.trim().replace(/#+$/, '').toUpperCase();
}

export function isTrainingCell(raw: string): boolean {
  return raw.trim().endsWith('#');
}

export function isRestCell(raw: string): boolean {
  const v = raw.trim();
  return v === '休' || v === '' || v === '-';
}

export function isAbsenceCell(raw: string): boolean {
  return raw.trim().toUpperCase() === 'FALTA';
}
