import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useHaidai } from '../store/useHaidaiStore';
import { calculateMonthBalance } from '../domain/balance';
import { calculateTrainingProgress } from '../domain/rules';
import { addMonths, formatMonthLabel } from '../domain/cycle';

export function BalancoPage() {
  const { snapshot, selectedMonth, setSelectedMonth, locale } = useHaidai();
  const month = snapshot?.months[selectedMonth];

  const balance = useMemo(() => {
    if (!snapshot || !month) return null;
    return calculateMonthBalance(month, snapshot.config);
  }, [month, snapshot]);

  const training = useMemo(() => {
    if (!snapshot || !month) return [];
    return calculateTrainingProgress(month, snapshot.config);
  }, [month, snapshot]);

  if (!snapshot || !month || !balance) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="font-bold">Carregue um mês para visualizar o balanço.</p>
      </div>
    );
  }

  const chartData = balance.rows.map((r) => ({
    name: r.name.length > 10 ? `${r.name.slice(0, 10)}…` : r.name,
    cargaDia: Number(r.avgLoadPerDay.toFixed(2)),
    favoraveis: r.favorableDays,
    pesados: r.heavyDays,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-xl font-extrabold">Balanço de Carga & Equilíbrio</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            <span className="font-bold text-red-700 dark:text-red-400">FAVORECIDO</span> em vermelho •{' '}
            <span className="font-bold text-blue-700 dark:text-blue-400">SOBRECARREGADO</span> em azul • Tolerância carga ±{snapshot.config.thresholds.loadTolerance} / favorecimento ±{snapshot.config.thresholds.favorToleranceDays} dia.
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

      {/* KPI Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-bold text-slate-500">Média geral/dia</p>
          <p className="mt-1 text-2xl font-extrabold">{balance.generalAvgLoad.toFixed(2)}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-bold text-slate-500">Maior / Menor</p>
          <p className="mt-1 text-xl font-extrabold">
            {balance.maxAvgLoad.toFixed(2)} / {balance.minAvgLoad.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950/50">
          <p className="text-xs font-bold text-red-800 dark:text-red-300">FAVORECIDOS</p>
          <p className="mt-1 text-2xl font-extrabold text-red-700 dark:text-red-300">
            {balance.favoredCount}
          </p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 dark:border-blue-900 dark:bg-blue-950/50">
          <p className="text-xs font-bold text-blue-800 dark:text-blue-300">SOBRECARREGADOS</p>
          <p className="mt-1 text-2xl font-extrabold text-blue-700 dark:text-blue-300">
            {balance.overloadedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-bold text-slate-500">Faltas no mês</p>
          <p className="mt-1 text-2xl font-extrabold">{balance.totalAbsences}</p>
        </div>
      </div>

      {/* Training progress */}
      {training.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm dark:border-amber-900 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-extrabold">Progresso de treinamentos</h2>
          <div className="space-y-3">
            {training.map((tr) => (
              <div key={tr.traineeName}>
                <div className="mb-1 flex flex-wrap items-center justify-between text-sm font-bold">
                  <span>
                    {tr.traineeName} {tr.instructorName ? `(espelha ${tr.instructorName})` : ''}
                  </span>
                  <span>
                    {tr.completedDays}/{tr.targetDays} dias ({tr.priorMonthDays} ant. + {tr.currentMonthDays} mês) — {tr.percent}%
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className="h-full rounded-full bg-amber-500 transition-all"
                    style={{ width: `${tr.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-2 text-base font-extrabold">Carga média por dia</h2>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" angle={-45} textAnchor="end" height={68} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine
                  y={balance.generalAvgLoad}
                  stroke="#ef4444"
                  strokeDasharray="4 4"
                  label={{ value: `Média ${balance.generalAvgLoad.toFixed(2)}`, fontSize: 11, fill: '#ef4444' }}
                />
                <Bar dataKey="cargaDia" name="Carga/dia" fill="#0284c7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-2 text-base font-extrabold">Dias favoráveis × pesados</h2>
          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" angle={-45} textAnchor="end" height={68} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="favoraveis" name="Favoráveis" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pesados" name="Pesados" fill="#e11d48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Full balance table */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Tabela detalhada de balanço"
        className="matrix-wrapper rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <table className="matrix-table w-max text-left text-xs">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="sticky-col-group border-r border-b border-slate-700 bg-slate-900 px-2 py-2 text-center font-bold">
                Grp
              </th>
              <th className="sticky-col-name border-r border-b border-slate-700 bg-slate-900 px-2.5 py-2 font-bold">
                Operador
              </th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Dias</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Carga</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Média/d</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Desvio</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Faltas</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Fav.</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Pes.</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Perfil</th>
              <th className="border-r border-b border-slate-700 px-2 py-2 text-center">Status Carga</th>
              <th className="border-r border-b border-slate-700 px-2.5 py-2 text-center">Equilíbrio</th>
            </tr>
          </thead>
          <tbody>
            {balance.rows.map((row) => (
              <tr key={row.operatorId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <th className="sticky-col-group border-r border-b border-slate-200 bg-slate-50 px-1 py-2 text-center font-bold dark:border-slate-800 dark:bg-slate-900">
                  {row.group}
                </th>
                <th className="sticky-col-name border-r border-b border-slate-200 bg-white px-2.5 py-2 font-bold dark:border-slate-800 dark:bg-slate-900">
                  <div className="truncate">{row.name}</div>
                </th>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center dark:border-slate-800">
                  {row.daysWorked}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center dark:border-slate-800">
                  {row.totalLoad.toFixed(1)}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center font-bold dark:border-slate-800">
                  {row.avgLoadPerDay.toFixed(2)}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center dark:border-slate-800">
                  {row.deviationVsGeneral >= 0 ? '+' : ''}
                  {row.deviationVsGeneral.toFixed(2)}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center dark:border-slate-800">
                  {row.absences}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center dark:border-slate-800">
                  {row.favorableDays}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center dark:border-slate-800">
                  {row.heavyDays}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center dark:border-slate-800">
                  {row.comparisonGroup}
                </td>
                <td className="border-r border-b border-slate-200 px-2 py-2 text-center font-bold dark:border-slate-800">
                  {row.loadStatus}
                </td>
                <td
                  className={`border-r border-b border-slate-200 px-2.5 py-2 text-center font-extrabold dark:border-slate-800 ${
                    row.balanceTag === 'FAVORECIDO'
                      ? 'bg-red-100 text-red-900 dark:bg-red-950/70 dark:text-red-200'
                      : row.balanceTag === 'SOBRECARREGADO'
                        ? 'bg-blue-100 text-blue-900 dark:bg-blue-950/70 dark:text-blue-200'
                        : ''
                  }`}
                >
                  {row.balanceTag}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
