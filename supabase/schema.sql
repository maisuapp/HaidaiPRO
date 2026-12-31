-- HaidaiPRO — Schema Supabase (Postgres + Auth + RLS + Realtime)
-- Execute no SQL Editor do projeto HaidaiPRO.
-- Antes de executar:
-- 1) Substitua o e-mail placeholder abaixo pelo e-mail real da conta de equipe.
-- 2) Desative o cadastro público em Authentication -> Providers -> Email.
-- 3) Crie manualmente uma conta da equipe com o mesmo e-mail e senha forte.
-- 4) Configure VITE_TEAM_EMAIL com o mesmo e-mail no GitHub Actions.
-- 5) Use apenas Project URL + publishable/anon key no frontend. NUNCA service_role.

create extension if not exists pgcrypto;

-- Configuração privada, sem leitura direta pela API.
create table if not exists public.haidai_config (
  id integer primary key check (id = 1),
  team_email text not null,
  updated_at timestamptz not null default now()
);

-- Troque pelo e-mail real antes da primeira execução.
insert into public.haidai_config (id, team_email)
values (1, 'SUBSTITUA-PELO-EMAIL-DA-EQUIPE')
on conflict (id) do nothing;

revoke all on public.haidai_config from anon, authenticated, public;
alter table public.haidai_config enable row level security;
drop policy if exists "deny_all_config" on public.haidai_config;
create policy "deny_all_config" on public.haidai_config for all to public using (false) with check (false);

-- Helper em schema NÃO exposto pela API. SECURITY DEFINER só lê o e-mail de configuração.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.haidai_is_team()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    auth.role() = 'authenticated'
    and lower(coalesce(auth.jwt() ->> 'email', '')) =
        lower(coalesce((select team_email from public.haidai_config where id = 1), ''))
    and coalesce((select team_email from public.haidai_config where id = 1), '') <> '';
$$;
revoke all on function private.haidai_is_team() from public, anon, authenticated;
grant execute on function private.haidai_is_team() to authenticated;

-- Estado principal.
create table if not exists public.haidai_state (
  id text primary key,
  payload jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by text not null default 'Sistema',
  updated_at timestamptz not null default now()
);

-- Escalas mensais.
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

-- Passagem de turno.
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

-- Auditoria / 4M.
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

-- Bloqueio otimista de concorrência.
create or replace function public.haidai_bump_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.version <> old.version then
    raise exception 'VERSION_CONFLICT: expected %, got %', old.version, new.version
      using errcode = '40001';
  end if;
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.haidai_bump_version() from public, anon, authenticated;

drop trigger if exists trg_haidai_state_version on public.haidai_state;
create trigger trg_haidai_state_version before update on public.haidai_state
for each row execute function public.haidai_bump_version();

drop trigger if exists trg_haidai_months_version on public.haidai_months;
create trigger trg_haidai_months_version before update on public.haidai_months
for each row execute function public.haidai_bump_version();

drop trigger if exists trg_haidai_handovers_version on public.haidai_handovers;
create trigger trg_haidai_handovers_version before update on public.haidai_handovers
for each row execute function public.haidai_bump_version();

-- RLS e privilégios.
alter table public.haidai_state enable row level security;
alter table public.haidai_months enable row level security;
alter table public.haidai_handovers enable row level security;
alter table public.haidai_audit_log enable row level security;

revoke all on public.haidai_state, public.haidai_months, public.haidai_handovers, public.haidai_audit_log from anon, public;
grant select, insert, update, delete on public.haidai_state, public.haidai_months, public.haidai_handovers to authenticated;
grant select, insert on public.haidai_audit_log to authenticated;

drop policy if exists "team_all_state" on public.haidai_state;
create policy "team_all_state" on public.haidai_state for all to authenticated
using (private.haidai_is_team()) with check (private.haidai_is_team());

drop policy if exists "team_all_months" on public.haidai_months;
create policy "team_all_months" on public.haidai_months for all to authenticated
using (private.haidai_is_team()) with check (private.haidai_is_team());

drop policy if exists "team_all_handovers" on public.haidai_handovers;
create policy "team_all_handovers" on public.haidai_handovers for all to authenticated
using (private.haidai_is_team()) with check (private.haidai_is_team());

drop policy if exists "team_read_audit" on public.haidai_audit_log;
create policy "team_read_audit" on public.haidai_audit_log for select to authenticated
using (private.haidai_is_team());

drop policy if exists "team_insert_audit" on public.haidai_audit_log;
create policy "team_insert_audit" on public.haidai_audit_log for insert to authenticated
with check (private.haidai_is_team());

 
-- Individual leader accounts with administrator approval.
create table if not exists public.haidai_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  requested_role text not null check (requested_role in ('GL','KL')),
  role text not null default 'PENDING' check (role in ('PENDING','ADMIN','GL','KL')),
  status text not null default 'PENDING' check (status in ('PENDING','APPROVED','REJECTED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.haidai_profiles enable row level security;
revoke all on public.haidai_profiles from anon, public;
grant select, update on public.haidai_profiles to authenticated;

create or replace function private.haidai_is_admin()
returns boolean language sql stable security definer set search_path = ''
as $function$
 select exists (select 1 from public.haidai_profiles p
   where p.user_id = auth.uid() and p.role = 'ADMIN' and p.status = 'APPROVED');
$function$;
revoke all on function private.haidai_is_admin() from public, anon, authenticated;
grant execute on function private.haidai_is_admin() to authenticated;

create or replace function private.haidai_is_team()
returns boolean language sql stable security definer set search_path = ''
as $function$
 select exists (select 1 from public.haidai_profiles p
   where p.user_id = auth.uid() and p.status = 'APPROVED'
     and p.role in ('ADMIN','GL','KL'));
$function$;
revoke all on function private.haidai_is_team() from public, anon, authenticated;
grant execute on function private.haidai_is_team() to authenticated;

drop policy if exists "haidai_profiles_read_own_or_admin" on public.haidai_profiles;
create policy "haidai_profiles_read_own_or_admin" on public.haidai_profiles
for select to authenticated using (user_id = auth.uid() or private.haidai_is_admin());
drop policy if exists "haidai_profiles_admin_update" on public.haidai_profiles;
create policy "haidai_profiles_admin_update" on public.haidai_profiles
for update to authenticated using (private.haidai_is_admin()) with check (private.haidai_is_admin());

create or replace function private.haidai_create_profile_for_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare requested text; display_name text;
begin
 requested := upper(coalesce(new.raw_user_meta_data ->> 'requested_role', 'GL'));
 if requested not in ('GL','KL') then requested := 'GL'; end if;
 display_name := trim(coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)));
 insert into public.haidai_profiles(user_id,email,full_name,requested_role,role,status)
 values(new.id, lower(new.email), display_name, requested, 'PENDING', 'PENDING')
 on conflict (user_id) do nothing;
 return new;
end;
$function$;
revoke all on function private.haidai_create_profile_for_new_user() from public, anon, authenticated;
drop trigger if exists haidai_auth_user_profile on auth.users;
create trigger haidai_auth_user_profile after insert on auth.users
for each row execute function private.haidai_create_profile_for_new_user();

insert into public.haidai_profiles(user_id,email,full_name,requested_role,role,status)
select id, lower(email), coalesce(nullif(raw_user_meta_data ->> 'full_name',''),'Administrador HaidaiPRO'), 'GL', 'ADMIN', 'APPROVED'
from auth.users where lower(email) = 'tsugui10000@gmail.com'
on conflict (user_id) do update set role='ADMIN', status='APPROVED', updated_at=now();

drop policy if exists "team_all_state" on public.haidai_state;
create policy "team_all_state" on public.haidai_state for all to authenticated
using (private.haidai_is_team()) with check (private.haidai_is_team());
drop policy if exists "team_all_months" on public.haidai_months;
create policy "team_all_months" on public.haidai_months for all to authenticated
using (private.haidai_is_team()) with check (private.haidai_is_team());
drop policy if exists "team_all_handovers" on public.haidai_handovers;
create policy "team_all_handovers" on public.haidai_handovers for all to authenticated
using (private.haidai_is_team()) with check (private.haidai_is_team());
drop policy if exists "team_read_audit" on public.haidai_audit_log;
create policy "team_read_audit" on public.haidai_audit_log for select to authenticated
using (private.haidai_is_team());
drop policy if exists "team_insert_audit" on public.haidai_audit_log;
create policy "team_insert_audit" on public.haidai_audit_log for insert to authenticated
with check (private.haidai_is_team());


-- Trusted audit identity: never trust actor text supplied by the browser.
alter table public.haidai_audit_log
  add column if not exists actor_user_id uuid references auth.users(id) on delete set null;

create or replace function private.haidai_stamp_audit_actor()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare profile_name text;
begin
  if auth.uid() is null then raise exception 'Authenticated user required for audit records'; end if;
  select p.full_name into profile_name from public.haidai_profiles p
  where p.user_id = auth.uid() and p.status = 'APPROVED';
  if profile_name is null then raise exception 'Approved profile required for audit records'; end if;
  new.actor_user_id := auth.uid();
  new.actor := profile_name;
  return new;
end;
$function$;
revoke all on function private.haidai_stamp_audit_actor() from public, anon, authenticated;
drop trigger if exists trg_haidai_audit_stamp_actor on public.haidai_audit_log;
create trigger trg_haidai_audit_stamp_actor before insert on public.haidai_audit_log
for each row execute function private.haidai_stamp_audit_actor();

drop policy if exists "team_read_audit" on public.haidai_audit_log;
create policy "team_read_audit" on public.haidai_audit_log for select to authenticated
using (private.haidai_is_admin());

-- Realtime.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='haidai_state') then
    alter publication supabase_realtime add table public.haidai_state;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='haidai_months') then
    alter publication supabase_realtime add table public.haidai_months;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='haidai_handovers') then
    alter publication supabase_realtime add table public.haidai_handovers;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='haidai_audit_log') then
    alter publication supabase_realtime add table public.haidai_audit_log;
  end if;
end $$;
