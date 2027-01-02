import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Printer } from 'lucide-react';
import QRCode from 'qrcode';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useHaidai } from '../store/useHaidaiStore';
import { calculateMonthBalance } from '../domain/balance';
import { evaluateDayCoverage } from '../domain/absences';
import {
  baseAreaCode,
  formatDateBR,
  formatMonthLabel,
  getMonthDays,
  getOffGroup,
  getWeekdayJP,
  getWeekdayPT,
  getWorkingGroups,
  isAbsenceCell,
  isRestCell,
  toMonthKey,
} from '../domain/cycle';

type PdfMode = 'monthly' | 'daily' | 'balance';

export function PdfPage() {
  const { snapshot, selectedDate, setSelectedDate, selectedMonth, setSelectedMonth, locale, pushToast } =
    useHaidai();
  const [mode, setMode] = useState<PdfMode>('daily');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [generating, setGenerating] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);

  const activeMonthKey = mode === 'daily' ? toMonthKey(selectedDate) : selectedMonth;
  const month = snapshot?.months[activeMonthKey];
  const dayNum = String(Number(selectedDate.slice(8, 10)));
  const days = useMemo(() => getMonthDays(activeMonthKey), [activeMonthKey]);

  const balance = useMemo(() => {
    if (!snapshot || !month) return null;
    return calculateMonthBalance(month, snapshot.config);
  }, [month, snapshot]);

  const dailyEval = useMemo(() => {
    if (!snapshot || snapshot.config.activeShift === 'NIGHT') return null;
    return evaluateDayCoverage(month, selectedDate, snapshot.config);
  }, [month, selectedDate, snapshot]);

  useEffect(() => {
    const baseUrl = window.location.href.split('#')[0];
    const target = `${baseUrl}#/hoje?date=${selectedDate}`;
    QRCode.toDataURL(target, { width: 160, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [selectedDate]);

  if (!snapshot || !month) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
        <p className="font-bold">Carregue um mês para gerar os relatórios em PDF.</p>
      </div>
    );
  }

  const isLandscape = mode === 'monthly';

  const handleDownloadPdf = async () => {
    if (!printRef.current) return;
    setGenerating(true);
    try {
      await document.fonts.ready;
      const canvas = await html2canvas(printRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
      });
      const pdf = new jsPDF({
        orientation: isLandscape ? 'landscape' : 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const availW = pageW - margin * 2;
      const availH = pageH - margin * 2;
      const imgData = canvas.toDataURL('image/png');
      // Fit the complete report inside one A4 sheet, rather than slicing rows across pages.
      const fitScale = Math.min(availW / canvas.width, availH / canvas.height);
      const imgW = canvas.width * fitScale;
      const imgH = canvas.height * fitScale;
      const x = margin + (availW - imgW) / 2;
      const y = margin + (availH - imgH) / 2;
      pdf.addImage(imgData, 'PNG', x, y, imgW, imgH);

      const filename =
        mode === 'daily'
          ? `haidai-dia-${selectedDate}.pdf`
          : mode === 'monthly'
            ? `haidai-mensal-${activeMonthKey}.pdf`
            : `haidai-balanco-${activeMonthKey}.pdf`;
      pdf.save(filename);
      pushToast({ text: `PDF salvo: ${filename}`, tone: 'success' });
    } catch {
      pushToast({ text: 'Erro ao gerar PDF. Use "Imprimir" como alternativa.', tone: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const handleNativePrint = () => {
    const printStyle = document.createElement('style');
    printStyle.id = 'haidai-print-page-setup';
    printStyle.textContent = `@page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: 6mm; }`;
    document.head.appendChild(printStyle);
    const cleanup = () => {
      printStyle.remove();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  };

  const lineAreas = snapshot.config.areas.filter((a) => a.isLineSlot);
  const shiftOperators = snapshot.config.activeShift === 'NIGHT' ? [] : snapshot.config.operators;
  const opsWorkingToday = shiftOperators.filter((op) => {
    if (op.roleType !== 'OPERATOR') return false;
    const raw = (month.cells[op.id]?.[dayNum] ?? '').trim();
    return !isRestCell(raw) && !isAbsenceCell(raw);
  });

  const reservesToday = opsWorkingToday.filter(
    (op) => baseAreaCode(month.cells[op.id]?.[dayNum] ?? '') === 'CORINGA',
  );
  const absentToday = shiftOperators.filter((op) =>
    isAbsenceCell(month.cells[op.id]?.[dayNum] ?? ''),
  );
  const klsToday = shiftOperators.filter((op) => {
    if (op.roleType !== 'KL') return false;
    const raw = (month.cells[op.id]?.[dayNum] ?? '').trim();
    return !isRestCell(raw) && !isAbsenceCell(raw);
  });

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold">
            <FileText className="h-5 w-5 text-sky-600" aria-hidden="true" />
            PDF & Impressão (A4 • Noto Sans JP offline)
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Fonte Noto Sans JP embutida para nunca corromper 休 / 配台 / 昼勤 / 夜勤.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{generating ? 'Gerando...' : 'Baixar PDF'}</span>
          </button>
          <button
            type="button"
            onClick={handleNativePrint}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* Mode & Date/Month selector */}
      <div className="no-print flex flex-wrap items-center gap-2">
        {(
          [
            ['daily', 'Folha do dia (A4 Retrato + QR)'],
            ['monthly', 'Escala mensal (A4 Paisagem)'],
            ['balance', 'Relatório de balanço (A4 Retrato)'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-bold ${
              mode === m
                ? 'border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                : 'border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}

        {mode === 'daily' ? (
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Data da folha do dia"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-900"
          />
        ) : (
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Mês do relatório"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold dark:border-slate-700 dark:bg-slate-900"
          />
        )}
      </div>

      {/* Printable Preview Sheet (always white background + dark ink for PDF clarity) */}
      <div className="overflow-x-auto pb-4">
        <div
          ref={printRef}
          className={`print-page mx-auto rounded-2xl border border-slate-300 bg-white p-6 text-slate-900 shadow-lg ${
            isLandscape ? 'w-[1060px]' : 'w-[760px]'
          }`}
          style={{ fontFamily: '"Noto Sans JP", sans-serif' }}
        >
          {/* DAILY SHEET */}
          {mode === 'daily' && (
            <div className="space-y-4">
              {snapshot.config.activeShift === 'NIGHT' && <p className="rounded border border-indigo-300 bg-indigo-50 p-2 text-sm font-bold">Turno noturno: nenhum operador cadastrado. Esta folha não reutiliza os operadores diurnos.</p>}
              <div className="flex items-start justify-between border-b-2 border-slate-900 pb-3">
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight">
                    配台表 / Folha do Dia — HaidaiPRO
                  </h2>
                  <p className="mt-1 text-sm font-bold">
                    Data: {formatDateBR(selectedDate)} ({getWeekdayPT(selectedDate)} /{' '}
                    {getWeekdayJP(selectedDate)}) • Turno:{' '}
                    {snapshot.config.activeShift === 'DAY' ? '昼勤 (Diurno)' : '夜勤 (Noturno)'}
                  </p>
                  <p className="text-xs text-slate-700">
                    Trabalham: {getWorkingGroups(selectedDate, snapshot.config.cycleBaseDate).join(' + ')} •
                    Folga (休): Grupo {getOffGroup(selectedDate, snapshot.config.cycleBaseDate)} •
                    Status: {month.status} • {dailyEval?.statusLabel ?? 'Turno noturno sem cadastro'}
                  </p>
                </div>
                {qrDataUrl && (
                  <div className="text-center">
                    <img src={qrDataUrl} alt="QR Code para abrir esta data no app" className="h-20 w-20" />
                    <p className="mt-0.5 text-[9px] text-slate-600">Abrir no app</p>
                  </div>
                )}
              </div>

              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="border border-slate-700 px-2 py-1.5 text-left">Posto</th>
                    <th className="border border-slate-700 px-2 py-1.5 text-center">Vagas</th>
                    <th className="border border-slate-700 px-2 py-1.5 text-left">Operadores alocados</th>
                    <th className="border border-slate-700 px-2 py-1.5 text-left">Observação / Treino (#)</th>
                  </tr>
                </thead>
                <tbody>
                  {lineAreas.map((area) => {
                    const occ = opsWorkingToday.filter(
                      (op) => baseAreaCode(month.cells[op.id]?.[dayNum] ?? '') === area.code,
                    );
                    const regs = occ.filter((o) => !(month.cells[o.id]?.[dayNum] ?? '').endsWith('#'));
                    const trs = occ.filter((o) => (month.cells[o.id]?.[dayNum] ?? '').endsWith('#'));
                    return (
                      <tr key={area.code}>
                        <td className="border border-slate-300 px-2 py-1.5 font-extrabold">
                          {area.code}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-center">
                          {regs.length}/{area.slotsPerDay}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 font-semibold">
                          {regs.length > 0 ? regs.map((r) => `${r.name} (${r.group})`).join(' • ') : 'SEM COBERTURA'}
                        </td>
                        <td className="border border-slate-300 px-2 py-1.5 text-slate-700">
                          {trs.length > 0 ? `Treino: ${trs.map((tr) => tr.name).join(', ')}` : ''}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-lg border border-slate-300 p-2">
                  <p className="font-extrabold">CORINGA (Reserva)</p>
                  <p className="mt-1">
                    {reservesToday.length > 0
                      ? reservesToday.map((r) => `${r.name} (${r.canHsr8 ? 'HSR8' : 'S/HSR8'})`).join(', ')
                      : 'Nenhum (0)'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-300 p-2">
                  <p className="font-extrabold">KLs presentes</p>
                  <p className="mt-1">{klsToday.map((k) => `${k.name} (${k.group})`).join(', ') || '-'}</p>
                </div>
                <div className="rounded-lg border border-slate-300 p-2">
                  <p className="font-extrabold">Faltas registradas</p>
                  <p className="mt-1">
                    {absentToday.length > 0 ? absentToday.map((a) => a.name).join(', ') : 'Nenhuma (0)'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-6 text-center text-xs">
                <div className="border-t border-slate-900 pt-1.5 font-bold">Líder (GL / 班長)</div>
                <div className="border-t border-slate-900 pt-1.5 font-bold">KL / Apoio</div>
                <div className="border-t border-slate-900 pt-1.5 font-bold">Conferência Turno Seguinte</div>
              </div>
            </div>
          )}

          {/* MONTHLY MATRIX */}
          {mode === 'monthly' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2">
                <h2 className="text-lg font-extrabold">
                  配台表 / Escala Mensal — {formatMonthLabel(activeMonthKey, locale)}
                </h2>
                <span className="text-xs font-bold">
                  Status: {month.status} • Atualizado por {month.updatedBy}
                </span>
              </div>
              <table className="w-full border-collapse text-[8.5px]">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="border border-slate-700 px-1 py-1">Grp</th>
                    <th className="border border-slate-700 px-1 py-1 text-left">Operador</th>
                    {days.map((dk) => (
                      <th key={dk} className="border border-slate-700 px-0.5 py-0.5 text-center">
                        <div>{getWeekdayJP(dk)}</div>
                        <div>{Number(dk.slice(8, 10))}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shiftOperators.map((op) => (
                    <tr key={op.id}>
                      <td className="border border-slate-300 px-1 py-0.5 text-center font-bold">
                        {op.group}
                      </td>
                      <td className="whitespace-nowrap border border-slate-300 px-1 py-0.5 font-bold">
                        {op.name}
                      </td>
                      {days.map((dk) => {
                        const val = month.cells[op.id]?.[String(Number(dk.slice(8, 10)))] ?? '';
                        const isOff = val === '休';
                        const isFalta = val.toUpperCase() === 'FALTA';
                        return (
                          <td
                            key={dk}
                            className={`border border-slate-300 px-0.5 py-0.5 text-center ${
                              isFalta
                                ? 'bg-red-600 font-bold text-white'
                                : isOff
                                  ? 'bg-slate-100 text-slate-500'
                                  : ''
                            }`}
                          >
                            {val.replace('MAISENA', 'MAI').replace('CORINGA', 'COR')}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* BALANCE REPORT */}
          {mode === 'balance' && balance && (
            <div className="space-y-3">
              <div className="border-b-2 border-slate-900 pb-2">
                <h2 className="text-xl font-extrabold">
                  Relatório de Balanço — {formatMonthLabel(activeMonthKey, locale)}
                </h2>
                <p className="text-xs">
                  Média geral: <strong>{balance.generalAvgLoad.toFixed(2)}</strong> • Maior:{' '}
                  {balance.maxAvgLoad.toFixed(2)} • Menor: {balance.minAvgLoad.toFixed(2)} •
                  FAVORECIDOS: {balance.favoredCount} • SOBRECARREGADOS: {balance.overloadedCount}
                </p>
              </div>
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="border border-slate-700 px-1.5 py-1">Grp</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-left">Operador</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-center">Dias</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-center">Carga</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-center">Média/d</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-center">Fav.</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-center">Pes.</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-center">Perfil</th>
                    <th className="border border-slate-700 px-1.5 py-1 text-center">Equilíbrio</th>
                  </tr>
                </thead>
                <tbody>
                  {balance.rows.map((r) => (
                    <tr key={r.operatorId}>
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-bold">
                        {r.group}
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1 font-semibold">{r.name}</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">{r.daysWorked}</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">{r.totalLoad.toFixed(1)}</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center font-bold">{r.avgLoadPerDay.toFixed(2)}</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">{r.favorableDays}</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">{r.heavyDays}</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">{r.comparisonGroup}</td>
                      <td
                        className={`border border-slate-300 px-1.5 py-1 text-center font-bold ${
                          r.balanceTag === 'FAVORECIDO'
                            ? 'bg-red-100 text-red-900'
                            : r.balanceTag === 'SOBRECARREGADO'
                              ? 'bg-blue-100 text-blue-900'
                              : ''
                        }`}
                      >
                        {r.balanceTag}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
