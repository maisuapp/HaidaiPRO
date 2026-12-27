import { useState, type ChangeEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Lock,
  Settings,
  Upload,
} from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import {
  downloadHaidaiJson,
  downloadHaidaiXlsx,
  parseHaidaiWorkbook,
  type ParsedLocalRulesFile,
} from '../domain/excel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { HaidaiSnapshot } from '../types';

type Tab = 'import' | 'operators' | 'areas' | 'reductions' | 'security';

export function CadastrosPage() {
  const {
    snapshot,
    selectedMonth,
    online,
    importWorkbookFile,
    importSnapshotJson,
    updateConfig,
    pinEnabled,
    configurePin,
    pushToast,
  } = useHaidai();

  const [tab, setTab] = useState<Tab>('import');
  const [rulesJson, setRulesJson] = useState<ParsedLocalRulesFile | null>(null);
  const [rulesFileName, setRulesFileName] = useState('');
  const [pendingXlsx, setPendingXlsx] = useState<{
    buffer: ArrayBuffer;
    fileName: string;
    summary: string;
    warnings: string[];
  } | null>(null);
  const [importing, setImporting] = useState(false);

  const [newPin, setNewPin] = useState('');

  const handleRulesChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRulesJson(JSON.parse(text) as ParsedLocalRulesFile);
      setRulesFileName(file.name);
      pushToast({ text: `Regras carregadas: ${file.name}`, tone: 'success' });
    } catch {
      pushToast({ text: 'Arquivo regras.local.json inválido.', tone: 'error' });
    }
    e.target.value = '';
  };

  const handleXlsxSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const preview = parseHaidaiWorkbook(buffer, rulesJson, 'Prévia');
      const s = preview.summary;
      const summary = `${s.monthKey} • ${s.rotatingCount} operadores (A=${s.groupCounts.A}, B=${s.groupCounts.B}, C=${s.groupCounts.C}), ${s.klCount} KLs, ${s.shainCount} SHAIN, ${s.lineTarget} vagas/dia, ${s.reductionCount} reduções.`;
      setPendingXlsx({
        buffer,
        fileName: file.name,
        summary,
        warnings: preview.warnings,
      });
    } catch (err) {
      pushToast({
        text: err instanceof Error ? err.message : 'Erro ao ler planilha .xlsx',
        tone: 'error',
      });
    }
    e.target.value = '';
  };

  const handleRestoreJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as HaidaiSnapshot;
      if (!data.config || !data.months) throw new Error('Formato inválido.');
      await importSnapshotJson(data);
    } catch {
      pushToast({ text: 'Backup .json inválido.', tone: 'error' });
    }
    e.target.value = '';
  };

  const moveReduction = async (idx: number, delta: number) => {
    if (!snapshot) return;
    const sorted = [...snapshot.config.reductions].sort((a, b) => a.order - b.order);
    const target = idx + delta;
    if (target < 0 || target >= sorted.length) return;
    const copy = [...sorted];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    const reindexed = copy.map((r, i) => ({ ...r, order: i + 1 }));
    await updateConfig((prev) => ({ ...prev, reductions: reindexed }), 'Ordem das reduções atualizada');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="flex items-center gap-2 text-xl font-extrabold">
          <Settings className="h-5 w-5 text-sky-600" aria-hidden="true" />
          Cadastros, Importação & Backup
        </h1>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {(
            [
              ['import', 'Importar / Exportar'],
              ['operators', 'Operadores'],
              ['areas', 'Áreas & Pesos'],
              ['reductions', 'Reduções'],
              ['security', 'PIN de tela'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-xl border px-3 py-2 text-xs font-bold ${
                tab === id
                  ? 'border-sky-600 bg-sky-600 text-white'
                  : 'border-slate-300 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* IMPORT / EXPORT TAB */}
      {tab === 'import' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-extrabold">Primeira carga / Importar .xlsx</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Observações médicas são automaticamente substituídas por <strong>&ldquo;Restrição operacional&rdquo;</strong>.
              Os dados são enviados ao Supabase com prévia e confirmação.
            </p>

            <div>
              <label className="mb-1 block text-xs font-bold">
                1. (Opcional) Arquivo local de regras (<code>regras.local.json</code>)
              </label>
              <input
                type="file"
                accept=".json"
                onChange={handleRulesChange}
                className="block w-full text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-slate-200 file:px-3 file:py-2 file:text-xs file:font-bold dark:file:bg-slate-700"
              />
              {rulesFileName && (
                <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  Carregado: {rulesFileName}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                2. Selecionar planilha <code>.xlsx</code> (abas Escala, Operadores, Areas, Faltas)
              </label>
              <input
                type="file"
                accept=".xlsx,.xls"
                disabled={!online}
                onChange={handleXlsxSelect}
                className="block w-full text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-sky-600 file:px-3 file:py-2 file:text-xs file:font-bold file:text-white disabled:opacity-50"
              />
            </div>
          </section>

          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-extrabold">Exportar & Backup</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!snapshot}
                onClick={() => snapshot && downloadHaidaiXlsx(snapshot, selectedMonth)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Exportar .xlsx ({selectedMonth})</span>
              </button>
              <button
                type="button"
                disabled={!snapshot}
                onClick={() => snapshot && downloadHaidaiJson(snapshot)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-900 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Baixar backup .json</span>
              </button>
            </div>
            <div className="pt-2">
              <label className="mb-1 block text-xs font-bold">Restaurar backup .json</label>
              <input
                type="file"
                accept=".json"
                disabled={!online}
                onChange={handleRestoreJson}
                className="block w-full text-sm file:mr-3 file:rounded-xl file:border-0 file:bg-slate-200 file:px-3 file:py-2 file:text-xs file:font-bold dark:file:bg-slate-700"
              />
            </div>
          </section>
        </div>
      )}

      {/* OPERATORS TAB */}
      {tab === 'operators' && snapshot && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-white">
              <tr>
                <th className="px-3 py-2">Grp</th>
                <th className="px-3 py-2">Nome</th>
                <th className="px-2 py-2 text-center">HSR8</th>
                <th className="px-2 py-2 text-center">Maisena</th>
                <th className="px-2 py-2 text-center">4m/2p</th>
                <th className="px-2 py-2 text-center">Só HSR8</th>
                <th className="px-2 py-2 text-center">Coringa</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.config.operators.map((op) => {
                const toggleFlag = (
                  field: 'canHsr8' | 'canMaisena' | 'only4m2p' | 'onlyHsr8AndMaisena' | 'canCoringa',
                ) =>
                  void updateConfig(
                    (prev) => ({
                      ...prev,
                      operators: prev.operators.map((o) =>
                        o.id === op.id ? { ...o, [field]: !o[field] } : o,
                      ),
                    }),
                    `Atualizado ${op.name}`,
                  );
                return (
                  <tr key={op.id} className="border-b border-slate-200 dark:border-slate-800">
                    <td className="px-3 py-2 font-bold">{op.group}</td>
                    <td className="px-3 py-2">
                      <div className="font-bold">{op.name}</div>
                      <div className="text-[11px] text-slate-500">{op.roleLabel}</div>
                    </td>
                    {(['canHsr8', 'canMaisena', 'only4m2p', 'onlyHsr8AndMaisena', 'canCoringa'] as const).map(
                      (field) => (
                        <td key={field} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={!online}
                            checked={op[field]}
                            onChange={() => toggleFlag(field)}
                            className="h-5 w-5 accent-sky-600"
                          />
                        </td>
                      ),
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* AREAS TAB */}
      {tab === 'areas' && snapshot && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2 font-bold">
              Tolerância carga/dia:
              <input
                type="number"
                step="0.1"
                disabled={!online}
                value={snapshot.config.thresholds.loadTolerance}
                onChange={(e) =>
                  void updateConfig(
                    (prev) => ({
                      ...prev,
                      thresholds: { ...prev.thresholds, loadTolerance: Number(e.target.value) || 0.4 },
                    }),
                    'Tolerância de carga atualizada',
                  )
                }
                className="w-20 rounded-lg border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
            <label className="flex items-center gap-2 font-bold">
              Tolerância favorecimento (dias):
              <input
                type="number"
                step="0.5"
                disabled={!online}
                value={snapshot.config.thresholds.favorToleranceDays}
                onChange={(e) =>
                  void updateConfig(
                    (prev) => ({
                      ...prev,
                      thresholds: {
                        ...prev.thresholds,
                        favorToleranceDays: Number(e.target.value) || 1,
                      },
                    }),
                    'Tolerância de favorecimento atualizada',
                  )
                }
                className="w-20 rounded-lg border border-slate-300 px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
              />
            </label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 text-white">
                <tr>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Descrição</th>
                  <th className="px-2 py-2 text-center">Peso</th>
                  <th className="px-2 py-2 text-center">Vagas</th>
                  <th className="px-2 py-2 text-center">HSR8</th>
                  <th className="px-2 py-2 text-center">Favorável</th>
                  <th className="px-2 py-2 text-center">Pesado</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.config.areas.map((a) => (
                  <tr key={a.code} className="border-b border-slate-200 dark:border-slate-800">
                    <td className="px-3 py-2 font-extrabold">{a.code}</td>
                    <td className="px-3 py-2">{a.description}</td>
                    <td className="px-2 py-2 text-center">
                      <input
                        type="number"
                        step="0.5"
                        disabled={!online}
                        defaultValue={a.weight}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (!Number.isFinite(v) || v === a.weight) return;
                          void updateConfig(
                            (prev) => ({
                              ...prev,
                              areas: prev.areas.map((x) =>
                                x.code === a.code ? { ...x, weight: v } : x,
                              ),
                            }),
                            `Peso de ${a.code}: ${v}`,
                          );
                        }}
                        className="w-16 rounded-lg border border-slate-300 px-1.5 py-1 text-center dark:border-slate-700 dark:bg-slate-800"
                      />
                    </td>
                    <td className="px-2 py-2 text-center">{a.slotsPerDay}</td>
                    <td className="px-2 py-2 text-center">{a.isHsr8 ? 'S' : 'N'}</td>
                    <td className="px-2 py-2 text-center">{a.isFavorable ? 'S' : 'N'}</td>
                    <td className="px-2 py-2 text-center">{a.isHeavy ? 'S' : 'N'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* REDUCTIONS TAB */}
      {tab === 'reductions' && snapshot && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Ajuste a ordem em que as áreas cedem 1 operador quando acabam Coringa e KL.
          </p>
          {[...snapshot.config.reductions]
            .sort((a, b) => a.order - b.order)
            .map((r, idx, arr) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                <label className="flex flex-1 items-center gap-2.5">
                  <input
                    type="checkbox"
                    disabled={!online}
                    checked={r.available}
                    onChange={() =>
                      void updateConfig(
                        (prev) => ({
                          ...prev,
                          reductions: prev.reductions.map((x) =>
                            x.id === r.id ? { ...x, available: !x.available } : x,
                          ),
                        }),
                        `Redução ${r.areaCode} ${r.available ? 'desativada' : 'ativada'}`,
                      )
                    }
                    className="h-5 w-5 accent-sky-600"
                  />
                  <span>
                    <strong>
                      {r.order}. {r.areaCode}
                    </strong>{' '}
                    — {r.description}
                  </span>
                </label>
                <div className="flex gap-1">
                  <button
                    type="button"
                    disabled={!online || idx === 0}
                    onClick={() => void moveReduction(idx, -1)}
                    aria-label="Subir"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900"
                  >
                    <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={!online || idx === arr.length - 1}
                    onClick={() => void moveReduction(idx, 1)}
                    aria-label="Descer"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white disabled:opacity-40 dark:border-slate-600 dark:bg-slate-900"
                  >
                    <ArrowDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* SECURITY / OPTIONAL PIN TAB */}
      {tab === 'security' && (
        <div className="max-w-lg space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="flex items-center gap-2 text-base font-extrabold">
            <Lock className="h-5 w-5 text-sky-600" aria-hidden="true" />
            Trava de tela por PIN (opcional)
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            O PIN serve apenas para travar a tela deste aparelho rapidamente. A proteção real dos dados é a conta autenticada no Supabase com RLS.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="Novo PIN (4–8 dígitos)"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              disabled={newPin.length < 4}
              onClick={async () => {
                await configurePin(newPin);
                setNewPin('');
                pushToast({ text: 'PIN ativado neste aparelho.', tone: 'success' });
              }}
              className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              Ativar PIN
            </button>
          </div>
          {pinEnabled && (
            <button
              type="button"
              onClick={async () => {
                await configurePin(null);
                pushToast({ text: 'PIN removido.', tone: 'info' });
              }}
              className="rounded-xl border border-rose-300 px-4 py-2 text-xs font-bold text-rose-700 dark:border-rose-800 dark:text-rose-300"
            >
              Desativar PIN
            </button>
          )}
        </div>
      )}

      {/* Import Preview Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(pendingXlsx)}
        title="Confirmar importação .xlsx"
        onClose={() => setPendingXlsx(null)}
      >
        {pendingXlsx && (
          <div className="space-y-4 text-sm">
            <p className="font-semibold">Arquivo: {pendingXlsx.fileName}</p>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800">
              <p>{pendingXlsx.summary}</p>
            </div>
            {pendingXlsx.warnings.length > 0 && (
              <ul className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100">
                {pendingXlsx.warnings.map((w, i) => (
                  <li key={i}>• {w}</li>
                ))}
              </ul>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Isso enviará os dados ao banco compartilhado (Supabase). Todos os aparelhos verão a atualização em tempo real.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingXlsx(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 font-bold dark:border-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={async () => {
                  setImporting(true);
                  try {
                    await importWorkbookFile(pendingXlsx.buffer, rulesJson);
                    setPendingXlsx(null);
                  } catch (err) {
                    pushToast({
                      text: err instanceof Error ? err.message : 'Erro ao importar.',
                      tone: 'error',
                    });
                  } finally {
                    setImporting(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 font-bold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>{importing ? 'Enviando...' : 'Confirmar e enviar'}</span>
              </button>
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
