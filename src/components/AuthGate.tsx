import { useState, type FormEvent, type ReactNode } from 'react';
import { KeyRound, Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { t } from '../i18n';

export function AuthGate({ children }: { children: ReactNode }) {
  const {
    configured,
    demoMode,
    enterDemoMode,
    authLoading,
    session,
    actorName,
    setActorName,
    signInWithPassword,
    pinLocked,
    unlockWithPin,
    locale,
    setLocale,
  } = useHaidai();

  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [nameInput, setNameInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-950 text-slate-100">
        <p className="text-base font-semibold">Carregando HaidaiPRO...</p>
      </div>
    );
  }

  // Supabase not yet configured
  if (!configured && !demoMode) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100">
        <div className="w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl sm:p-8">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300">
              <ShieldCheck className="h-7 w-7" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold">{t(locale, 'loginNotConfiguredTitle')}</h1>
              <p className="text-sm text-slate-400">HaidaiPRO — Supabase Auth + RLS</p>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-slate-300">
            {t(locale, 'loginNotConfiguredDesc')}
          </p>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-slate-300">
            <li>Crie um projeto no Supabase e execute <code className="rounded bg-slate-800 px-1.5 py-0.5">supabase/schema.sql</code> no SQL Editor.</li>
            <li>Desative o cadastro público em <strong>Authentication → Providers → Email</strong>.</li>
            <li>Crie manualmente a conta única da equipe com uma senha forte.</li>
            <li>Configure <code className="rounded bg-slate-800 px-1.5 py-0.5">VITE_SUPABASE_URL</code>, <code className="rounded bg-slate-800 px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code> e <code className="rounded bg-slate-800 px-1.5 py-0.5">VITE_TEAM_EMAIL</code> nas variáveis do GitHub Actions (ou <code className="rounded bg-slate-800 px-1.5 py-0.5">.env.local</code> para teste local).</li>
          </ol>
          <div className="mt-5 rounded-2xl border border-emerald-700/60 bg-emerald-950/50 p-3.5 text-xs text-emerald-200">
            <strong>Proteção ativa:</strong> nenhum dado real está incluído neste app. Quando o Supabase for configurado, o login obrigatório e o RLS são ativados automaticamente.
          </div>
          <button
            type="button"
            onClick={enterDemoMode}
            className="mt-4 w-full rounded-2xl bg-sky-500 py-3.5 text-base font-extrabold text-slate-950 transition hover:bg-sky-400"
          >
            Abrir prévia com dados fictícios (Demo)
          </button>
        </div>
      </main>
    );
  }

  // Team password sign-in
  if (!session && !demoMode) {
    const handleSubmit = async (e: FormEvent) => {
      e.preventDefault();
      if (!password.trim()) return;
      setSubmitting(true);
      setError('');
      const res = await signInWithPassword(password);
      setSubmitting(false);
      if (res.error) setError(res.error);
      else setPassword('');
    };

    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100">
        <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl sm:p-8">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img
                src="./icons/icon-192.png"
                alt=""
                className="h-12 w-12 rounded-2xl bg-slate-800"
              />
              <div>
                <h1 className="text-xl font-extrabold">{t(locale, 'loginTitle')}</h1>
                <p className="text-xs text-slate-400">PT | JP • 4×2</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLocale(locale === 'pt' ? 'jp' : 'pt')}
              className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800"
            >
              {locale === 'pt' ? 'JP' : 'PT'}
            </button>
          </div>

          <p className="mb-5 text-sm text-slate-300">{t(locale, 'loginSubtitle')}</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="team-password" className="mb-1.5 block text-sm font-semibold text-slate-200">
                {t(locale, 'loginPassword')}
              </label>
              <div className="relative">
                <KeyRound
                  className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="team-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-2xl border border-slate-600 bg-slate-800 py-3 pr-4 pl-11 text-base text-white placeholder-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40 focus:outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-rose-500/60 bg-rose-950/60 px-3 py-2 text-sm font-medium text-rose-200">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-2xl bg-sky-500 py-3.5 text-base font-extrabold text-slate-950 transition hover:bg-sky-400 disabled:opacity-60"
            >
              {submitting ? '...' : t(locale, 'loginButton')}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // First-time actor name prompt (declared, used in audit log)
  if (!actorName) {
    const handleNameSubmit = (e: FormEvent) => {
      e.preventDefault();
      if (!nameInput.trim()) return;
      setActorName(nameInput);
    };
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100">
        <div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl sm:p-8">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/20 text-sky-300">
              <UserCheck className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-extrabold">{t(locale, 'whoAreYouTitle')}</h1>
          </div>
          <p className="mb-5 text-sm text-slate-300">{t(locale, 'whoAreYouDesc')}</p>
          <form onSubmit={handleNameSubmit} className="space-y-4">
            <input
              type="text"
              required
              maxLength={40}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={t(locale, 'whoAreYouPlaceholder')}
              className="w-full rounded-2xl border border-slate-600 bg-slate-800 px-4 py-3 text-base text-white placeholder-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/40 focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="w-full rounded-2xl bg-sky-500 py-3.5 text-base font-extrabold text-slate-950 hover:bg-sky-400"
            >
              {t(locale, 'whoAreYouConfirm')}
            </button>
          </form>
        </div>
      </main>
    );
  }

  // Optional screen-lock PIN (NOT data protection — convenience only)
  if (pinLocked) {
    const handlePinSubmit = async (e: FormEvent) => {
      e.preventDefault();
      const ok = await unlockWithPin(pinInput);
      if (!ok) {
        setPinError('PIN incorreto.');
        setPinInput('');
      }
    };
    return (
      <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100">
        <div className="w-full max-w-sm rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
          <div className="mb-4 flex items-center gap-3">
            <Lock className="h-6 w-6 text-sky-300" aria-hidden="true" />
            <h1 className="text-lg font-extrabold">Tela bloqueada (PIN)</h1>
          </div>
          <p className="mb-4 text-xs text-slate-400">
            Trava local rápida de tela. A proteção real dos dados é a sessão autenticada no Supabase.
          </p>
          <form onSubmit={handlePinSubmit} className="space-y-3">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="PIN"
              className="w-full rounded-2xl border border-slate-600 bg-slate-800 px-4 py-3 text-center text-xl tracking-widest text-white"
              autoFocus
            />
            {pinError && <p className="text-sm font-semibold text-rose-300">{pinError}</p>}
            <button
              type="submit"
              className="w-full rounded-2xl bg-sky-500 py-3 text-base font-extrabold text-slate-950"
            >
              Desbloquear
            </button>
          </form>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
