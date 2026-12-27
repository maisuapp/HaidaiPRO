import { useState, type FormEvent } from 'react';
import { ArrowLeftRight, History } from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { formatDateBR } from '../domain/cycle';
import type { ShiftCode } from '../types';

export function TurnosPage() {
  const { snapshot, selectedDate, online, saveHandover } = useHaidai();
  const [dateKey, setDateKey] = useState(selectedDate);
  const [shiftFrom, setShiftFrom] = useState<ShiftCode>('DAY');
  const [notes, setNotes] = useState('');
  const [openIssues, setOpenIssues] = useState('');

  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="font-bold">Carregue um haidai para registrar passagens de turno.</p>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!notes.trim()) return;
    const shiftTo: ShiftCode = shiftFrom === 'DAY' ? 'NIGHT' : 'DAY';
    await saveHandover(dateKey, shiftFrom, shiftTo, notes.trim(), openIssues.trim());
    setNotes('');
    setOpenIssues('');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="flex items-center gap-2 text-xl font-extrabold">
          <ArrowLeftRight className="h-5 w-5 text-sky-600" aria-hidden="true" />
          Passagem de Turno (夜勤 ↔ 昼勤) & 4M
        </h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Registre recados operacionais e pendências entre turnos. Evite dados médicos pessoais.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="ho-date" className="mb-1 block text-xs font-bold">
                Data
              </label>
              <input
                id="ho-date"
                type="date"
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="ho-shift" className="mb-1 block text-xs font-bold">
                Direção
              </label>
              <select
                id="ho-shift"
                value={shiftFrom}
                onChange={(e) => setShiftFrom(e.target.value as ShiftCode)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="DAY">昼勤 → 夜勤 (Diurno para Noturno)</option>
                <option value="NIGHT">夜勤 → 昼勤 (Noturno para Diurno)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ho-notes" className="mb-1 block text-xs font-bold">
              Resumo da passagem / 4M
            </label>
            <textarea
              id="ho-notes"
              required
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex.: Linha completa; atenção à redução em A17-2 se houver atraso..."
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div>
            <label htmlFor="ho-issues" className="mb-1 block text-xs font-bold">
              Pendências abertas (opcional)
            </label>
            <input
              id="ho-issues"
              type="text"
              value={openIssues}
              onChange={(e) => setOpenIssues(e.target.value)}
              placeholder="Ex.: Confirmar reserva para o próximo dia"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <button
            type="submit"
            disabled={!online}
            className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            Registrar passagem
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Handover History */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-base font-extrabold">Passagens recentes</h2>
          {snapshot.handovers.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma passagem registrada ainda.</p>
          ) : (
            <ul className="space-y-2.5">
              {snapshot.handovers.map((h) => (
                <li
                  key={h.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-600 dark:text-slate-400">
                    <span>
                      {formatDateBR(h.dateKey)} •{' '}
                      {h.shiftFrom === 'DAY' ? '昼勤 → 夜勤' : '夜勤 → 昼勤'}
                    </span>
                    <span>{h.author}</span>
                  </div>
                  <p className="mt-1.5 font-medium">{h.notes}</p>
                  {h.openIssues && (
                    <p className="mt-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Pendência: {h.openIssues}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Audit Log */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-base font-extrabold">
            <History className="h-4 w-4" aria-hidden="true" />
            Log de auditoria (últimas ações)
          </h2>
          {snapshot.auditLog.length === 0 ? (
            <p className="text-sm text-slate-500">Sem registros no log ainda.</p>
          ) : (
            <ul className="max-h-[420px] space-y-2 overflow-y-auto pr-1 text-xs">
              {snapshot.auditLog.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800"
                >
                  <div className="flex items-center justify-between gap-2 font-bold text-slate-600 dark:text-slate-400">
                    <span>[{entry.category}] {entry.actor}</span>
                    <span>{new Date(entry.createdAt).toLocaleString('pt-BR')}</span>
                  </div>
                  <p className="mt-0.5 text-sm font-medium">{entry.summary}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
