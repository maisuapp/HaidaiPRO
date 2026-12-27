import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, UserMinus } from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { evaluateDayCoverage } from '../domain/absences';
import {
  baseAreaCode,
  formatDateBR,
  isAbsenceCell,
  isRestCell,
  toMonthKey,
} from '../domain/cycle';
import { AreaBadge } from '../components/AreaBadge';

export function FaltasPage() {
  const { snapshot, selectedDate, setSelectedDate, online, registerAbsence } = useHaidai();
  const [simulatedIds, setSimulatedIds] = useState<string[]>([]);

  const monthKey = toMonthKey(selectedDate);
  const dayNum = String(Number(selectedDate.slice(8, 10)));
  const month = snapshot?.months[monthKey];

  const evaluation = useMemo(() => {
    if (!snapshot) return null;
    return evaluateDayCoverage(month, selectedDate, snapshot.config, simulatedIds);
  }, [month, selectedDate, simulatedIds, snapshot]);

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="font-bold">Carregue um haidai primeiro para usar o simulador de faltas.</p>
      </div>
    );
  }

  const candidates = snapshot.config.operators.filter((op) => {
    if (op.roleType !== 'OPERATOR' && op.roleType !== 'KL') return false;
    const raw = (month?.cells[op.id]?.[dayNum] ?? '').trim();
    return !isRestCell(raw);
  });

  const toggleSim = (opId: string) => {
    setSimulatedIds((prev) => {
      if (prev.includes(opId)) return prev.filter((id) => id !== opId);
      if (prev.length >= 10) return prev;
      return [...prev, opId];
    });
  };

  const trafficClasses =
    evaluation?.status === 'VERDE'
      ? 'border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100'
      : evaluation?.status === 'VERMELHO'
        ? 'border-red-500 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950/70 dark:text-red-100'
        : 'border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="text-xl font-extrabold">Faltas & Simulador de Cobertura</h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Ordem: (1) Coringa (preserva HSR8) → (2) KL presente → (3) Reduções editáveis → (4) Plano de emergência.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="faltas-date" className="text-xs font-bold">
            Data:
          </label>
          <input
            id="faltas-date"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              setSimulatedIds([]);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
      </div>

      {evaluation?.isGroupACDay && (
        <div className="flex items-center gap-2 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950 dark:border-amber-600 dark:bg-amber-950/70 dark:text-amber-100">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Dia A+C: 0 Coringa planejado. Qualquer falta aciona KL ou reduções.</span>
        </div>
      )}

      {evaluation && (
        <div className={`rounded-2xl border-2 p-4 ${trafficClasses}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span className="text-base font-extrabold">{evaluation.statusLabel}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs font-bold sm:flex">
              <span>Coringa livre: {evaluation.reservesAvailable} ({evaluation.reservesWithHsr8} HSR8)</span>
              <span>KL presente: {evaluation.klsAvailable}</span>
              <span>Reduções: {evaluation.reductionsAvailable}</span>
              <span>Limite Verde/Amarelo: {evaluation.greenLimit} / {evaluation.yellowLimit}</span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Select simulated absences */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-extrabold">
              Simular ausências ({simulatedIds.length}/10) — {formatDateBR(selectedDate)}
            </h2>
            {simulatedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSimulatedIds([])}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold dark:border-slate-700"
              >
                Limpar
              </button>
            )}
          </div>
          <div className="grid max-h-[420px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {candidates.map((op) => {
              const raw = (month?.cells[op.id]?.[dayNum] ?? '').trim();
              const alreadyAbsent = isAbsenceCell(raw);
              const checked = alreadyAbsent || simulatedIds.includes(op.id);
              return (
                <label
                  key={op.id}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-2.5 text-sm transition ${
                    checked
                      ? 'border-rose-400 bg-rose-50 dark:border-rose-700 dark:bg-rose-950/60'
                      : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={alreadyAbsent}
                      onChange={() => toggleSim(op.id)}
                      className="h-5 w-5 accent-rose-600"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-bold">{op.name}</p>
                      <p className="text-xs text-slate-500">
                        Grp {op.group} {op.canHsr8 ? '• HSR8' : ''}
                      </p>
                    </div>
                  </div>
                  <AreaBadge code={baseAreaCode(raw) || raw} compact />
                </label>
              );
            })}
          </div>
        </section>

        {/* Suggested coverage plan */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-extrabold">Plano de cobertura</h2>
          {!evaluation || evaluation.plan.length === 0 ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Nenhuma falta selecionada ou registrada para este dia.</span>
            </div>
          ) : (
            <ul className="space-y-2">
              {evaluation.plan.map((item, idx) => (
                <li
                  key={`${item.absentOperatorId}-${idx}`}
                  className={`rounded-xl border p-3 text-sm ${
                    item.coveredByType === 'SEM_COBERTURA'
                      ? 'border-red-400 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950/70 dark:text-red-100'
                      : item.coveredByType === 'REDUCAO' || item.coveredByType === 'KL'
                        ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100'
                        : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold">
                      {item.absentOperatorName} ({item.originalArea})
                    </span>
                    <span className="rounded-md bg-slate-900/10 px-2 py-0.5 text-xs font-bold dark:bg-white/10">
                      {item.coveredByType}
                    </span>
                  </div>
                  <p className="mt-1">{item.actionLabel}</p>
                </li>
              ))}
            </ul>
          )}

          {simulatedIds.length > 0 && (
            <button
              type="button"
              disabled={!online || !month}
              onClick={async () => {
                for (const id of simulatedIds) {
                  await registerAbsence(selectedDate, id, true);
                }
                setSimulatedIds([]);
              }}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-3 text-sm font-extrabold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              <UserMinus className="h-4 w-4" aria-hidden="true" />
              <span>Aplicar {simulatedIds.length} falta(s) e substituições na Escala</span>
            </button>
          )}
        </section>
      </div>

      {/* Reduction order + Emergency Plan */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-2.5 text-base font-extrabold">Ordem das reduções (editável em Cadastros)</h2>
          <ol className="space-y-1.5 text-sm">
            {[...snapshot.config.reductions]
              .sort((a, b) => a.order - b.order)
              .map((r) => (
                <li
                  key={r.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 ${
                    r.available
                      ? 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800'
                      : 'border-dashed border-slate-300 opacity-50'
                  }`}
                >
                  <div>
                    <strong>
                      {r.order}. {r.areaCode}
                    </strong>{' '}
                    — {r.description}
                  </div>
                  <span className="shrink-0 text-xs font-bold">
                    {r.available ? 'Ativa' : 'Inativa'}
                  </span>
                </li>
              ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-red-200 bg-red-50/70 p-4 shadow-sm dark:border-red-900 dark:bg-red-950/40">
          <h2 className="mb-2.5 text-base font-extrabold text-red-950 dark:text-red-100">
            Plano de emergência (VERMELHO)
          </h2>
          <ul className="space-y-1.5 text-sm text-red-950 dark:text-red-100">
            {snapshot.config.emergencySteps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
