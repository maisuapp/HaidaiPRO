import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Upload,
  UserMinus,
  Users,
} from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { t } from '../i18n';
import { evaluateDayCoverage } from '../domain/absences';
import { validateMonthRules } from '../domain/rules';
import {
  addDays,
  baseAreaCode,
  formatDateBR,
  getOffGroup,
  getWeekdayJP,
  getWeekdayPT,
  getWorkingGroups,
  isAbsenceCell,
  isRestCell,
  toMonthKey,
} from '../domain/cycle';
import { AreaBadge } from '../components/AreaBadge';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function HojePage() {
  const {
    snapshot,
    selectedDate,
    setSelectedDate,
    locale,
    online,
    registerAbsence,
    swapAreas,
    publishMonth,
  } = useHaidai();

  const [absenceOpen, setAbsenceOpen] = useState(false);
  const [selectedAbsentId, setSelectedAbsentId] = useState('');
  const [swapOpen, setSwapOpen] = useState(false);
  const [swapAId, setSwapAId] = useState('');
  const [swapBId, setSwapBId] = useState('');

  const activeShift = snapshot?.config.activeShift ?? 'DAY';
  const shiftOperators = activeShift === 'NIGHT' ? [] : snapshot?.config.operators ?? [];
  const monthKey = toMonthKey(selectedDate);
  const dayNum = String(Number(selectedDate.slice(8, 10)));
  const month = snapshot?.months[monthKey];

  const evaluation = useMemo(() => {
    if (!snapshot) return null;
    if (activeShift === 'NIGHT') return null;
    return evaluateDayCoverage(month, selectedDate, snapshot.config);
  }, [activeShift, month, selectedDate, snapshot]);

  const ruleWarningsForDay = useMemo(() => {
    if (!snapshot || !month || activeShift === 'NIGHT') return [];
    return validateMonthRules(month, snapshot.config, snapshot.months).filter(
      (v) => v.dateKey === selectedDate,
    );
  }, [activeShift, month, selectedDate, snapshot]);

  if (!snapshot) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
        <Upload className="mx-auto mb-3 h-10 w-10 text-sky-600" aria-hidden="true" />
        <h1 className="text-xl font-extrabold">{t(locale, 'emptyDataTitle')}</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {t(locale, 'emptyDataDesc')}
        </p>
        <Link
          to="/cadastros"
          className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-sky-600 px-5 py-3 text-sm font-bold text-white hover:bg-sky-500"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>{t(locale, 'importXlsx')}</span>
        </Link>
      </div>
    );
  }

  const workingGroups = getWorkingGroups(selectedDate, snapshot.config.cycleBaseDate);
  const offGroup = getOffGroup(selectedDate, snapshot.config.cycleBaseDate);

  // Build station cards
  const lineAreas = snapshot.config.areas.filter((a) => a.isLineSlot);
  const opsWorkingToday = shiftOperators.filter((op) => {
    if (op.roleType !== 'OPERATOR') return false;
    const raw = (month?.cells[op.id]?.[dayNum] ?? '').trim();
    return !isRestCell(raw) && !isAbsenceCell(raw);
  });

  const opsAbsentToday = shiftOperators.filter((op) => {
    const raw = (month?.cells[op.id]?.[dayNum] ?? '').trim();
    return isAbsenceCell(raw);
  });

  const klsToday = shiftOperators.filter((op) => {
    if (op.roleType !== 'KL') return false;
    const raw = (month?.cells[op.id]?.[dayNum] ?? '').trim();
    return !isRestCell(raw) && !isAbsenceCell(raw);
  });

  const shainsToday = shiftOperators.filter((op) => op.roleType === 'SHAIN');

  const reservesToday = opsWorkingToday.filter(
    (op) => baseAreaCode(month?.cells[op.id]?.[dayNum] ?? '') === 'CORINGA',
  );

  const a7Today = opsWorkingToday.filter(
    (op) => baseAreaCode(month?.cells[op.id]?.[dayNum] ?? '') === 'A7',
  );

  const getOccupants = (areaCode: string) =>
    opsWorkingToday.filter((op) => baseAreaCode(month?.cells[op.id]?.[dayNum] ?? '') === areaCode);
  const hsr8Assigned = lineAreas.filter((area) => area.isHsr8).reduce((count, area) => count + getOccupants(area.code).length, 0);

  const trafficColorClasses =
    evaluation?.status === 'VERDE'
      ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100'
      : evaluation?.status === 'VERMELHO'
        ? 'border-red-400 bg-red-50 text-red-950 dark:border-red-700 dark:bg-red-950/70 dark:text-red-100'
        : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100';

  const simulatedCover =
    selectedAbsentId && month
      ? evaluateDayCoverage(month, selectedDate, snapshot.config, [selectedAbsentId])
      : null;

  const selectedAbsentPlan = simulatedCover?.plan.filter(
    (p) => p.absentOperatorId === selectedAbsentId || p.triggeredByAbsentId === selectedAbsentId,
  );

  return (
    <div className="space-y-4">
      {/* Header row with date switcher and publish badge */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, -1))}
            aria-label="Dia anterior"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
              <h1 className="text-lg font-extrabold sm:text-xl">
                {formatDateBR(selectedDate)} ({getWeekdayPT(selectedDate)} / {getWeekdayJP(selectedDate)})
              </h1>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Trabalham: <strong>{workingGroups.join(' + ')}</strong> • Folga ({t(locale, 'offLabel')}):{' '}
              <strong>Grupo {offGroup}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedDate(addDays(selectedDate, 1))}
            aria-label="Próximo dia"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {month && (
            <button
              type="button"
              disabled={!online}
              onClick={() =>
                void publishMonth(
                  monthKey,
                  month.status === 'PUBLICADO' ? 'RASCUNHO' : 'PUBLICADO',
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold ${
                month.status === 'PUBLICADO'
                  ? 'border-emerald-400 bg-emerald-100 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100'
                  : 'border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100'
              }`}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {month.status === 'PUBLICADO' ? t(locale, 'published') : t(locale, 'draft')}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={!online || !month || activeShift === 'NIGHT'}
            onClick={() => {
              setSelectedAbsentId('');
              setAbsenceOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-rose-500 disabled:opacity-50"
          >
            <UserMinus className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'reportAbsence')}</span>
          </button>
          <button
            type="button"
            disabled={!online || !month}
            onClick={() => {
              setSwapAId('');
              setSwapBId('');
              setSwapOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'swapArea')}</span>
          </button>
        </div>
      </div>

      {/* Month publication metadata */}
      {month && (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Status <strong>{month.status}</strong> • Atualizado por <strong>{month.updatedBy}</strong>{' '}
          em {new Date(month.updatedAt).toLocaleString(locale === 'jp' ? 'ja-JP' : 'pt-BR')}
          {month.publishedBy && month.status === 'PUBLICADO' && month.publishedAt
            ? ` • Publicado por ${month.publishedBy} em ${new Date(month.publishedAt).toLocaleString(locale === 'jp' ? 'ja-JP' : 'pt-BR')}`
            : ''}
        </p>
      )}

      {/* Fixed A+C alert */}
      {evaluation?.isGroupACDay && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950 dark:border-amber-600 dark:bg-amber-950/70 dark:text-amber-100"
        >
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t(locale, 'acDayWarning')}</span>
        </div>
      )}

      {/* Traffic light banner */}
      {evaluation && (
        <div className={`rounded-2xl border-2 px-4 py-3.5 ${trafficColorClasses}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-6 w-6 shrink-0" aria-hidden="true" />
              <p className="text-base font-extrabold">{evaluation.statusLabel}</p>
            </div>
            <div className="text-xs font-bold">
              Limite Verde: {evaluation.greenLimit} • Limite Amarelo: {evaluation.yellowLimit}
            </div>
          </div>
          {evaluation.plan.length > 0 && (
            <ul className="mt-2.5 space-y-1 text-sm">
              {evaluation.plan.map((item, idx) => (
                <li key={`${item.absentOperatorId}-${idx}`} className="font-medium">
                  • <strong>{item.absentOperatorName}</strong> ({item.originalArea}) →{' '}
                  {item.actionLabel}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'onLine')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold">
            {evaluation?.lineCovered ?? 0}
            <span className="text-sm font-semibold text-slate-500">
              {' '}
              / {evaluation?.lineTarget ?? 23}
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'reserves')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold">
            {reservesToday.length}
            <span className="ml-1 text-xs font-semibold text-slate-500">
              Coringa • HSR8: {hsr8Assigned}
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
            <UserMinus className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'absences')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-rose-700 dark:text-rose-300">
            {opsAbsentToday.length}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'alerts')}</span>
          </div>
          <p className="mt-1 text-2xl font-extrabold text-amber-700 dark:text-amber-300">
            {ruleWarningsForDay.length}
          </p>
        </div>
      </div>

      {/* Station cards */}
      <section aria-labelledby="postos-heading">
        <h2 id="postos-heading" className="mb-2.5 text-base font-extrabold">
          Quem está em cada posto ({lineAreas.reduce((s, a) => s + a.slotsPerDay, 0)} vagas)
        </h2>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {lineAreas.map((area) => {
            const occupants = getOccupants(area.code);
            const regularOccupants = occupants.filter((o) => !(month?.cells[o.id]?.[dayNum] ?? '').endsWith('#'));
            const trainees = occupants.filter((o) => (month?.cells[o.id]?.[dayNum] ?? '').endsWith('#'));
            const shortage = regularOccupants.length < area.slotsPerDay;

            return (
              <div
                key={area.code}
                className={`rounded-2xl border p-3.5 shadow-sm ${
                  shortage
                    ? 'border-red-400 bg-red-50/70 dark:border-red-700 dark:bg-red-950/40'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <AreaBadge code={area.code} />
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-400">
                    {regularOccupants.length}/{area.slotsPerDay} vaga(s)
                  </span>
                </div>
                {regularOccupants.length === 0 ? (
                  <p className="text-sm font-bold text-red-700 dark:text-red-300">Sem operador</p>
                ) : (
                  <ul className="space-y-1">
                    {regularOccupants.map((op) => (
                      <li key={op.id} className="flex items-center justify-between text-sm font-semibold">
                        <span>{op.name}</span>
                        <span className="text-xs font-bold text-slate-500">Grp {op.group}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {trainees.length > 0 && (
                  <div className="mt-1.5 border-t border-dashed border-amber-300 pt-1.5 text-xs font-semibold text-amber-800 dark:border-amber-700 dark:text-amber-300">
                    Treino (#): {trainees.map((tr) => tr.name).join(', ')}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Reserves, KLs, A7, SHAIN */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-cyan-200 bg-white p-4 dark:border-cyan-900 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between">
            <AreaBadge code="CORINGA" compact />
            <span className="text-xs font-bold">{reservesToday.length} Coringa(s)</span>
          </div>
          {reservesToday.length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma reserva planejada hoje.</p>
          ) : (
            <ul className="space-y-1 text-sm font-semibold">
              {reservesToday.map((op) => (
                <li key={op.id}>
                  {op.name}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({op.canHsr8 ? 'HSR8' : 'Sem HSR8'})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-white p-4 dark:border-indigo-900 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between">
            <AreaBadge code="KL" compact />
            <span className="text-xs font-bold">{klsToday.length} presente(s)</span>
          </div>
          <ul className="space-y-1 text-sm font-semibold">
            {klsToday.map((op) => (
              <li key={op.id}>
                {op.name} <span className="text-xs font-normal text-slate-500">({op.group})</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-yellow-200 bg-white p-4 dark:border-yellow-900 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between">
            <AreaBadge code="A7" compact />
            <span className="text-xs font-bold">SHAIN & Apoio</span>
          </div>
          <ul className="space-y-1 text-sm font-semibold">
            {shainsToday.map((s) => (
              <li key={s.id}>
                {s.name} — {s.fixedArea}
              </li>
            ))}
            {a7Today.map((op) => (
              <li key={op.id} className="text-amber-800 dark:text-amber-300">
                {op.name} — {month?.cells[op.id]?.[dayNum]}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {activeShift === 'NIGHT' && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-950 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-100">
          Turno noturno ainda sem cadastro de operadores e escala. Os indicadores foram zerados para não exibir a equipe diurna.
        </div>
      )}

      {/* Golden rules warnings for the selected day */}
      {ruleWarningsForDay.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/50">
          <h2 className="mb-2 text-sm font-extrabold text-amber-950 dark:text-amber-100">
            Alertas de regras neste dia ({ruleWarningsForDay.length})
          </h2>
          <ul className="space-y-1 text-sm text-amber-950 dark:text-amber-100">
            {ruleWarningsForDay.map((v) => (
              <li key={v.id}>
                • <strong>{v.operatorName}</strong> [{v.areaCode}]: {v.message}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 3-tap Register Absence modal */}
      <ConfirmDialog
        open={absenceOpen}
        title="Registrar falta (até 3 toques)"
        onClose={() => setAbsenceOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="absent-op" className="mb-1.5 block text-sm font-bold">
              1. Quem faltou hoje ({formatDateBR(selectedDate)})?
            </label>
            <select
              id="absent-op"
              value={selectedAbsentId}
              onChange={(e) => setSelectedAbsentId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Selecione o operador...</option>
              {opsWorkingToday.map((op) => (
                <option key={op.id} value={op.id}>
                  [{op.group}] {op.name} — {month?.cells[op.id]?.[dayNum]}
                </option>
              ))}
            </select>
          </div>

          {selectedAbsentPlan && selectedAbsentPlan.length > 0 && (
            <div className="rounded-2xl border border-sky-300 bg-sky-50 p-3.5 text-sm dark:border-sky-700 dark:bg-sky-950/60">
              <p className="mb-1.5 font-extrabold">2. Cobertura sugerida:</p>
              <ul className="space-y-1">
                {selectedAbsentPlan.map((item, i) => (
                  <li key={i}>
                    • <strong>{item.absentOperatorName}</strong> ({item.originalArea}) →{' '}
                    {item.actionLabel}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAbsenceOpen(false)}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold dark:border-slate-700"
            >
              {t(locale, 'cancel')}
            </button>
            <button
              type="button"
              disabled={!selectedAbsentId}
              onClick={async () => {
                await registerAbsence(selectedDate, selectedAbsentId, true);
                setAbsenceOpen(false);
              }}
              className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-500 disabled:opacity-50"
            >
              Confirmar falta e aplicar cobertura
            </button>
          </div>
        </div>
      </ConfirmDialog>

      {/* Swap Area modal */}
      <ConfirmDialog
        open={swapOpen}
        title="Trocar posto entre dois operadores"
        onClose={() => setSwapOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="swap-a" className="mb-1 block text-sm font-bold">
              Operador A
            </label>
            <select
              id="swap-a"
              value={swapAId}
              onChange={(e) => setSwapAId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Selecione...</option>
              {opsWorkingToday.map((op) => (
                <option key={op.id} value={op.id}>
                  [{op.group}] {op.name} — {month?.cells[op.id]?.[dayNum]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="swap-b" className="mb-1 block text-sm font-bold">
              Operador B
            </label>
            <select
              id="swap-b"
              value={swapBId}
              onChange={(e) => setSwapBId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">Selecione...</option>
              {opsWorkingToday.map((op) => (
                <option key={op.id} value={op.id}>
                  [{op.group}] {op.name} — {month?.cells[op.id]?.[dayNum]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSwapOpen(false)}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold dark:border-slate-700"
            >
              {t(locale, 'cancel')}
            </button>
            <button
              type="button"
              disabled={!swapAId || !swapBId || swapAId === swapBId}
              onClick={async () => {
                await swapAreas(selectedDate, swapAId, swapBId);
                setSwapOpen(false);
              }}
              className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              Confirmar troca
            </button>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
