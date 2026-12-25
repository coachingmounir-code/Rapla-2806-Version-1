create schema if not exists private;
revoke all on schema private from public, anon, rapla_service;

create table if not exists private.migration_receipt (
  id integer primary key default 1 check (id = 1),
  source text not null,
  row_count integer not null check (row_count >= 0),
  sha256 text not null,
  imported_at timestamptz not null default now()
);

create table if not exists public.app_state (
  key text primary key check (key ~ '^[a-zA-Z0-9_-]{1,120}$'),
  value text not null,
  updated_at timestamptz not null default now()
);

create or replace function private.touch_app_state_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_app_state_updated_at on public.app_state;
create trigger trg_app_state_updated_at
  before insert or update on public.app_state
  for each row
  execute function private.touch_app_state_updated_at();

alter table public.app_state enable row level security;
alter table public.app_state force row level security;

revoke all on table public.app_state from public, anon;
revoke usage on schema public from anon;

grant usage on schema public to rapla_service;
grant select, insert, update, delete on table public.app_state to rapla_service;

drop policy if exists rapla_service_all on public.app_state;
create policy rapla_service_all
  on public.app_state
  for all
  to rapla_service
  using (true)
  with check (true);
