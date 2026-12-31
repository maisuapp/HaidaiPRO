import { useEffect, useState, type ChangeEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  Lock,
  Settings,
  Upload,
  UserPlus,
  Pencil,
  UserX,
  UserCheck,
} from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import {
  downloadHaidaiJson,
  downloadHaidaiXlsx,
  parseHaidaiWorkbook,
  type ParsedLocalRulesFile,
} from '../domain/excel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { getSupabaseClient } from '../lib/supabase';
import type { HaidaiSnapshot, Operator, GroupCode } from '../types';

type Tab = 'import' | 'operators' | 'areas' | 'reductions' | 'security';
type LeaderProfile = { user_id: string; email: string; full_name: string; requested_role: 'GL' | 'KL'; role: 'PENDING' | 'ADMIN' | 'GL' | 'KL'; status: 'PENDING' | 'APPROVED' | 'REJECTED' };

export function CadastrosPage() {
  const {
    snapshot,
    session,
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
  const [isAdmin, setIsAdmin] = useState(false);
  const [leaderProfiles, setLeaderProfiles] = useState<LeaderProfile[]>([]);
  const [profilesLoading, setProfilesLoading] = useState(false);
  const [operatorDraft, setOperatorDraft] = useState<Operator | null>(null);
  const [showOperatorForm, setShowOperatorForm] = useState(false);
  const [showInactiveOperators, setShowInactiveOperators] = useState(false);

  useEffect(() => {
    if (!session) { setIsAdmin(false); setLeaderProfiles([]); return; }
    let alive = true;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setProfilesLoading(true);
    void (async () => {
      const { data: own } = await supabase.from('haidai_profiles').select('role,status').eq('user_id', session.user.id).maybeSingle();
      const admin = own?.role === 'ADMIN' && own?.status === 'APPROVED';
      if (!alive) return;
      setIsAdmin(admin);
      if (admin) {
        const { data } = await supabase.from('haidai_profiles').select('user_id,email,full_name,requested_role,role,status').order('created_at', { ascending: false });
        if (alive) setLeaderProfiles((data ?? []) as LeaderProfile[]);
      }
      if (alive) setProfilesLoading(false);
    })();
    return () => { alive = false; };
  }, [session]);

  const updateLeaderAccess = async (profile: LeaderProfile, role: 'GL' | 'KL' | 'PENDING') => {
    const supabase = getSupabaseClient();
    if (!supabase || !isAdmin || profile.role === 'ADMIN') return;
    const approved = role !== 'PENDING';
    const { error } = await supabase.from('haidai_profiles').update({
      role,
      status: approved ? 'APPROVED' : 'REJECTED',
      updated_at: new Date().toISOString(),
    }).eq('user_id', profile.user_id);
    if (error) {
      pushToast({ text: 'Não foi possível atualizar o acesso do líder.', tone: 'error' });
      return;
    }
    setLeaderProfiles((rows) => rows.map((row) => row.user_id === profile.user_id ? { ...row, role, status: approved ? 'APPROVED' : 'REJECTED' } : row));
    pushToast({ text: `Acesso atualizado: ${profile.full_name}`, tone: 'success' });
  };

  const emptyOperator = (): Operator => ({
    id: `op-${crypto.randomUUID()}`,
    group: 'A',
    name: '',
    roleLabel: 'Operador',
    roleType: 'OPERATOR',
    canHsr8: false,
    canMaisena: false,
    only4m2p: false,
    onlyHsr8AndMaisena: false,
    canCoringa: true,
    isTrainee: false,
    active: true,
  });

  const saveOperator = async () => {
    if (!operatorDraft || !snapshot) return;
    const name = operatorDraft.name.trim();
    if (!name) {
      pushToast({ text: 'Informe o nome do operador.', tone: 'warning' });
      return;
    }
    const duplicate = snapshot.config.operators.some(
      (op) => op.id !== operatorDraft.id && op.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase(),
    );
    if (duplicate) {
      pushToast({ text: 'Já existe um cadastro com esse nome.', tone: 'error' });
      return;
    }
    const exists = snapshot.config.operators.some((op) => op.id === operatorDraft.id);
    await updateConfig(
      (prev) => ({
        ...prev,
        operators: exists
          ? prev.operators.map((op) => op.id === operatorDraft.id ? { ...operatorDraft, name } : op)
          : [...prev.operators, { ...operatorDraft, name }],
      }),
      exists ? `Cadastro atualizado: ${name}` : `Operador adicionado: ${name}`,
    );
    setOperatorDraft(null);
    setShowOperatorForm(false);
  };

  const setOperatorFlag = (field: 'canHsr8' | 'canMaisena' | 'only4m2p' | 'onlyHsr8AndMaisena' | 'canCoringa' | 'isTrainee', value: boolean) => {
    setOperatorDraft((prev) => prev ? { ...prev, [field]: value } : prev);
  };

  const toggleOperatorActive = async (operator: Operator) => {
    const nextActive = !operator.active;
    const confirmed = window.confirm(
      nextActive
        ? `Reativar ${operator.name}? O operador voltará a participar das próximas escalas.`
        : `Inativar ${operator.name}? O histórico será preservado e ele deixará de participar das próximas escalas.`,
    );
    if (!confirmed) return;
    await updateConfig(
      (prev) => ({
        ...prev,
        operators: prev.operators.map((op) => op.id === operator.id ? { ...op, active: nextActive } : op),
      }),
      nextActive ? `Operador reativado: ${operator.name}` : `Operador inativado: ${operator.name}`,
    );
  };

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
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold">Gestão de operadores</h2>
              <p className="text-xs text-slate-500">
                {snapshot.config.operators.filter((op) => op.active && op.roleType === 'OPERATOR').length} operadores ativos
                {' · '}
                {snapshot.config.operators.filter((op) => !op.active && op.roleType === 'OPERATOR').length} inativos
                {' · '}
                Base operacional atual: 36 operadores
              </p>
            </div>
            <button
              type="button"
              disabled={!online}
              onClick={() => { setOperatorDraft(emptyOperator()); setShowOperatorForm(true); }}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" /> Adicionar operador
            </button>
          </div>

          {showOperatorForm && operatorDraft && (
            <div className="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900 dark:bg-slate-800">
              <h3 className="font-bold">{snapshot.config.operators.some((op) => op.id === operatorDraft.id) ? 'Editar operador' : 'Novo operador'}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold">Nome
                  <input value={operatorDraft.name} onChange={(e) => setOperatorDraft({ ...operatorDraft, name: e.target.value })} maxLength={80} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" />
                </label>
                <label className="text-xs font-semibold">Grupo 4×2
                  <select value={operatorDraft.group as GroupCode} onChange={(e) => setOperatorDraft({ ...operatorDraft, group: e.target.value as GroupCode })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900">
                    <option value="A">Grupo A</option><option value="B">Grupo B</option><option value="C">Grupo C</option>
                  </select>
                </label>
                <label className="text-xs font-semibold">Função
                  <input value={operatorDraft.roleLabel} onChange={(e) => setOperatorDraft({ ...operatorDraft, roleLabel: e.target.value })} maxLength={60} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" />
                </label>
                <label className="text-xs font-semibold sm:col-span-2 lg:col-span-3">Observação operacional (sem dados médicos)
                  <input value={operatorDraft.operationalNote ?? ''} onChange={(e) => setOperatorDraft({ ...operatorDraft, operationalNote: e.target.value })} maxLength={160} placeholder="Ex.: treinamento em andamento" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900" />
                </label>
              </div>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
                {([
                  ['canHsr8', 'Habilitado HSR8'],
                  ['canMaisena', 'Habilitado Maisena'],
                  ['only4m2p', 'Somente áreas 4m/2p'],
                  ['onlyHsr8AndMaisena', 'Somente HSR8 / Maisena'],
                  ['canCoringa', 'Pode ser Coringa'],
                  ['isTrainee', 'Em treinamento'],
                ] as const).map(([field, label]) => (
                  <label key={field} className="flex items-center gap-2 font-semibold">
                    <input type="checkbox" checked={operatorDraft[field]} onChange={(e) => setOperatorFlag(field, e.target.checked)} className="h-4 w-4 accent-sky-600" />
                    {label}
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!online} onClick={() => void saveOperator()} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Salvar cadastro</button>
                <button type="button" onClick={() => { setShowOperatorForm(false); setOperatorDraft(null); }} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold dark:border-slate-700">Cancelar</button>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={showInactiveOperators} onChange={(e) => setShowInactiveOperators(e.target.checked)} className="h-4 w-4 accent-sky-600" />
            Mostrar operadores inativos
          </label>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="bg-slate-900 text-white">
                <tr>
                  <th className="px-3 py-2">Grupo</th><th className="px-3 py-2">Nome / função</th>
                  <th className="px-2 py-2 text-center">HSR8</th><th className="px-2 py-2 text-center">Maisena</th>
                  <th className="px-2 py-2 text-center">4m/2p</th><th className="px-2 py-2 text-center">Só HSR8</th>
                  <th className="px-2 py-2 text-center">Coringa</th><th className="px-2 py-2 text-center">Ações</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.config.operators
                  .filter((op) => op.roleType === 'OPERATOR' && (showInactiveOperators || op.active))
                  .sort((a, b) => String(a.group).localeCompare(String(b.group)) || a.name.localeCompare(b.name))
                  .map((op) => {
                    const toggleFlag = (field: 'canHsr8' | 'canMaisena' | 'only4m2p' | 'onlyHsr8AndMaisena' | 'canCoringa') =>
                      void updateConfig(
                        (prev) => ({ ...prev, operators: prev.operators.map((o) => o.id === op.id ? { ...o, [field]: !o[field] } : o) }),
                        `Atualizado ${op.name}`,
                      );
                    return (
                      <tr key={op.id} className={`border-b border-slate-200 dark:border-slate-800 ${op.active ? '' : 'opacity-60'}`}>
                        <td className="px-3 py-2 font-bold">{op.group}</td>
                        <td className="px-3 py-2"><div className="font-bold">{op.name}</div><div className="text-[11px] text-slate-500">{op.roleLabel}{op.operationalNote ? ` · ${op.operationalNote}` : ''}</div></td>
                        {(['canHsr8', 'canMaisena', 'only4m2p', 'onlyHsr8AndMaisena', 'canCoringa'] as const).map((field) => (
                          <td key={field} className="px-2 py-2 text-center"><input type="checkbox" disabled={!online || !op.active} checked={op[field]} onChange={() => toggleFlag(field)} className="h-5 w-5 accent-sky-600" /></td>
                        ))}
                        <td className="px-2 py-2">
                          <div className="flex justify-center gap-2">
                            <button type="button" disabled={!online} title="Editar" onClick={() => { setOperatorDraft({ ...op }); setShowOperatorForm(true); }} className="rounded-lg border border-slate-300 p-2 dark:border-slate-700"><Pencil className="h-4 w-4" /></button>
                            <button type="button" disabled={!online} title={op.active ? 'Inativar (preserva histórico)' : 'Reativar'} onClick={() => void toggleOperatorActive(op)} className="rounded-lg border border-slate-300 p-2 dark:border-slate-700">{op.active ? <UserX className="h-4 w-4 text-rose-600" /> : <UserCheck className="h-4 w-4 text-emerald-600" />}</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            A exclusão é lógica (inativação): preserva o histórico de escalas e auditoria. Operadores inativos não entram no rodízio nem no balanço. Ao adicionar um operador, revise e preencha as células das escalas mensais já abertas.
          </p>
        </section>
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
          <div className="border-t border-slate-200 pt-4 dark:border-slate-700">
            <h3 className="font-extrabold">Governança de acesso e auditoria</h3>
            {profilesLoading && <p className="mt-2 text-xs text-slate-500">Carregando perfis...</p>}
            {!isAdmin && <p className="mt-2 text-xs text-slate-500">A gestão de contas e o histórico completo são exclusivos do administrador.</p>}
            {isAdmin && (
              <div className="mt-3 space-y-4">
                <div>
                  <h4 className="text-sm font-bold">Contas de líderes ({leaderProfiles.length})</h4>
                  <div className="mt-2 space-y-2">
                    {leaderProfiles.map((profile) => (
                      <div key={profile.user_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-700">
                        <div className="min-w-[180px] flex-1">
                          <p className="font-bold">{profile.full_name} {profile.role === 'ADMIN' ? '· ADMIN' : ''}</p>
                          <p className="text-slate-500">{profile.email}</p>
                          <p className={profile.status === 'APPROVED' ? 'text-emerald-600' : 'text-amber-600'}>{profile.status}</p>
                        </div>
                        {profile.role !== 'ADMIN' && (
                          <div className="flex items-center gap-2">
                            <select value={profile.status === 'APPROVED' ? profile.role : 'PENDING'} onChange={(e) => void updateLeaderAccess(profile, e.target.value as 'GL' | 'KL' | 'PENDING')} className="rounded-lg border border-slate-300 bg-white px-2 py-2 dark:border-slate-700 dark:bg-slate-800">
                              <option value="GL">GL — aprovado</option>
                              <option value="KL">KL — aprovado</option>
                              <option value="PENDING">Bloquear acesso</option>
                            </select>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="text-sm font-bold">Histórico de alterações (últimos {Math.min(snapshot?.auditLog.length ?? 0, 200)})</h4>
                  <div className="mt-2 max-h-[420px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
                    {(snapshot?.auditLog ?? []).length === 0 ? <p className="p-3 text-xs text-slate-500">Nenhum registro disponível.</p> : (
                      <table className="w-full min-w-[620px] text-left text-xs">
                        <thead className="sticky top-0 bg-slate-900 text-white"><tr><th className="px-2 py-2">Data/hora</th><th className="px-2 py-2">Autor autenticado</th><th className="px-2 py-2">Categoria / ação</th><th className="px-2 py-2">Detalhes</th></tr></thead>
                        <tbody>{snapshot?.auditLog.map((entry) => (
                          <tr key={entry.id} className="border-t border-slate-200 align-top dark:border-slate-700">
                            <td className="whitespace-nowrap px-2 py-2">{new Date(entry.createdAt).toLocaleString('ja-JP')}</td>
                            <td className="px-2 py-2 font-bold">{entry.actor}</td>
                            <td className="px-2 py-2">{entry.category} / {entry.action}</td>
                            <td className="px-2 py-2">{entry.summary}<details className="mt-1"><summary className="cursor-pointer text-sky-600">Ver dados</summary><pre className="mt-1 whitespace-pre-wrap break-all text-[10px]">{JSON.stringify(entry.details, null, 2)}</pre></details></td>
                          </tr>
                        ))}</tbody>
                      </table>
                    )}
                  </div>
                  <p className="mt-2 text-[11px] text-slate-500">O banco grava o identificador autenticado do autor e substitui o nome enviado pelo navegador pelo nome aprovado no perfil. O histórico é somente leitura nesta tela.</p>
                </div>
              </div>
            )}
          </div>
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
