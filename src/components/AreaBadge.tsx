import { baseAreaCode, isTrainingCell } from '../domain/cycle';

export type AreaVisualCategory =
  | 'heavy'
  | 'two-person'
  | 'four-machine'
  | 'hsr8-16'
  | 'hsr8-light'
  | 'maisena'
  | 'coringa'
  | 'falta'
  | 'off'
  | 'kl'
  | 'a7'
  | 'shain'
  | 'other';

export function classifyArea(rawCode: string): AreaVisualCategory {
  const code = baseAreaCode(rawCode);
  if (!code || code === '休' || code === '-') return 'off';
  if (code === 'FALTA') return 'falta';
  if (code === 'CORINGA') return 'coringa';
  if (code === 'MAISENA') return 'maisena';
  if (code === 'KL') return 'kl';
  if (code === 'A7') return 'a7';
  if (code === 'A8') return 'shain';
  if (code === 'A16-1' || code === 'A16-2') return 'hsr8-16';
  if (code.startsWith('A17') || code.startsWith('A18')) return 'hsr8-light';
  if (code === 'A1' || code === 'A2' || code === 'A3' || code === 'A13' || code === 'A14') return 'heavy';
  if (code === 'A6') return 'heavy';
  if (code === 'A5' || code === 'A9' || code === 'A10') return 'two-person';
  if (code === 'A4' || code === 'A11' || code === 'A12') return 'four-machine';
  return 'other';
}

export function getAreaColorClasses(rawCode: string): string {
  const cat = classifyArea(rawCode);
  switch (cat) {
    case 'heavy':
      return 'bg-rose-100 text-rose-950 border-rose-300 dark:bg-rose-950/70 dark:text-rose-100 dark:border-rose-700';
    case 'two-person':
      return 'bg-amber-100 text-amber-950 border-amber-300 dark:bg-amber-950/70 dark:text-amber-100 dark:border-amber-700';
    case 'four-machine':
      return 'bg-emerald-100 text-emerald-950 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-100 dark:border-emerald-700';
    case 'hsr8-16':
      return 'bg-orange-100 text-orange-950 border-orange-300 dark:bg-orange-950/70 dark:text-orange-100 dark:border-orange-700';
    case 'hsr8-light':
      return 'bg-sky-100 text-sky-950 border-sky-300 dark:bg-sky-950/70 dark:text-sky-100 dark:border-sky-700';
    case 'maisena':
      return 'bg-purple-100 text-purple-950 border-purple-300 dark:bg-purple-950/70 dark:text-purple-100 dark:border-purple-700';
    case 'coringa':
      return 'bg-cyan-100 text-cyan-950 border-cyan-300 dark:bg-cyan-950/70 dark:text-cyan-100 dark:border-cyan-700';
    case 'falta':
      return 'bg-red-600 text-white border-red-700 font-bold';
    case 'off':
      return 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800/70 dark:text-slate-400 dark:border-slate-700';
    case 'kl':
      return 'bg-indigo-100 text-indigo-950 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-100 dark:border-indigo-700';
    case 'a7':
      return 'bg-yellow-100 text-yellow-950 border-yellow-400 dark:bg-yellow-950/70 dark:text-yellow-100 dark:border-yellow-700';
    case 'shain':
      return 'bg-slate-200 text-slate-900 border-slate-400 dark:bg-slate-700 dark:text-slate-100 dark:border-slate-500';
    default:
      return 'bg-slate-100 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600';
  }
}

export function getAreaCategoryLegend(): Array<{ code: string; label: string; classes: string }> {
  return [
    { code: 'A1–3/6/13–14', label: 'Pesada', classes: getAreaColorClasses('A1') },
    { code: 'A5/9/10', label: '2 operadores', classes: getAreaColorClasses('A5') },
    { code: 'A4/11/12', label: '4 máq. / favorável', classes: getAreaColorClasses('A4') },
    { code: 'A16', label: 'HSR8 (2 máq.)', classes: getAreaColorClasses('A16-1') },
    { code: 'A17/18', label: 'HSR8 (tranquila)', classes: getAreaColorClasses('A17-1') },
    { code: 'MAISENA', label: 'Maisena', classes: getAreaColorClasses('MAISENA') },
    { code: 'CORINGA', label: 'Reserva', classes: getAreaColorClasses('CORINGA') },
    { code: 'A7', label: '100over / apoio', classes: getAreaColorClasses('A7') },
    { code: 'FALTA', label: 'Falta', classes: getAreaColorClasses('FALTA') },
    { code: '休', label: 'Folga', classes: getAreaColorClasses('休') },
  ];
}

interface AreaBadgeProps {
  code: string;
  compact?: boolean;
  className?: string;
}

export function AreaBadge({ code, compact = false, className = '' }: AreaBadgeProps) {
  const display = code.trim() || '休';
  const training = isTrainingCell(display);
  const colors = getAreaColorClasses(display);
  return (
    <span
      className={`inline-flex items-center justify-center rounded-md border font-semibold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-xs leading-tight' : 'px-2.5 py-1 text-sm'
      } ${training ? 'ring-2 ring-amber-400/80' : ''} ${colors} ${className}`}
    >
      {display}
    </span>
  );
}
