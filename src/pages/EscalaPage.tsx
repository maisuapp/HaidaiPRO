import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Redo2,
  Search,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { t } from '../i18n';
import {
  addMonths,
  formatMonthLabel,
  getDayOfWeek,
  getMonthDays,
  getWeekdayJP,
} from '../domain/cycle';
import { validateMonthRules } from '../domain/rules';
import { AreaBadge, getAreaCategoryLegend } from '../components/AreaBadge';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { MonthSchedule, Operator } from '../types';

export function EscalaPage() {
  const {
    snapshot,
    selectedMonth,
    setSelectedMonth,
    selectedDate,
    locale,
    online,
    canUndo,
    canRedo,
    undo,
    redo,
    updateCell,
    bulkUpdateDay,
    generateNextMonth,
  } = useHaidai();

  const [query, setQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | 'A' | 'B' | 'C' | 'KL' | 'SHAIN'>('ALL');
  const [editing, setEditing] = useState<{ op: Operator; dateKey: string; value: string } | null>(
    null,
  );
  const [newCellVal, setNewCellVal] = useState('');
  const [previewNext, setPreviewNext] = useState<MonthSchedule | null>(null);
  const [violationsOpen, setViolationsOpen] = useState(false);
  const [bulkDate, setBulkDate] = useState(selectedDate);
  const [bulkScope, setBulkScope] = useState<'ALL' | 'FILTERED'>('ALL');
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);

  const activeShift = snapshot?.config.activeShift ?? 'DAY';
  const month = snapshot?.months[selectedMonth];
  const days = useMemo(() => getMonthDays(selectedMonth), [selectedMonth]);

  const violations = useMemo(() => {
    if (!snapshot || !month) return [];
    return validateMonthRules(month, snapshot.config, snapshot.months);
  }, [month, snapshot]);

  const violationCellSet = useMemo(() => {
    const set = new Set<string>();
    for (const v of violations) {
      set.add(`${v.operatorId}:${v.dateKey}`);
    }
    return set;
  }, [violations]);

  const filteredOperators = useMemo(() => {
    if (!snapshot) return [];
    const q = query.trim().toLowerCase();
    if (activeShift === 'NIGHT') return [];
    return snapshot.config.operators.filter((op) => {
      if (q && !op.name.toLowerCase().includes(q)) return false;
      if (groupFilter === 'ALL') return true;
      if (groupFilter === 'KL') return op.roleType === 'KL';
      if (groupFilter === 'SHAIN') return op.roleType === 'SHAIN';
      return op.group === groupFilter;
    });
  }, [activeShift, groupFilter, query, snapshot]);

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="text-base font-bold">{t(locale, 'emptyDataTitle')}</p>
      </div>
    );
  }

  const areaOptions = [
    '休',
    'FALTA',
    'CORINGA',
    'KL',
    ...snapshot.config.areas
      .filter((a) => a.active !== false && a.code !== 'CORINGA' && a.code !== 'FALTA')
      .map((a) => a.code),
  ];

  const handleOpenPreview = async () => {
    const nextKey = addMonths(selectedMonth, 1);
    const draft = await generateNextMonth(nextKey, false);
    if (draft) setPreviewNext(draft);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedMonth(addMonths(selectedMonth, -1))}
            aria-label="Mês anterior"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <h1 className="text-lg font-extrabold">{formatMonthLabel(selectedMonth, locale)}</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {month ? `${month.status} • v${month.version}` : 'Mês não gerado'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedMonth(addMonths(selectedMonth, 1))}
            aria-label="Próximo mês"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canUndo || !online}
            onClick={() => void undo()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:opacity-40 dark:border-slate-700"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'undo')}</span>
          </button>
          <button
            type="button"
            disabled={!canRedo || !online}
            onClick={() => void redo()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold disabled:opacity-40 dark:border-slate-700"
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'redo')}</span>
          </button>
          <button
            type="button"
            onClick={() => setViolationsOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
              violations.length > 0
                ? 'border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100'
                : 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100'
            }`}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>{violations.length} alertas</span>
          </button>
          <button
            type="button"
            disabled={!online || activeShift === 'NIGHT'}
            onClick={() => void handleOpenPreview()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'generateNextMonth')}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(locale, 'searchOperator')}
            aria-label={t(locale, 'searchOperator')}
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        {(['ALL', 'A', 'B', 'C', 'KL', 'SHAIN'] as const).map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGroupFilter(g)}
            className={`rounded-xl border px-3 py-2 text-xs font-bold ${
              groupFilter === g
                ? 'border-sky-600 bg-sky-600 text-white'
                : 'border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            {g === 'ALL' ? t(locale, 'allGroups') : g}
          </button>
        ))}
      </div>

      {/* Compact legend and bulk operation, collapsed by default */}
      <details className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
        <summary className="cursor-pointer font-semibold text-slate-600 dark:text-slate-300">{t(locale, 'areaLegend')}</summary>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {getAreaCategoryLegend().map((item) => <span key={item.code} className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${item.classes}`}><strong>{item.code}</strong><span>{item.label}</span></span>)}
        </div>
      </details>
      <details className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <summary className="cursor-pointer text-xs font-bold text-slate-600 dark:text-slate-300">{t(locale, 'massRest')}</summary>
        <section className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-[150px]">
          <label htmlFor="bulk-rest-date" className="mb-1 block text-xs font-bold">Aplicar folga em massa — data</label>
          <input id="bulk-rest-date" type="date" min={`${selectedMonth}-01`} max={`${selectedMonth}-${String(days.length).padStart(2, '0')}`} value={bulkDate.startsWith(selectedMonth) ? bulkDate : `${selectedMonth}-01`} onChange={(e) => setBulkDate(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
        </div>
        <div className="min-w-[210px]">
          <label htmlFor="bulk-rest-scope" className="mb-1 block text-xs font-bold">Abrangência</label>
          <select id="bulk-rest-scope" value={bulkScope} onChange={(e) => setBulkScope(e.target.value as 'ALL' | 'FILTERED')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
            <option value="ALL">Todos os operadores ativos</option>
            <option value="FILTERED">Somente operadores do filtro atual</option>
          </select>
        </div>
        <button type="button" disabled={!online || !month || activeShift === 'NIGHT'} onClick={() => setBulkConfirmOpen(true)} className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-50">Aplicar 休 para {bulkScope === 'ALL' ? snapshot.config.operators.filter((op) => op.active).length : filteredOperators.filter((op) => op.active).length} operadores</button>
        <p className="w-full text-[11px] text-slate-500 dark:text-slate-400">Apenas a data escolhida será alterada. As demais células serão preservadas.</p>
        </section>
      </details>

      {/* Sticky Matrix */}
      {!month ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-base font-bold">Ainda não existe escala para {formatMonthLabel(selectedMonth, locale)}.</p>
          <button
            type="button"
            disabled={!online}
            onClick={async () => {
              const draft = await generateNextMonth(selectedMonth, false);
              if (draft) setPreviewNext(draft);
            }}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Gerar {formatMonthLabel(selectedMonth, locale)} (com prévia)</span>
          </button>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="escala-matrix-caption"
          className="matrix-wrapper rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <table className="matrix-table w-max text-left text-xs">
            <caption id="escala-matrix-caption" className="sr-only">
              Matriz mensal de rodízio {formatMonthLabel(selectedMonth, locale)}
            </caption>
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="sticky-col-group border-r border-b border-slate-700 bg-slate-900 px-2 py-2 text-center font-bold">
                  {t(locale, 'group')}
                </th>
                <th className="sticky-col-name border-r border-b border-slate-700 bg-slate-900 px-2.5 py-2 font-bold">
                  {t(locale, 'operator')}
                </th>
                {days.map((dk) => {
                  const day = Number(dk.slice(8, 10));
                  const dow = getDayOfWeek(dk);
                  const isToday = dk === selectedDate;
                  const headBg = isToday
                    ? 'bg-amber-500 text-slate-950'
                    : dow === 0
                      ? 'bg-rose-800 text-white'
                      : dow === 6
                        ? 'bg-sky-800 text-white'
                        : 'bg-slate-900 text-white';
                  return (
                    <th
                      key={dk}
                      className={`min-w-[64px] border-r border-b border-slate-700 px-1 py-1.5 text-center font-bold ${headBg}`}
                    >
                      <div className="text-[11px] leading-tight">{getWeekdayJP(dk)}</div>
                      <div className="text-sm">{day}</div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filteredOperators.map((op) => (
                <tr
                  key={op.id}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <th className="sticky-col-group border-r border-b border-slate-200 bg-slate-50 px-1 py-2 text-center font-bold dark:border-slate-800 dark:bg-slate-900">
                    {op.group}
                  </th>
                  <th className="sticky-col-name border-r border-b border-slate-200 bg-white px-2 py-2 font-bold dark:border-slate-800 dark:bg-slate-900">
                    <div className="truncate">{op.name}</div>
                    {op.isTrainee && (
                      <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        Treino (#)
                      </div>
                    )}
                  </th>
                  {days.map((dk) => {
                    const dayNum = String(Number(dk.slice(8, 10)));
                    const val = month.cells[op.id]?.[dayNum] ?? '';
                    const hasWarn = violationCellSet.has(`${op.id}:${dk}`);
                    const isToday = dk === selectedDate;
                    return (
                      <td
                        key={dk}
                        className={`border-r border-b border-slate-200 p-1 text-center dark:border-slate-800 ${
                          isToday ? 'bg-amber-50/70 dark:bg-amber-950/30' : ''
                        }`}
                      >
                        <button
                          type="button"
                          disabled={!online}
                          onClick={() => {
                            setEditing({ op, dateKey: dk, value: val });
                            setNewCellVal(val);
                          }}
                          className={`flex min-h-[36px] w-full items-center justify-center rounded-md transition hover:scale-[1.03] ${
                            hasWarn ? 'ring-2 ring-amber-500' : ''
                          }`}
                          title={hasWarn ? 'Alerta de regra neste dia' : `${op.name} — ${dk}`}
                        >
                          <AreaBadge code={val || '休'} compact />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Cell Edit Dialog */}
      <ConfirmDialog
        open={Boolean(editing)}
        title={editing ? `${editing.op.name} — ${editing.dateKey}` : ''}
        onClose={() => setEditing(null)}
      >
        {editing && (
          <div className="space-y-4">
            <div>
              <label htmlFor="cell-area-select" className="mb-1.5 block text-sm font-bold">
                Alocação do dia
              </label>
              <select
                id="cell-area-select"
                value={newCellVal}
                onChange={(e) => setNewCellVal(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base dark:border-slate-700 dark:bg-slate-800"
              >
                {!areaOptions.includes(newCellVal) && newCellVal && (
                  <option value={newCellVal}>{newCellVal}</option>
                )}
                {areaOptions.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Ao alterar o instrutor, o espelhamento (#) do treinando é atualizado automaticamente.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold dark:border-slate-700"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updateCell(editing.dateKey, editing.op.id, newCellVal);
                  setEditing(null);
                }}
                className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white hover:bg-sky-500"
              >
                {t(locale, 'save')}
              </button>
            </div>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={bulkConfirmOpen}
        title="Confirmar folga em massa"
        onClose={() => setBulkConfirmOpen(false)}
      >
        <div className="space-y-4">
          <p className="text-sm">Aplicar <strong>休 (folga)</strong> em <strong>{bulkScope === 'ALL' ? snapshot.config.operators.filter((op) => op.active).length : filteredOperators.filter((op) => op.active).length} operadores ativos</strong> no dia <strong>{bulkDate.startsWith(selectedMonth) ? bulkDate : `${selectedMonth}-01`}</strong>?</p>
          <p className="text-xs text-slate-500">A ação será registrada no histórico e poderá ser revertida pelo botão Desfazer.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setBulkConfirmOpen(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold dark:border-slate-700">Cancelar</button>
            <button type="button" onClick={async () => {
              const targets = (bulkScope === 'ALL' ? snapshot.config.operators : filteredOperators).filter((op) => op.active);
              const dateKey = bulkDate.startsWith(selectedMonth) ? bulkDate : `${selectedMonth}-01`;
              await bulkUpdateDay(dateKey, targets.map((op) => op.id), '休');
              setBulkConfirmOpen(false);
            }} className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white">Confirmar e salvar</button>
          </div>
        </div>
      </ConfirmDialog>

      {/* Violations Review Dialog */}
      <ConfirmDialog
        open={violationsOpen}
        title={`Alertas das Regras de Ouro (${violations.length})`}
        onClose={() => setViolationsOpen(false)}
        maxWidthClass="max-w-2xl"
      >
        {violations.length === 0 ? (
          <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            Nenhuma violação detectada neste mês.
          </p>
        ) : (
          <div className="space-y-2 text-sm">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Violações importadas são apenas sinalizadas para revisão — nunca alteradas automaticamente.
            </p>
            <ul className="space-y-1.5">
              {violations.slice(0, 120).map((v) => (
                <li
                  key={v.id}
                  className={`rounded-xl border px-3 py-2 ${
                    v.severity === 'error'
                      ? 'border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-100'
                      : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100'
                  }`}
                >
                  <strong>{v.dateKey}</strong> • {v.operatorName} [{v.areaCode}]: {v.message}
                </li>
              ))}
            </ul>
            {violations.length > 120 && (
              <p className="text-xs text-slate-500">Mostrando os primeiros 120 alertas.</p>
            )}
          </div>
        )}
      </ConfirmDialog>

      {/* Next Month Generator Preview */}
      <ConfirmDialog
        open={Boolean(previewNext)}
        title={previewNext ? `Prévia: ${formatMonthLabel(previewNext.monthKey, locale)}` : ''}
        onClose={() => setPreviewNext(null)}
        maxWidthClass="max-w-2xl"
      >
        {previewNext && (
          <div className="space-y-4 text-sm">
            <p>
              Escala gerada seguindo o ciclo 4×2 (base {snapshot.config.cycleBaseDate}), alternando
              áreas pesadas e leves dentro do bloco de 4 dias e respeitando todas as restrições e
              espelhamento de treinamento.
            </p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
              <p className="font-bold">
                Alertas detectados na prévia:{' '}
                {validateMonthRules(previewNext, snapshot.config, snapshot.months).length}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Ao confirmar, o mês será salvo como RASCUNHO para sua revisão.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPreviewNext(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 font-bold dark:border-slate-700"
              >
                {t(locale, 'cancel')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const key = previewNext.monthKey;
                  setPreviewNext(null);
                  await generateNextMonth(key, true);
                }}
                className="rounded-xl bg-sky-600 px-4 py-2 font-bold text-white hover:bg-sky-500"
              >
                Salvar escala de {previewNext.monthKey}
              </button>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
