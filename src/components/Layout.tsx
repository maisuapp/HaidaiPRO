import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  Grid3X3,
  Home,
  Loader2,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  Undo2,
  WifiOff,
  X,
} from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { t } from '../i18n';
import { formatDateBR } from '../domain/cycle';

export function Layout({ children }: { children: ReactNode }) {
  const {
    locale,
    setLocale,
    darkMode,
    toggleDarkMode,
    syncStatus,
    online,
    lastSavedAt,
    snapshot,
    actorName,
    signOut,
    canInstall,
    triggerInstall,
    toast,
    dismissToast,
    setActiveShift,
  } = useHaidai();

  const [moreOpen, setMoreOpen] = useState(false);

  const activeShift = snapshot?.config.activeShift ?? 'DAY';
  const lastUpdatedBy = snapshot?.stateMeta.updatedBy || '';
  const lastUpdatedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleString(locale === 'jp' ? 'ja-JP' : 'pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const navDesktop = [
    { to: '/hoje', label: t(locale, 'navHoje'), icon: Home },
    { to: '/escala', label: t(locale, 'navEscala'), icon: CalendarDays },
    { to: '/faltas', label: t(locale, 'navFaltas'), icon: AlertTriangle },
    { to: '/cobertura', label: t(locale, 'navCobertura'), icon: Grid3X3 },
    { to: '/balanco', label: t(locale, 'navBalanco'), icon: BarChart3 },
    { to: '/turnos', label: t(locale, 'navTurnos'), icon: ArrowLeftRight },
    { to: '/pdf', label: t(locale, 'navPdf'), icon: FileText },
    { to: '/cadastros', label: t(locale, 'navCadastros'), icon: Settings },
  ];

  const navMobilePrimary = [
    { to: '/hoje', label: t(locale, 'navHoje'), icon: Home },
    { to: '/escala', label: t(locale, 'navEscala'), icon: CalendarDays },
    { to: '/faltas', label: t(locale, 'navFaltas'), icon: AlertTriangle },
    { to: '/balanco', label: t(locale, 'navBalanco'), icon: BarChart3 },
  ];

  const navMobileMore = [
    { to: '/cobertura', label: t(locale, 'navCobertura'), icon: Grid3X3 },
    { to: '/turnos', label: t(locale, 'navTurnos'), icon: ArrowLeftRight },
    { to: '/pdf', label: t(locale, 'navPdf'), icon: FileText },
    { to: '/cadastros', label: t(locale, 'navCadastros'), icon: Settings },
  ];

  const syncBadge = () => {
    if (!online || syncStatus === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100">
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          {t(locale, 'statusOffline')}
        </span>
      );
    }
    if (syncStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900 dark:border-sky-700 dark:bg-sky-950/60 dark:text-sky-100">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          {t(locale, 'statusSaving')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        {t(locale, 'statusSaved')}
      </span>
    );
  };

  return (
    <div className="flex min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-900 text-slate-100 lg:flex">
        <div className="flex items-center gap-3 border-b border-slate-800 px-5 py-4">
          <img
            src="./icons/icon-192.png"
            alt=""
            className="h-10 w-10 rounded-xl bg-slate-800"
          />
          <div>
            <p className="text-base font-extrabold tracking-tight">HaidaiPRO</p>
            <p className="text-xs text-slate-400">
              {locale === 'jp' ? '配台管理' : 'Gestão de Rodízio'}
            </p>
          </div>
        </div>

        <nav aria-label="Navegação principal" className="flex-1 space-y-1 p-3">
          {navDesktop.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  isActive
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-slate-200 hover:bg-slate-800'
                }`
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="space-y-2 border-t border-slate-800 p-3 text-xs">
          <button
            type="button"
            onClick={() => void triggerInstall()}
            className="flex w-full items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 font-semibold text-slate-200 hover:bg-slate-800"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{t(locale, 'installApp')}</span>
          </button>
          <div className="flex items-center justify-between px-1 text-slate-400">
            <span className="truncate">{actorName || 'Equipe'}</span>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-rose-300 hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{t(locale, 'logout')}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/95 px-3 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight lg:hidden">
                HaidaiPRO
              </span>
              {syncBadge()}
              {lastUpdatedBy && (
                <span className="hidden text-xs text-slate-600 dark:text-slate-400 sm:inline">
                  {t(locale, 'lastChangedBy')}: <strong>{lastUpdatedBy}</strong>
                  {lastUpdatedTime ? ` • ${lastUpdatedTime}` : ''}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Shift switch */}
              <button
                type="button"
                onClick={() => void setActiveShift(activeShift === 'DAY' ? 'NIGHT' : 'DAY')}
                disabled={!online || !snapshot}
                aria-label="Alternar turno"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                  activeShift === 'DAY'
                    ? 'border-amber-300 bg-amber-100 text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100'
                    : 'border-indigo-300 bg-indigo-100 text-indigo-950 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-100'
                }`}
              >
                {activeShift === 'DAY' ? t(locale, 'dayShift') : t(locale, 'nightShift')}
              </button>

              {/* Language PT | JP */}
              <button
                type="button"
                onClick={() => setLocale(locale === 'pt' ? 'jp' : 'pt')}
                className="inline-flex items-center rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {locale === 'pt' ? 'PT | JP' : 'JP | PT'}
              </button>

              {/* Theme toggle */}
              <button
                type="button"
                onClick={toggleDarkMode}
                aria-label={darkMode ? t(locale, 'themeLight') : t(locale, 'themeDark')}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {darkMode ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {/* Mobile logout */}
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label={t(locale, 'logout')}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 lg:hidden dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {!online && (
            <div
              role="status"
              className="mt-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-950 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-100"
            >
              {t(locale, 'readonlyBanner')}
              {lastSavedAt
                ? ` (${formatDateBR(lastSavedAt.slice(0, 10))} ${lastSavedAt.slice(11, 16)})`
                : ''}
            </div>
          )}
        </header>

        {/* Page body */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 pb-28 sm:px-5 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile "Mais" drawer */}
      {moreOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end bg-slate-950/50 lg:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl border-t border-slate-200 bg-white p-4 pb-8 dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold">{t(locale, 'navMais')}</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {navMobileMore.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-2xl border p-3.5 text-sm font-semibold ${
                      isActive
                        ? 'border-sky-500 bg-sky-50 text-sky-950 dark:bg-sky-950/60 dark:text-sky-100'
                        : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                    }`
                  }
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
            {canInstall && (
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void triggerInstall();
                }}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3 text-sm font-bold text-white dark:bg-sky-500 dark:text-slate-950"
              >
                <Download className="h-5 w-5" aria-hidden="true" />
                <span>{t(locale, 'installApp')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Mobile bottom bar (max 5 items: Hoje, Escala, Faltas, Balanço, Mais) */}
      <nav
        aria-label="Navegação móvel"
        className="no-print bottom-nav-safe fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white/95 pt-1.5 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        {navMobilePrimary.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-bold ${
                isActive
                  ? 'text-sky-700 dark:text-sky-300'
                  : 'text-slate-600 dark:text-slate-400'
              }`
            }
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-400"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
          <span>{t(locale, 'navMais')}</span>
        </button>
      </nav>

      {/* Toast feedback with optional Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-4 bottom-24 z-50 flex max-w-md items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl lg:bottom-6"
        >
          <span className="flex-1">{toast.text}</span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                toast.onUndo?.();
                dismissToast();
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              <span>{t(locale, 'undo')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Fechar aviso"
            className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
