import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import type {
  AbsenceRecord,
  AuditCategory,
  HaidaiConfigState,
  HaidaiSnapshot,
  Locale,
  MonthSchedule,
  ShiftCode,
} from '../types';
import { getSupabaseClient, isSupabaseConfigured, TEAM_EMAIL } from '../lib/supabase';
import { clearOfflineCache, loadOfflineSnapshot, saveOfflineSnapshot } from '../lib/db';
import {
  fetchRemoteSnapshot,
  insertRemoteAudit,
  insertRemoteHandover,
  saveRemoteConfig,
  saveRemoteMonth,
  subscribeRealtimeChanges,
  VersionConflictError,
} from '../lib/remoteStore';
import { applyMirrorRulesForDay } from '../domain/rules';
import { evaluateDayCoverage } from '../domain/absences';
import { generateMonthSchedule } from '../domain/generator';
import { createSyntheticConfig } from '../domain/synthetic';
import { addMonths, baseAreaCode, getTodayDateKey, toMonthKey } from '../domain/cycle';
import { parseHaidaiWorkbook, type ParsedLocalRulesFile } from '../domain/excel';

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'error';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  onUndo?: () => void;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface UndoEntry {
  monthKey: string;
  previousCells: Record<string, Record<string, string>>;
  previousAbsences?: AbsenceRecord[];
  label: string;
}

interface HaidaiContextValue {
  configured: boolean;
  demoMode: boolean;
  enterDemoMode: () => void;
  authLoading: boolean;
  session: Session | null;
  actorName: string;
  setActorName: (name: string) => void;
  signInWithPassword: (password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;

  snapshot: HaidaiSnapshot | null;
  loadingData: boolean;
  online: boolean;
  syncStatus: SyncStatus;
  lastSavedAt?: string;

  locale: Locale;
  setLocale: (loc: Locale) => void;
  darkMode: boolean;
  toggleDarkMode: () => void;
  selectedDate: string;
  setSelectedDate: (dateKey: string) => void;
  selectedMonth: string;
  setSelectedMonth: (monthKey: string) => void;

  pinEnabled: boolean;
  pinLocked: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
  configurePin: (pin: string | null) => Promise<void>;

  canInstall: boolean;
  triggerInstall: () => Promise<void>;

  toast: ToastMessage | null;
  dismissToast: () => void;
  pushToast: (msg: Omit<ToastMessage, 'id'>) => void;

  canUndo: boolean;
  canRedo: boolean;
  undo: () => Promise<void>;
  redo: () => Promise<void>;

  refreshFromServer: () => Promise<void>;
  updateCell: (dateKey: string, operatorId: string, newArea: string) => Promise<void>;
  bulkUpdateDay: (dateKey: string, operatorIds: string[], newArea: string) => Promise<void>;
  swapAreas: (dateKey: string, opAId: string, opBId: string) => Promise<void>;
  registerAbsence: (dateKey: string, operatorId: string, applySuggestedCover: boolean) => Promise<void>;
  publishMonth: (monthKey: string, status: 'RASCUNHO' | 'PUBLICADO') => Promise<void>;
  generateNextMonth: (targetMonthKey: string, commit?: boolean) => Promise<MonthSchedule | null>;
  updateConfig: (updater: (prev: HaidaiConfigState) => HaidaiConfigState, summary: string) => Promise<void>;
  importWorkbookFile: (
    buffer: ArrayBuffer,
    localRules?: ParsedLocalRulesFile | null,
  ) => Promise<{ warnings: string[]; summaryText: string }>;
  importSnapshotJson: (data: HaidaiSnapshot) => Promise<void>;
  saveHandover: (dateKey: string, shiftFrom: ShiftCode, shiftTo: ShiftCode, notes: string, openIssues: string) => Promise<void>;
  setActiveShift: (shift: ShiftCode) => Promise<void>;
}

const HaidaiContext = createContext<HaidaiContextValue | null>(null);

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function defaultDateForSnapshot(snap: HaidaiSnapshot | null): string {
  const today = getTodayDateKey();
  if (!snap) return '2026-12-01';
  if (snap.months[toMonthKey(today)]) return today;
  const keys = Object.keys(snap.months).sort();
  if (keys.length === 0) return today;
  return `${keys[keys.length - 1]}-01`;
}

export function HaidaiProvider({ children }: { children: ReactNode }) {
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [session, setSession] = useState<Session | null>(null);
  const [actorName, setActorNameState] = useState<string>(() => {
    try {
      return localStorage.getItem('haidai_actor_name') ?? '';
    } catch {
      return '';
    }
  });
  const [snapshot, setSnapshot] = useState<HaidaiSnapshot | null>(null);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string | undefined>(undefined);

  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      return localStorage.getItem('haidai_locale') === 'jp' ? 'jp' : 'pt';
    } catch {
      return 'pt';
    }
  });
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('haidai_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [selectedDate, setSelectedDateState] = useState<string>(() => {
    // Allow QR link #/hoje?date=YYYY-MM-DD
    const hash = window.location.hash;
    const match = hash.match(/date=(\d{4}-\d{2}-\d{2})/);
    if (match) return match[1];
    return getTodayDateKey();
  });

  const [selectedMonth, setSelectedMonth] = useState<string>(() => toMonthKey(selectedDate));

  const [pinEnabled, setPinEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('haidai_pin_enabled') === '1';
    } catch {
      return false;
    }
  });
  const [pinLocked, setPinLocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem('haidai_pin_enabled') === '1';
    } catch {
      return false;
    }
  });

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const undoStackRef = useRef<UndoEntry[]>([]);
  const redoStackRef = useRef<UndoEntry[]>([]);
  const [undoVersion, setUndoVersion] = useState(0);

  const setSelectedDate = useCallback((dk: string) => {
    setSelectedDateState(dk);
    setSelectedMonth(toMonthKey(dk));
  }, []);

  const pushToast = useCallback((msg: Omit<ToastMessage, 'id'>) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToast({ ...msg, id });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, msg.onUndo ? 7000 : 4000);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  // Theme sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('haidai_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const setLocale = useCallback((loc: Locale) => {
    setLocaleState(loc);
    try {
      localStorage.setItem('haidai_locale', loc);
    } catch {
      // ignore
    }
  }, []);

  const toggleDarkMode = useCallback(() => setDarkMode((d) => !d), []);

  const setActorName = useCallback((name: string) => {
    const clean = name.trim();
    setActorNameState(clean);
    try {
      localStorage.setItem('haidai_actor_name', clean);
    } catch {
      // ignore
    }
  }, []);

  // Connectivity listeners
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      setSyncStatus('saved');
    };
    const handleOffline = () => {
      setOnline(false);
      setSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // PWA install prompt
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const triggerInstall = useCallback(async () => {
    if (!installPrompt) {
      pushToast({
        text: 'No iPhone/Safari: toque em Compartilhar → Adicionar à Tela de Início.',
        tone: 'info',
      });
      return;
    }
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }, [installPrompt, pushToast]);

  // Auth lifecycle
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (!nextSession) {
        setSnapshot(null);
      }
    });

    return () => {
      sub.subscription.unsubscribe();
    };
  }, []);

  const refreshFromServer = useCallback(async () => {
    if (!isSupabaseConfigured || !session) return;
    setLoadingData(true);
    try {
      if (!navigator.onLine) {
        const cached = await loadOfflineSnapshot();
        if (cached) {
          setSnapshot(cached.snapshot);
          setLastSavedAt(cached.savedAt);
          setSyncStatus('offline');
        }
        return;
      }
      const remote = await fetchRemoteSnapshot();
      setSnapshot(remote);
      if (remote) {
        await saveOfflineSnapshot(remote);
        setLastSavedAt(remote.lastSyncedAt ?? new Date().toISOString());
        setSyncStatus('saved');
        // Update selected date only if no QR query parameter is present
        if (!window.location.hash.includes('date=')) {
          const def = defaultDateForSnapshot(remote);
          setSelectedDateState((curr) => (remote.months[toMonthKey(curr)] ? curr : def));
          setSelectedMonth((curr) => (remote.months[curr] ? curr : toMonthKey(def)));
        }
      } else {
        setSyncStatus('saved');
      }
    } catch {
      const cached = await loadOfflineSnapshot();
      if (cached) {
        setSnapshot(cached.snapshot);
        setLastSavedAt(cached.savedAt);
        setSyncStatus('offline');
      } else {
        setSyncStatus('error');
      }
    } finally {
      setLoadingData(false);
    }
  }, [session]);

  // Initial load & Realtime sync after login
  useEffect(() => {
    if (!session) return;
    void refreshFromServer();
    if (!online) return;
    const unsubscribe = subscribeRealtimeChanges(() => {
      void refreshFromServer();
    });
    return unsubscribe;
  }, [session, online, refreshFromServer]);

  const signInWithPassword = useCallback(async (password: string): Promise<{ error?: string }> => {
    const supabase = getSupabaseClient();
    if (!supabase) return { error: 'Banco de dados ainda não configurado.' };
    const { error } = await supabase.auth.signInWithPassword({
      email: TEAM_EMAIL,
      password,
    });
    if (error) {
      return { error: 'Senha incorreta ou acesso recusado. Verifique e tente novamente.' };
    }
    return {};
  }, []);

  const enterDemoMode = useCallback(() => {
    if (isSupabaseConfigured) return;
    const config = createSyntheticConfig();
    const { schedule } = generateMonthSchedule('2026-12', config, {}, 'Demo Fictícia');
    setDemoMode(true);
    setActorNameState('Demo (fictício)');
    setSnapshot({
      config,
      stateMeta: {
        stateVersion: 1,
        updatedBy: 'Demo (dados fictícios)',
        updatedAt: new Date().toISOString(),
      },
      months: { '2026-12': schedule },
      handovers: [],
      auditLog: [],
      lastSyncedAt: new Date().toISOString(),
    });
    setSelectedDateState('2026-12-01');
    setSelectedMonth('2026-12');
    setLastSavedAt(new Date().toISOString());
    setSyncStatus('saved');
    pushToast({
      text: 'Modo demonstração ativo (dados 100% fictícios em memória — aguardando Supabase).',
      tone: 'info',
    });
  }, [pushToast]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut({ scope: 'local' });
    }
    await clearOfflineCache();
    setDemoMode(false);
    setSession(null);
    setSnapshot(null);
    setActorNameState('');
    setPinEnabled(false);
    setPinLocked(false);
    undoStackRef.current = [];
    redoStackRef.current = [];
    setUndoVersion((v) => v + 1);
  }, []);

  const configurePin = useCallback(async (pin: string | null) => {
    if (!pin) {
      localStorage.removeItem('haidai_pin_hash');
      localStorage.removeItem('haidai_pin_enabled');
      setPinEnabled(false);
      setPinLocked(false);
      return;
    }
    const hash = await sha256Hex(pin);
    localStorage.setItem('haidai_pin_hash', hash);
    localStorage.setItem('haidai_pin_enabled', '1');
    setPinEnabled(true);
    setPinLocked(false);
  }, []);

  const unlockWithPin = useCallback(async (pin: string): Promise<boolean> => {
    const stored = localStorage.getItem('haidai_pin_hash');
    if (!stored) return true;
    const hash = await sha256Hex(pin);
    if (hash === stored) {
      setPinLocked(false);
      return true;
    }
    return false;
  }, []);

  const ensureEditable = useCallback((): boolean => {
    if (demoMode && !isSupabaseConfigured) {
      return true;
    }
    if (!online) {
      pushToast({
        text: 'Sem internet: somente leitura. Reconecte para editar.',
        tone: 'warning',
      });
      return false;
    }
    if (!session) {
      pushToast({ text: 'Faça login para editar.', tone: 'error' });
      return false;
    }
    return true;
  }, [demoMode, online, session, pushToast]);

  const logAudit = useCallback(
    async (
      category: AuditCategory,
      action: string,
      summary: string,
      dateKey?: string,
      details: Record<string, unknown> = {},
    ) => {
      const created =
        demoMode && !isSupabaseConfigured
          ? {
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              category,
              action,
              summary,
              dateKey,
              details,
              actor: actorName || 'Demo',
              createdAt: new Date().toISOString(),
            }
          : await insertRemoteAudit({
              category,
              action,
              summary,
              dateKey,
              details,
              actor: actorName || 'Equipe',
            });
      if (created) {
        setSnapshot((prev) =>
          prev ? { ...prev, auditLog: [created, ...prev.auditLog].slice(0, 200) } : prev,
        );
      }
    },
    [actorName],
  );

  const handleConflict = useCallback(async () => {
    pushToast({
      text: 'Outra pessoa salvou antes. Recarregamos a versão mais recente sem sobrescrever.',
      tone: 'warning',
    });
    await refreshFromServer();
  }, [pushToast, refreshFromServer]);

  const persistMonthUpdate = useCallback(
    async (
      monthKey: string,
      nextCells: Record<string, Record<string, string>>,
      label: string,
      category: AuditCategory,
      dateKey?: string,
      nextConfig?: HaidaiConfigState,
      extraUndoAbsences?: AbsenceRecord[],
      skipPushUndo = false,
    ) => {
      if (!ensureEditable() || !snapshot) return;
      const currentMonth = snapshot.months[monthKey];
      if (!currentMonth) return;

      const actor = actorName || 'Equipe';
      const prevCellsCopy = structuredClone(currentMonth.cells);

      if (!skipPushUndo) {
        undoStackRef.current.push({
          monthKey,
          previousCells: prevCellsCopy,
          previousAbsences: extraUndoAbsences ? structuredClone(extraUndoAbsences) : undefined,
          label,
        });
        redoStackRef.current = [];
        setUndoVersion((v) => v + 1);
      }

      setSyncStatus('saving');
      try {
        const updatedMonth: MonthSchedule = {
          ...currentMonth,
          cells: nextCells,
          updatedBy: actor,
          updatedAt: new Date().toISOString(),
        };

        const mRes =
          demoMode && !isSupabaseConfigured
            ? { version: currentMonth.version + 1, updatedAt: new Date().toISOString() }
            : await saveRemoteMonth(updatedMonth, currentMonth.version, actor);
        updatedMonth.version = mRes.version;
        updatedMonth.updatedAt = mRes.updatedAt;

        let nextMeta = snapshot.stateMeta;
        let finalConfig = snapshot.config;
        if (nextConfig) {
          const cRes =
            demoMode && !isSupabaseConfigured
              ? { version: snapshot.stateMeta.stateVersion + 1, updatedAt: new Date().toISOString() }
              : await saveRemoteConfig(nextConfig, snapshot.stateMeta.stateVersion, actor);
          nextMeta = {
            stateVersion: cRes.version,
            updatedBy: actor,
            updatedAt: cRes.updatedAt,
          };
          finalConfig = nextConfig;
        }

        const nextSnap: HaidaiSnapshot = {
          ...snapshot,
          config: finalConfig,
          stateMeta: nextMeta,
          months: {
            ...snapshot.months,
            [monthKey]: updatedMonth,
          },
          lastSyncedAt: new Date().toISOString(),
        };

        setSnapshot(nextSnap);
        if (!demoMode) await saveOfflineSnapshot(nextSnap);
        setLastSavedAt(nextSnap.lastSyncedAt);
        setSyncStatus('saved');

        void logAudit(category, 'ATUALIZACAO', label, dateKey);

        pushToast({
          text: `${label} — Salvo`,
          tone: 'success',
          onUndo: skipPushUndo
            ? undefined
            : () => {
                void undoRef.current();
              },
        });
      } catch (err) {
        if (err instanceof VersionConflictError) {
          await handleConflict();
        } else {
          setSyncStatus('error');
          pushToast({ text: 'Não foi possível salvar agora. Tente novamente.', tone: 'error' });
        }
      }
    },
    [actorName, ensureEditable, handleConflict, logAudit, pushToast, snapshot],
  );

  const undo = useCallback(async () => {
    const entry = undoStackRef.current.pop();
    if (!entry || !snapshot) return;
    const currentMonth = snapshot.months[entry.monthKey];
    if (!currentMonth) return;

    redoStackRef.current.push({
      monthKey: entry.monthKey,
      previousCells: structuredClone(currentMonth.cells),
      previousAbsences: entry.previousAbsences
        ? structuredClone(snapshot.config.absences)
        : undefined,
      label: entry.label,
    });
    setUndoVersion((v) => v + 1);

    const nextCfg = entry.previousAbsences
      ? { ...snapshot.config, absences: entry.previousAbsences }
      : undefined;

    await persistMonthUpdate(
      entry.monthKey,
      entry.previousCells,
      `Desfeito: ${entry.label}`,
      'ESCALA',
      undefined,
      nextCfg,
      undefined,
      true,
    );
  }, [persistMonthUpdate, snapshot]);

  const redo = useCallback(async () => {
    const entry = redoStackRef.current.pop();
    if (!entry || !snapshot) return;
    const currentMonth = snapshot.months[entry.monthKey];
    if (!currentMonth) return;

    undoStackRef.current.push({
      monthKey: entry.monthKey,
      previousCells: structuredClone(currentMonth.cells),
      previousAbsences: entry.previousAbsences
        ? structuredClone(snapshot.config.absences)
        : undefined,
      label: entry.label,
    });
    setUndoVersion((v) => v + 1);

    const nextCfg = entry.previousAbsences
      ? { ...snapshot.config, absences: entry.previousAbsences }
      : undefined;

    await persistMonthUpdate(
      entry.monthKey,
      entry.previousCells,
      `Refeito: ${entry.label}`,
      'ESCALA',
      undefined,
      nextCfg,
      undefined,
      true,
    );
  }, [persistMonthUpdate, snapshot]);

  const undoRef = useRef(undo);
  undoRef.current = undo;

  const updateCell = useCallback(
    async (dateKey: string, operatorId: string, newArea: string) => {
      if (!snapshot) return;
      const monthKey = toMonthKey(dateKey);
      const dayNum = String(Number(dateKey.slice(8, 10)));
      const month = snapshot.months[monthKey];
      if (!month) return;

      const op = snapshot.config.operators.find((o) => o.id === operatorId);
      const prevVal = month.cells[operatorId]?.[dayNum] ?? '';
      let nextCells: Record<string, Record<string, string>> = {
        ...month.cells,
        [operatorId]: {
          ...(month.cells[operatorId] ?? {}),
          [dayNum]: newArea,
        },
      };
      nextCells = applyMirrorRulesForDay(nextCells, dayNum, snapshot.config);

      await persistMonthUpdate(
        monthKey,
        nextCells,
        `${op?.name ?? 'Operador'}: ${prevVal || '-'} → ${newArea} (${dateKey})`,
        'ESCALA',
        dateKey,
      );
    },
    [persistMonthUpdate, snapshot],
  );

  const bulkUpdateDay = useCallback(
    async (dateKey: string, operatorIds: string[], newArea: string) => {
      if (!snapshot || operatorIds.length === 0) return;
      const monthKey = toMonthKey(dateKey);
      const dayNum = String(Number(dateKey.slice(8, 10)));
      const month = snapshot.months[monthKey];
      if (!month) return;
      const uniqueIds = [...new Set(operatorIds)];
      const changedIds = uniqueIds.filter((id) => (month.cells[id]?.[dayNum] ?? '') !== newArea);
      if (changedIds.length === 0) return;
      let nextCells = { ...month.cells };
      for (const id of changedIds) {
        nextCells = { ...nextCells, [id]: { ...(nextCells[id] ?? {}), [dayNum]: newArea } };
      }
      nextCells = applyMirrorRulesForDay(nextCells, dayNum, snapshot.config);
      const names = changedIds.map((id) => snapshot.config.operators.find((op) => op.id === id)?.name ?? id).join(', ');
      await persistMonthUpdate(monthKey, nextCells, `Edição em massa: ${dateKey} → ${newArea} (${changedIds.length} operadores: ${names})`, 'ESCALA', dateKey);
    },
    [persistMonthUpdate, snapshot],
  );
  const swapAreas = useCallback(
    async (dateKey: string, opAId: string, opBId: string) => {
      if (!snapshot || opAId === opBId) return;
      const monthKey = toMonthKey(dateKey);
      const dayNum = String(Number(dateKey.slice(8, 10)));
      const month = snapshot.months[monthKey];
      if (!month) return;

      const opA = snapshot.config.operators.find((o) => o.id === opAId);
      const opB = snapshot.config.operators.find((o) => o.id === opBId);
      const valA = month.cells[opAId]?.[dayNum] ?? '休';
      const valB = month.cells[opBId]?.[dayNum] ?? '休';

      let nextCells: Record<string, Record<string, string>> = {
        ...month.cells,
        [opAId]: { ...(month.cells[opAId] ?? {}), [dayNum]: valB },
        [opBId]: { ...(month.cells[opBId] ?? {}), [dayNum]: valA },
      };
      nextCells = applyMirrorRulesForDay(nextCells, dayNum, snapshot.config);

      await persistMonthUpdate(
        monthKey,
        nextCells,
        `Troca: ${opA?.name ?? 'A'} (${valA}) ↔ ${opB?.name ?? 'B'} (${valB})`,
        'TROCA',
        dateKey,
      );
    },
    [persistMonthUpdate, snapshot],
  );

  const registerAbsence = useCallback(
    async (dateKey: string, operatorId: string, applySuggestedCover: boolean) => {
      if (!snapshot) return;
      const monthKey = toMonthKey(dateKey);
      const dayNum = String(Number(dateKey.slice(8, 10)));
      const month = snapshot.months[monthKey];
      if (!month) return;

      const op = snapshot.config.operators.find((o) => o.id === operatorId);
      if (!op) return;
      const originalArea = month.cells[operatorId]?.[dayNum] ?? '';
      const evaluation = evaluateDayCoverage(month, dateKey, snapshot.config, [operatorId]);

      let nextCells: Record<string, Record<string, string>> = {
        ...month.cells,
        [operatorId]: {
          ...(month.cells[operatorId] ?? {}),
          [dayNum]: 'FALTA',
        },
      };

      const newRecords: AbsenceRecord[] = [];
      const relatedPlanItems = evaluation.plan.filter(
        (p) => p.absentOperatorId === operatorId || p.triggeredByAbsentId === operatorId,
      );

      for (const item of relatedPlanItems) {
        if (applySuggestedCover && item.substituteOperatorId) {
          if (item.coveredByType === 'CORINGA' || item.coveredByType === 'KL') {
            nextCells = {
              ...nextCells,
              [item.substituteOperatorId]: {
                ...(nextCells[item.substituteOperatorId] ?? {}),
                [dayNum]: baseAreaCode(item.originalArea),
              },
            };
          } else if (item.coveredByType === 'BACKUP_MAISENA') {
            nextCells = {
              ...nextCells,
              [item.substituteOperatorId]: {
                ...(nextCells[item.substituteOperatorId] ?? {}),
                [dayNum]: 'MAISENA',
              },
            };
          }
        }
        newRecords.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          dateKey,
          operatorId: item.absentOperatorId,
          originalArea: item.originalArea,
          coveredByOperatorId: item.substituteOperatorId,
          coveredByType: item.coveredByType,
          reductionArea: item.reductionArea,
          notes: item.actionLabel,
          createdBy: actorName || 'Equipe',
          createdAt: new Date().toISOString(),
        });
      }

      nextCells = applyMirrorRulesForDay(nextCells, dayNum, snapshot.config);

      const nextConfig: HaidaiConfigState = {
        ...snapshot.config,
        absences: [...newRecords, ...snapshot.config.absences].slice(0, 500),
      };

      const summaryText = applySuggestedCover
        ? `Falta: ${op.name} (${originalArea}) — cobertura aplicada`
        : `Falta: ${op.name} (${originalArea})`;

      await persistMonthUpdate(
        monthKey,
        nextCells,
        summaryText,
        'FALTA',
        dateKey,
        nextConfig,
        snapshot.config.absences,
      );
    },
    [actorName, persistMonthUpdate, snapshot],
  );

  const publishMonth = useCallback(
    async (monthKey: string, status: 'RASCUNHO' | 'PUBLICADO') => {
      if (!ensureEditable() || !snapshot) return;
      const current = snapshot.months[monthKey];
      if (!current) return;
      const actor = actorName || 'Equipe';
      setSyncStatus('saving');
      try {
        const next: MonthSchedule = {
          ...current,
          status,
          publishedAt: status === 'PUBLICADO' ? new Date().toISOString() : current.publishedAt,
          publishedBy: status === 'PUBLICADO' ? actor : current.publishedBy,
          updatedBy: actor,
          updatedAt: new Date().toISOString(),
        };
        const res =
          demoMode && !isSupabaseConfigured
            ? { version: current.version + 1, updatedAt: new Date().toISOString() }
            : await saveRemoteMonth(next, current.version, actor);
        next.version = res.version;
        next.updatedAt = res.updatedAt;
        const nextSnap: HaidaiSnapshot = {
          ...snapshot,
          months: { ...snapshot.months, [monthKey]: next },
          lastSyncedAt: new Date().toISOString(),
        };
        setSnapshot(nextSnap);
        await saveOfflineSnapshot(nextSnap);
        setSyncStatus('saved');
        setLastSavedAt(nextSnap.lastSyncedAt);
        void logAudit('PUBLICACAO', status, `Escala ${monthKey} marcada como ${status}`);
        pushToast({ text: `Escala ${monthKey}: ${status}`, tone: 'success' });
      } catch (err) {
        if (err instanceof VersionConflictError) await handleConflict();
        else setSyncStatus('error');
      }
    },
    [actorName, ensureEditable, handleConflict, logAudit, pushToast, snapshot],
  );

  const generateNextMonth = useCallback(
    async (targetMonthKey: string, commit = false): Promise<MonthSchedule | null> => {
      if (!snapshot) return null;
      const prevKey = addMonths(targetMonthKey, -1);
      const { schedule } = generateMonthSchedule(
        targetMonthKey,
        snapshot.config,
        { [prevKey]: snapshot.months[prevKey] },
        actorName || 'Equipe',
      );
      if (!commit) return schedule;
      if (!ensureEditable()) return null;

      setSyncStatus('saving');
      try {
        const res =
          demoMode && !isSupabaseConfigured
            ? { version: 1, updatedAt: new Date().toISOString() }
            : await saveRemoteMonth(schedule, 0, actorName || 'Equipe', true);
        schedule.version = res.version;
        schedule.updatedAt = res.updatedAt;
        const nextSnap: HaidaiSnapshot = {
          ...snapshot,
          months: { ...snapshot.months, [targetMonthKey]: schedule },
          lastSyncedAt: new Date().toISOString(),
        };
        setSnapshot(nextSnap);
        await saveOfflineSnapshot(nextSnap);
        setSelectedMonth(targetMonthKey);
        setSelectedDateState(`${targetMonthKey}-01`);
        setSyncStatus('saved');
        void logAudit('ESCALA', 'GERAR_MES', `Gerada escala ${targetMonthKey}`);
        pushToast({ text: `Escala ${targetMonthKey} gerada e salva!`, tone: 'success' });
        return schedule;
      } catch (err) {
        if (err instanceof VersionConflictError) await handleConflict();
        else setSyncStatus('error');
        return null;
      }
    },
    [actorName, ensureEditable, handleConflict, logAudit, pushToast, snapshot],
  );

  const updateConfig = useCallback(
    async (updater: (prev: HaidaiConfigState) => HaidaiConfigState, summary: string) => {
      if (!ensureEditable() || !snapshot) return;
      const actor = actorName || 'Equipe';
      const nextCfg = updater(snapshot.config);
      setSyncStatus('saving');
      try {
        const res =
          demoMode && !isSupabaseConfigured
            ? { version: snapshot.stateMeta.stateVersion + 1, updatedAt: new Date().toISOString() }
            : await saveRemoteConfig(nextCfg, snapshot.stateMeta.stateVersion, actor);
        const nextSnap: HaidaiSnapshot = {
          ...snapshot,
          config: nextCfg,
          stateMeta: {
            stateVersion: res.version,
            updatedBy: actor,
            updatedAt: res.updatedAt,
          },
          lastSyncedAt: new Date().toISOString(),
        };
        setSnapshot(nextSnap);
        if (!demoMode) await saveOfflineSnapshot(nextSnap);
        setLastSavedAt(nextSnap.lastSyncedAt);
        setSyncStatus('saved');
        void logAudit('CADASTRO', 'CONFIG_UPDATE', summary);
        pushToast({ text: `${summary} — Salvo`, tone: 'success' });
      } catch (err) {
        if (err instanceof VersionConflictError) await handleConflict();
        else setSyncStatus('error');
      }
    },
    [actorName, ensureEditable, handleConflict, logAudit, pushToast, snapshot],
  );

  const importWorkbookFile = useCallback(
    async (buffer: ArrayBuffer, localRules?: ParsedLocalRulesFile | null) => {
      if (demoMode && !isSupabaseConfigured) {
        throw new Error(
          'Por segurança, a importação da planilha real fica bloqueada até o Supabase estar configurado.',
        );
      }
      if (!ensureEditable()) {
        throw new Error('Sem conexão para importar.');
      }
      const actor = actorName || 'Equipe';
      const parsed = parseHaidaiWorkbook(buffer, localRules, actor);
      setSyncStatus('saving');
      try {
        const expectedStateVer = snapshot?.stateMeta.stateVersion ?? 0;
        const cRes = await saveRemoteConfig(parsed.config, expectedStateVer, actor, true);
        const mRes = await saveRemoteMonth(parsed.month, 0, actor, true);
        parsed.month.version = mRes.version;
        parsed.month.updatedAt = mRes.updatedAt;

        const nextSnap: HaidaiSnapshot = {
          config: parsed.config,
          stateMeta: {
            stateVersion: cRes.version,
            updatedBy: actor,
            updatedAt: cRes.updatedAt,
          },
          months: {
            ...(snapshot?.months ?? {}),
            [parsed.month.monthKey]: parsed.month,
          },
          handovers: snapshot?.handovers ?? [],
          auditLog: snapshot?.auditLog ?? [],
          lastSyncedAt: new Date().toISOString(),
        };
        setSnapshot(nextSnap);
        await saveOfflineSnapshot(nextSnap);
        setSelectedMonth(parsed.month.monthKey);
        setSelectedDateState(`${parsed.month.monthKey}-01`);
        setLastSavedAt(nextSnap.lastSyncedAt);
        setSyncStatus('saved');

        const summaryText = `${parsed.summary.rotatingCount} operadores (${parsed.summary.groupCounts.A}/${parsed.summary.groupCounts.B}/${parsed.summary.groupCounts.C}), ${parsed.summary.klCount} KLs, ${parsed.summary.shainCount} SHAIN, ${parsed.summary.lineTarget} vagas/dia (${parsed.summary.monthKey}).`;
        void logAudit('IMPORTACAO', 'IMPORT_XLSX', `Importação .xlsx: ${summaryText}`);
        pushToast({ text: 'Planilha importada com sucesso!', tone: 'success' });
        return { warnings: parsed.warnings, summaryText };
      } catch (err) {
        setSyncStatus('error');
        throw err;
      }
    },
    [actorName, ensureEditable, logAudit, pushToast, snapshot],
  );

  const importSnapshotJson = useCallback(
    async (data: HaidaiSnapshot) => {
      if (!ensureEditable()) return;
      const actor = actorName || 'Equipe';
      setSyncStatus('saving');
      try {
        const cRes = await saveRemoteConfig(
          data.config,
          snapshot?.stateMeta.stateVersion ?? 0,
          actor,
          true,
        );
        const updatedMonths: Record<string, MonthSchedule> = {};
        for (const [mKey, m] of Object.entries(data.months)) {
          const mRes = await saveRemoteMonth(m, 0, actor, true);
          updatedMonths[mKey] = { ...m, version: mRes.version, updatedAt: mRes.updatedAt };
        }
        const nextSnap: HaidaiSnapshot = {
          config: data.config,
          stateMeta: {
            stateVersion: cRes.version,
            updatedBy: actor,
            updatedAt: cRes.updatedAt,
          },
          months: updatedMonths,
          handovers: data.handovers ?? [],
          auditLog: data.auditLog ?? [],
          lastSyncedAt: new Date().toISOString(),
        };
        setSnapshot(nextSnap);
        await saveOfflineSnapshot(nextSnap);
        setSyncStatus('saved');
        void logAudit('IMPORTACAO', 'IMPORT_JSON', 'Restauração de backup .json concluída');
        pushToast({ text: 'Backup restaurado com sucesso!', tone: 'success' });
      } catch {
        setSyncStatus('error');
        pushToast({ text: 'Erro ao restaurar backup.', tone: 'error' });
      }
    },
    [actorName, ensureEditable, logAudit, pushToast, snapshot],
  );

  const saveHandover = useCallback(
    async (
      dateKey: string,
      shiftFrom: ShiftCode,
      shiftTo: ShiftCode,
      notes: string,
      openIssues: string,
    ) => {
      if (!ensureEditable() || !snapshot) return;
      setSyncStatus('saving');
      try {
        const created =
          demoMode && !isSupabaseConfigured
            ? {
                id: `${Date.now()}`,
                dateKey,
                shiftFrom,
                shiftTo,
                notes,
                openIssues,
                author: actorName || 'Demo',
                version: 1,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              }
            : await insertRemoteHandover({
                dateKey,
                shiftFrom,
                shiftTo,
                notes,
                openIssues,
                author: actorName || 'Equipe',
              });
        const nextSnap: HaidaiSnapshot = {
          ...snapshot,
          handovers: [created, ...snapshot.handovers],
          lastSyncedAt: new Date().toISOString(),
        };
        setSnapshot(nextSnap);
        await saveOfflineSnapshot(nextSnap);
        setSyncStatus('saved');
        void logAudit(
          'TURNO',
          'PASSAGEM_TURNO',
          `Passagem ${shiftFrom === 'DAY' ? '昼勤→夜勤' : '夜勤→昼勤'} (${dateKey})`,
          dateKey,
        );
        pushToast({ text: 'Passagem de turno registrada!', tone: 'success' });
      } catch {
        setSyncStatus('error');
        pushToast({ text: 'Erro ao salvar passagem de turno.', tone: 'error' });
      }
    },
    [actorName, ensureEditable, logAudit, pushToast, snapshot],
  );

  const setActiveShift = useCallback(
    async (shift: ShiftCode) => {
      await updateConfig(
        (prev) => ({ ...prev, activeShift: shift }),
        `Turno alterado para ${shift === 'DAY' ? '昼勤 (Diurno)' : '夜勤 (Noturno)'}`,
      );
    },
    [updateConfig],
  );

  const value = useMemo<HaidaiContextValue>(
    () => ({
      configured: isSupabaseConfigured,
      demoMode,
      enterDemoMode,
      authLoading,
      session,
      actorName,
      setActorName,
      signInWithPassword,
      signOut,
      snapshot,
      loadingData,
      online,
      syncStatus,
      lastSavedAt,
      locale,
      setLocale,
      darkMode,
      toggleDarkMode,
      selectedDate,
      setSelectedDate,
      selectedMonth,
      setSelectedMonth,
      pinEnabled,
      pinLocked,
      unlockWithPin,
      configurePin,
      canInstall: Boolean(installPrompt),
      triggerInstall,
      toast,
      dismissToast,
      pushToast,
      canUndo: undoVersion >= 0 && undoStackRef.current.length > 0,
      canRedo: undoVersion >= 0 && redoStackRef.current.length > 0,
      undo,
      redo,
      refreshFromServer,
      updateCell,
      bulkUpdateDay,
      swapAreas,
      registerAbsence,
      publishMonth,
      generateNextMonth,
      updateConfig,
      importWorkbookFile,
      importSnapshotJson,
      saveHandover,
      setActiveShift,
    }),
    [
      actorName,
      authLoading,
      configurePin,
      darkMode,
      demoMode,
      dismissToast,
      enterDemoMode,
      generateNextMonth,
      importSnapshotJson,
      importWorkbookFile,
      installPrompt,
      lastSavedAt,
      loadingData,
      locale,
      online,
      pinEnabled,
      pinLocked,
      publishMonth,
      pushToast,
      redo,
      refreshFromServer,
      registerAbsence,
      saveHandover,
      selectedDate,
      selectedMonth,
      session,
      setActiveShift,
      setActorName,
      setLocale,
      setSelectedDate,
      signInWithPassword,
      signOut,
      snapshot,
      swapAreas,
      syncStatus,
      toast,
      toggleDarkMode,
      triggerInstall,
      undo,
      undoVersion,
      unlockWithPin,
      updateCell,
      bulkUpdateDay,
      updateConfig,
    ],
  );

  return <HaidaiContext.Provider value={value}>{children}</HaidaiContext.Provider>;
}

export function useHaidai(): HaidaiContextValue {
  const ctx = useContext(HaidaiContext);
  if (!ctx) throw new Error('useHaidai must be used inside HaidaiProvider');
  return ctx;
}
