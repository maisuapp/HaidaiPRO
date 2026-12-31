import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Clock3 } from 'lucide-react';
import { useHaidai } from '../store/useHaidaiStore';
import { getSupabaseClient } from '../lib/supabase';
import { t } from '../i18n';

type Profile = { user_id: string; email: string; full_name: string; requested_role: 'GL' | 'KL'; role: 'PENDING' | 'ADMIN' | 'GL' | 'KL'; status: 'PENDING' | 'APPROVED' | 'REJECTED' };

export function AuthGate({ children }: { children: ReactNode }) {
  const { configured, demoMode, enterDemoMode, authLoading, session, actorName, setActorName, pinLocked, unlockWithPin, locale, setLocale, signOut } = useHaidai();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [requestedRole, setRequestedRole] = useState<'GL' | 'KL'>('GL');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [emailConfirmed, setEmailConfirmed] = useState(() => window.location.hash.includes('type=signup'));
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [pending, setPending] = useState<Profile[]>([]);
  const [adminView, setAdminView] = useState(true);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  useEffect(() => {
    const hash = window.location.hash;
    if (session && hash.includes('access_token=') && hash.includes('type=signup')) {
      setEmailConfirmed(true);
      navigate('/hoje', { replace: true });
    }
  }, [session, navigate]);

  useEffect(() => {
    if (!session || demoMode) { setProfile(null); setPending([]); return; }
    let alive = true;
    setProfileLoading(true);
    const supabase = getSupabaseClient();
    if (!supabase) return;
    void (async () => {
      const { data, error: profileError } = await supabase.from('haidai_profiles').select('user_id,email,full_name,requested_role,role,status').eq('user_id', session.user.id).maybeSingle();
      if (!alive) return;
      if (profileError) setError('Não foi possível validar seu perfil. Tente novamente.');
      setProfile((data as Profile | null) ?? null);
      if (data?.status === 'APPROVED' && data.full_name) setActorName(data.full_name);
      setProfileLoading(false);
      if (data?.role === 'ADMIN' && data.status === 'APPROVED') {
        const { data: rows } = await supabase.from('haidai_profiles').select('user_id,email,full_name,requested_role,role,status').eq('status','PENDING').order('created_at',{ascending:true});
        if (alive) setPending((rows ?? []) as Profile[]);
      }
    })();
    return () => { alive = false; };
  }, [session, demoMode, setActorName]);

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    const supabase = getSupabaseClient();
    if (!supabase) { setError('Serviço de autenticação indisponível.'); setBusy(false); return; }
    try {
      if (mode === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
        if (authError) throw authError;
      } else {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: { full_name: fullName.trim(), requested_role: requestedRole }, emailRedirectTo: 'https://maisuapp.github.io/HaidaiPRO/' },
        });
        if (authError) throw authError;
        if (!data.session) setNotice('Solicitação criada. Confirme seu e-mail, se solicitado. Seu acesso ficará pendente até a aprovação do administrador.');
        else setNotice('Solicitação enviada. Aguarde a aprovação do administrador.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível concluir a solicitação.');
    } finally { setBusy(false); }
  };

  const decide = async (userId: string, approve: boolean, role: 'GL' | 'KL') => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true); setError('');
    const { error: updateError } = await supabase.from('haidai_profiles').update({
      status: approve ? 'APPROVED' : 'REJECTED',
      role: approve ? role : 'PENDING',
      updated_at: new Date().toISOString(),
    }).eq('user_id', userId);
    if (updateError) setError('Não foi possível atualizar a solicitação.');
    else setPending((rows) => rows.filter((row) => row.user_id !== userId));
    setBusy(false);
  };

  if (authLoading || profileLoading) return <div className="flex min-h-dvh items-center justify-center bg-slate-950 text-slate-100"><p className="font-semibold">Carregando HaidaiPRO...</p></div>;

  if (!configured && !demoMode) return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100"><div className="w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-900 p-7">
      <ShieldCheck className="mb-3 h-9 w-9 text-amber-300"/><h1 className="text-xl font-extrabold">{t(locale,'loginNotConfiguredTitle')}</h1><p className="mt-3 text-sm text-slate-300">{t(locale,'loginNotConfiguredDesc')}</p>
      <button onClick={enterDemoMode} className="mt-5 w-full rounded-2xl bg-sky-500 py-3 font-bold text-slate-950">Abrir demonstração com dados fictícios</button>
    </div></main>
  );

  if (!session && !demoMode) return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100"><div className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 shadow-2xl sm:p-8">
      <div className="mb-5 flex items-center justify-between"><div className="flex items-center gap-3"><img src="./icons/icon-192.png" alt="" className="h-12 w-12 rounded-2xl bg-slate-800"/><div><h1 className="text-xl font-extrabold">Entrar no HaidaiPRO</h1><p className="text-xs text-slate-400">PT | JP • Acesso individual</p></div></div><button onClick={()=>setLocale(locale==='pt'?'jp':'pt')} className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold">{locale==='pt'?'JP':'PT'}</button></div>
      <div className="mb-4 grid grid-cols-2 rounded-xl bg-slate-800 p-1"><button onClick={()=>{setMode('login');setError('');setNotice('');}} className={`rounded-lg py-2 text-sm font-bold ${mode==='login'?'bg-sky-500 text-slate-950':'text-slate-300'}`}>Entrar</button><button onClick={()=>{setMode('signup');setError('');setNotice('');}} className={`rounded-lg py-2 text-sm font-bold ${mode==='signup'?'bg-sky-500 text-slate-950':'text-slate-300'}`}>Solicitar cadastro</button></div>
      <form onSubmit={submitAuth} className="space-y-3">
        {mode==='signup' && <><label className="block text-sm font-semibold">Nome completo<input required maxLength={80} value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-3 text-white"/></label><label className="block text-sm font-semibold">Função solicitada<select value={requestedRole} onChange={e=>setRequestedRole(e.target.value as 'GL'|'KL')} className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-3 text-white"><option value="GL">GL — Group Leader</option><option value="KL">KL — Kumi Leader</option></select></label></>}
        <label className="block text-sm font-semibold">E-mail<input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-3 text-white"/></label>
        <label className="block text-sm font-semibold">Senha<input required minLength={8} type="password" autoComplete={mode==='login'?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-600 bg-slate-800 px-3 py-3 text-white" placeholder="Mínimo de 8 caracteres"/></label>
        {error && <p role="alert" className="rounded-xl border border-rose-500/60 bg-rose-950/60 p-3 text-sm text-rose-200">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-700 bg-emerald-950/50 p-3 text-sm text-emerald-200">{notice}</p>}
        <button disabled={busy} className="w-full rounded-2xl bg-sky-500 py-3.5 font-extrabold text-slate-950 disabled:opacity-60">{busy?'Aguarde...':mode==='login'?'Entrar':'Enviar solicitação'}</button>
      </form>
      <p className="mt-4 text-xs text-slate-400">Novos cadastros permanecem bloqueados até aprovação do administrador.</p>
    </div></main>
  );

  if (session && !demoMode && !profile) return <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100"><div className="max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-7"><ShieldCheck className="mb-3 h-9 w-9 text-rose-300"/><h1 className="text-xl font-bold">Perfil não localizado</h1><p className="mt-2 text-sm text-slate-300">Sua conta foi autenticada, mas não há perfil de acesso. Entre em contato com o administrador.</p><button onClick={()=>void signOut()} className="mt-5 rounded-xl bg-slate-700 px-4 py-2">Sair</button></div></main>;

  if (session && profile && profile.status !== 'APPROVED') return <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100"><div className="max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-7"><Clock3 className="mb-3 h-9 w-9 text-amber-300"/>{emailConfirmed && <div role="status" className="mb-4 rounded-xl border border-emerald-600 bg-emerald-950/60 p-3 text-sm text-emerald-200"><strong>E-mail confirmado com sucesso!</strong><p className="mt-1">Sua conta foi validada. Agora falta apenas a aprovação do administrador para liberar o acesso ao HaidaiPRO.</p></div>}<h1 className="text-xl font-bold">{profile.status==='REJECTED'?'Solicitação não aprovada':'Aguardando aprovação'}</h1><p className="mt-2 text-sm text-slate-300">Olá, {profile.full_name}. Sua solicitação para {profile.requested_role} está {profile.status==='REJECTED'?'rejeitada':'pendente'}. O acesso aos dados operacionais permanece bloqueado.</p><button onClick={()=>void signOut()} className="mt-5 rounded-xl bg-slate-700 px-4 py-2">Sair</button></div></main>;

  if (session && profile?.role === 'ADMIN' && profile.status === 'APPROVED' && adminView) return <main className="min-h-dvh bg-slate-950 p-4 text-slate-100 sm:p-8"><div className="mx-auto max-w-4xl"><div className="flex items-center justify-between"><div><h1 className="text-2xl font-extrabold">Administração HaidaiPRO</h1><p className="text-sm text-slate-400">Solicitações de acesso de líderes</p></div><div className="flex gap-2"><button onClick={()=>setAdminView(false)} className="rounded-xl bg-sky-500 px-4 py-2 font-bold text-slate-950">Abrir HaidaiPRO</button><button onClick={()=>void signOut()} className="rounded-xl border border-slate-700 px-4 py-2">Sair</button></div></div><div className="mt-6 rounded-2xl border border-slate-700 bg-slate-900 p-5"><h2 className="font-bold">Solicitações pendentes ({pending.length})</h2>{pending.length===0?<p className="mt-3 text-sm text-slate-400">Nenhuma solicitação pendente.</p>:pending.map(row=><div key={row.user_id} className="mt-4 rounded-xl border border-slate-700 p-4"><p className="font-bold">{row.full_name}</p><p className="text-sm text-slate-400">{row.email} • Solicitou {row.requested_role}</p><div className="mt-3 flex flex-wrap items-center gap-2"><select id={`role-${row.user_id}`} defaultValue={row.requested_role} className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-2"><option value="GL">GL</option><option value="KL">KL</option></select><button disabled={busy} onClick={()=>{const el=document.getElementById(`role-${row.user_id}`) as HTMLSelectElement|null;void decide(row.user_id,true,(el?.value==='KL'?'KL':'GL'));}} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold">Aprovar</button><button disabled={busy} onClick={()=>void decide(row.user_id,false,row.requested_role)} className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-bold">Rejeitar</button></div></div>)}</div>{error&&<p className="mt-3 text-sm text-rose-300">{error}</p>}</div></main>;

  if (!actorName && profile?.full_name) setActorName(profile.full_name);

  if (pinLocked) return <main className="flex min-h-dvh items-center justify-center bg-slate-950 p-4 text-slate-100"><div className="w-full max-w-sm rounded-3xl border border-slate-700 bg-slate-900 p-6"><h1 className="font-bold">Tela bloqueada (PIN)</h1><form onSubmit={async e=>{e.preventDefault();const ok=await unlockWithPin(pinInput);if(!ok){setPinError('PIN incorreto.');setPinInput('');}}} className="mt-4 space-y-3"><input type="password" inputMode="numeric" maxLength={8} value={pinInput} onChange={e=>setPinInput(e.target.value)} className="w-full rounded-xl bg-slate-800 p-3 text-white" placeholder="PIN"/>{pinError&&<p className="text-sm text-rose-300">{pinError}</p>}<button className="w-full rounded-xl bg-sky-500 p-3 font-bold text-slate-950">Desbloquear</button></form></div></main>;

  return <>{children}</>;
}
