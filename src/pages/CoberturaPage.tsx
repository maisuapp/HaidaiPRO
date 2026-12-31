import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { addMonths, formatMonthLabel, getMonthDays } from '../domain/cycle';
import { countLineCoverageForDay, evaluateDayCoverage } from '../domain/absences';

export function CoberturaPage() {
  const { snapshot, selectedMonth, setSelectedMonth, locale } = useHaidai();
  const month = snapshot?.months[selectedMonth];
  const days = useMemo(() => getMonthDays(selectedMonth), [selectedMonth]);

  if (!snapshot || !month) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h1 className="text-xl font-extrabold">Cobertura diária (área × dia)</h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">Verde = completo • Vermelho = falta de vaga • Âmbar = acima do previsto.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setSelectedMonth(addMonths(selectedMonth, -1))} aria-label="Mês anterior" className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="min-w-[140px] text-center text-sm font-extrabold">{formatMonthLabel(selectedMonth, locale)}</span>
            <button type="button" onClick={() => setSelectedMonth(addMonths(selectedMonth, 1))} aria-label="Próximo mês" className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="font-bold">Não existe escala carregada para {formatMonthLabel(selectedMonth, locale)}.</p>
          <p className="mt-2 text-sm text-slate-500">Use as setas acima para voltar a um mês disponível ou abra Escala para gerar/carregar este mês.</p>
        </div>
      </div>
    );
  }

  const lineAreas = snapshot.config.areas.filter((a) => a.isLineSlot);
  const dailyCounts = days.map((dk) => ({
    dk,
    counts: countLineCoverageForDay(month, dk, snapshot.config),
    eval: evaluateDayCoverage(month, dk, snapshot.config),
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-xl font-extrabold">Cobertura diária (área × dia)</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Verde = completo • Vermelho = falta de vaga • Âmbar = acima do previsto.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedMonth(addMonths(selectedMonth, -1))}
            aria-label="Mês anterior"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="min-w-[140px] text-center text-sm font-extrabold">
            {formatMonthLabel(selectedMonth, locale)}
          </span>
          <button
            type="button"
            onClick={() => setSelectedMonth(addMonths(selectedMonth, 1))}
            aria-label="Próximo mês"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="Heatmap de cobertura diária"
        className="matrix-wrapper rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <table className="matrix-table w-max text-center text-xs">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="sticky-col-group border-r border-b border-slate-700 bg-slate-900 px-2 py-2 font-bold">
                Vagas
              </th>
              <th className="sticky-col-name border-r border-b border-slate-700 bg-slate-900 px-2.5 py-2 text-left font-bold">
                Área
              </th>
              {days.map((dk) => (
                <th key={dk} className="min-w-[38px] border-r border-b border-slate-700 px-1 py-2 font-bold">
                  {Number(dk.slice(8, 10))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lineAreas.map((area) => (
              <tr key={area.code}>
                <th className="sticky-col-group border-r border-b border-slate-200 bg-slate-50 px-1 py-1.5 font-bold dark:border-slate-800 dark:bg-slate-900">
                  {area.slotsPerDay}
                </th>
                <th className="sticky-col-name border-r border-b border-slate-200 bg-white px-2.5 py-1.5 text-left font-bold dark:border-slate-800 dark:bg-slate-900">
                  {area.code}
                </th>
                {dailyCounts.map(({ dk, counts }) => {
                  const val = counts[area.code] ?? 0;
                  const cls =
                    val === area.slotsPerDay
                      ? 'bg-emerald-100 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100'
                      : val < area.slotsPerDay
                        ? 'bg-red-500 text-white font-extrabold'
                        : 'bg-amber-200 text-amber-950 font-bold dark:bg-amber-900 dark:text-amber-100';
                  return (
                    <td
                      key={dk}
                      className={`border-r border-b border-slate-200 py-1.5 dark:border-slate-800 ${cls}`}
                    >
                      {val}
                    </td>
                  );
                })}
              </tr>
            ))}

            <tr className="font-extrabold">
              <th className="sticky-col-group border-r border-b border-slate-300 bg-slate-200 py-2 dark:border-slate-700 dark:bg-slate-800">
                {snapshot.config.lineTarget}
              </th>
              <th className="sticky-col-name border-r border-b border-slate-300 bg-slate-200 px-2.5 py-2 text-left dark:border-slate-700 dark:bg-slate-800">
                NA LINHA
              </th>
              {dailyCounts.map(({ dk, eval: ev }) => (
                <td
                  key={dk}
                  className={`border-r border-b border-slate-300 py-2 dark:border-slate-700 ${
                    ev.lineCovered === ev.lineTarget
                      ? 'bg-emerald-200 text-emerald-950 dark:bg-emerald-900 dark:text-emerald-100'
                      : 'bg-red-600 text-white'
                  }`}
                >
                  {ev.lineCovered}
                </td>
              ))}
            </tr>

            <tr>
              <th className="sticky-col-group border-r border-b border-slate-200 bg-slate-50 py-1.5 dark:border-slate-800 dark:bg-slate-900">
                flex
              </th>
              <th className="sticky-col-name border-r border-b border-slate-200 bg-white px-2.5 py-1.5 text-left font-bold dark:border-slate-800 dark:bg-slate-900">
                CORINGA
              </th>
              {dailyCounts.map(({ dk, eval: ev }) => (
                <td
                  key={dk}
                  className={`border-r border-b border-slate-200 py-1.5 font-bold dark:border-slate-800 ${
                    ev.reservesPlanned === 0
                      ? 'bg-amber-200 text-amber-950 dark:bg-amber-900/70 dark:text-amber-100'
                      : 'bg-cyan-50 text-cyan-950 dark:bg-cyan-950/60 dark:text-cyan-100'
                  }`}
                >
                  {ev.reservesPlanned}
                </td>
              ))}
            </tr>

            <tr>
              <th className="sticky-col-group border-r border-b border-slate-200 bg-slate-50 py-1.5 dark:border-slate-800 dark:bg-slate-900">
                🚦
              </th>
              <th className="sticky-col-name border-r border-b border-slate-200 bg-white px-2.5 py-1.5 text-left font-bold dark:border-slate-800 dark:bg-slate-900">
                Semáforo
              </th>
              {dailyCounts.map(({ dk, eval: ev }) => (
                <td
                  key={dk}
                  className={`border-r border-b border-slate-200 py-1.5 font-extrabold dark:border-slate-800 ${
                    ev.status === 'VERDE'
                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200'
                      : ev.status === 'VERMELHO'
                        ? 'bg-red-600 text-white'
                        : 'bg-amber-200 text-amber-950 dark:bg-amber-900 dark:text-amber-100'
                  }`}
                >
                  {ev.status === 'VERDE' ? 'OK' : ev.status === 'VERMELHO' ? '!!' : '!'}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
