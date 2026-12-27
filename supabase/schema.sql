-- HaidaiPRO — Schema Supabase (Postgres + Auth + RLS + Realtime)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- IMPORTANTE:
-- 1) Desative "Allow new users to sign up" em Authentication -> Providers -> Email (ou Settings -> Sign In).
-- 2) Crie manualmente UMA conta de equipe (ex.: equipe@suaempresa.local) com senha forte.
-- 3) Substitua 'equipe@suaempresa.local' abaixo pelo mesmo e-mail configurado em VITE_TEAM_EMAIL.
-- 4) NUNCA exponha service_role no front-end. Apenas URL e chave anon/publishable.

create extension if not exists pgcrypto;

-- Helper: permite acesso SOMENTE a conta de equipe autenticada (sem anon, sem outras contas)
create or replace function public.haidai_is_team()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    auth.role() = 'authenticated'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = lower(coalesce((select team_email from public.haidai_config where id = 1), ''))
    and coalesce((select team_email from public.haidai_config where id = 1), '') <> '';
$$;

-- Tabela de configuracao interna (e-mail da equipe). Nao e legivel por anon.
create table if not exists public.haidai_config (
  id integer primary key check (id = 1),
  team_email text not null,
  updated_at timestamptz not null default now()
);

-- >>> TROQUE o e-mail abaixo pelo e-mail da sua conta de equipe <<<
insert into public.haidai_config (id, team_email)
values (1, 'equipe@haidaipro.local')
on conflict (id) do update
set team_email = excluded.team_email, updated_at = now();

-- Revoga leitura direta de haidai_config para anon e authenticated; apenas haidai_is_team() le via security definer.
revoke all on public.haidai_config from anon, authenticated, public;
alter table public.haidai_config enable row level security;

-- Estado principal do Haidai (documentos versionados com bloqueio otimista)
create table if not exists public.haidai_state (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by text not null default 'Sistema',
  updated_at timestamptz not null default now()
);

-- Meses de escala (1 linha por mes 'YYYY-MM', versionada para evitar sobrescrita silenciosa)
create table if not exists public.haidai_months (
  month_key text primary key check (month_key ~ '^\d{4}-\d{2}$'),
  status text not null default 'RASCUNHO' check (status in ('RASCUNHO', 'PUBLICADO')),
  published_at timestamptz,
  published_by text,
  cells jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by text not null default 'Sistema',
  updated_at timestamptz not null default now()
);

-- Passagem de turno (夜勤 <-> 昼勤)
create table if not exists public.haidai_handovers (
  id uuid primary key default gen_random_uuid(),
  date_key text not null check (date_key ~ '^\d{4}-\d{2}-\d{2}$'),
  shift_from text not null check (shift_from in ('DAY', 'NIGHT')),
  shift_to text not null check (shift_to in ('DAY', 'NIGHT')),
  notes text not null default '',
  open_issues text not null default '',
  author text not null,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Log de auditoria / 4M (somente insercao e leitura pela equipe)
create table if not exists public.haidai_audit_log (
  id uuid primary key default gen_random_uuid(),
  date_key text,
  action text not null,
  category text not null default 'GERAL' check (category in ('ESCALA', 'FALTA', 'TROCA', 'CADASTRO', 'PUBLICACAO', 'IMPORTACAO', 'TURNO', 'GERAL')),
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  actor text not null,
  created_at timestamptz not null default now()
);

-- Trigger de controle otimista de versao + updated_at
create or replace function public.haidai_bump_version()
returns trigger
language plpgsql
as $$
begin
  if new.version <> old.version then
    -- Cliente ja tentou forcar versao diferente da atual
    raise exception 'VERSION_CONFLICT: expected %, got %', old.version, new.version
      using errcode = '40001';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_haidai_state_version on public.haidai_state;
create trigger trg_haidai_state_version
  before update on public.haidai_state
  for each row execute function public.haidai_bump_version();

drop trigger if exists trg_haidai_months_version on public.haidai_months;
create trigger trg_haidai_months_version
  before update on public.haidai_months
  for each row execute function public.haidai_bump_version();

drop trigger if exists trg_haidai_handovers_version on public.haidai_handovers;
create trigger trg_haidai_handovers_version
  before update on public.haidai_handovers
  for each row execute function public.haidai_bump_version();

-- RLS em TODAS as tabelas (sem acesso anonimo, somente conta da equipe)
alter table public.haidai_state enable row level security;
alter table public.haidai_months enable row level security;
alter table public.haidai_handovers enable row level security;
alter table public.haidai_audit_log enable row level security;

-- Remove permissoes de anon explicitamente
revoke all on public.haidai_state, public.haidai_months, public.haidai_handovers, public.haidai_audit_log from anon, public;
grant select, insert, update, delete on public.haidai_state, public.haidai_months, public.haidai_handovers to authenticated;
grant select, insert on public.haidai_audit_log to authenticated;

drop policy if exists "team_all_state" on public.haidai_state;
create policy "team_all_state" on public.haidai_state
  for all to authenticated
  using (public.haidai_is_team())
  with check (public.haidai_is_team());

drop policy if exists "team_all_months" on public.haidai_months;
create policy "team_all_months" on public.haidai_months
  for all to authenticated
  using (public.haidai_is_team())
  with check (public.haidai_is_team());

drop policy if exists "team_all_handovers" on public.haidai_handovers;
create policy "team_all_handovers" on public.haidai_handovers
  for all to authenticated
  using (public.haidai_is_team())
  with check (public.haidai_is_team());

drop policy if exists "team_read_audit" on public.haidai_audit_log;
create policy "team_read_audit" on public.haidai_audit_log
  for select to authenticated
  using (public.haidai_is_team());

drop policy if exists "team_insert_audit" on public.haidai_audit_log;
create policy "team_insert_audit" on public.haidai_audit_log
  for insert to authenticated
  with check (public.haidai_is_team());

-- Realtime (publicacao do Supabase)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'haidai_state'
  ) then
    alter publication supabase_realtime add table public.haidai_state;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'haidai_months'
  ) then
    alter publication supabase_realtime add table public.haidai_months;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'haidai_handovers'
  ) then
    alter publication supabase_realtime add table public.haidai_handovers;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'haidai_audit_log'
  ) then
    alter publication supabase_realtime add table public.haidai_audit_log;
  end if;
end $$;
