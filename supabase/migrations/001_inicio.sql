-- Ultra Build · 001 · Etapa 1 (Hoy)
-- Tablas personales con seguridad por fila y un único dueño.
-- Se puede volver a ejecutar: no borra datos.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------
-- Dueño único: la primera cuenta que entra queda como dueña.
-- Cualquier otra cuenta no puede leer ni escribir nada.
-- ---------------------------------------------------------------
create table if not exists private.app_owner (
  singleton  boolean primary key default true check (singleton),
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  claimed_at timestamptz not null default now()
);

create or replace function private.is_owner()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from private.app_owner o where o.user_id = (select auth.uid()));
$$;
revoke all on function private.is_owner() from public;
grant execute on function private.is_owner() to authenticated;

create or replace function public.claim_ownership()
returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    return false;
  end if;
  insert into private.app_owner (singleton, user_id) values (true, uid)
  on conflict (singleton) do nothing;
  return exists (select 1 from private.app_owner o where o.user_id = uid);
end;
$$;
revoke all on function public.claim_ownership() from public, anon;
grant execute on function public.claim_ownership() to authenticated;

-- ---------------------------------------------------------------
-- Columnas comunes: el servidor fija dueño, fechas y revisión.
-- Si un reintento trae el mismo contenido, la revisión no cambia.
-- ---------------------------------------------------------------
create or replace function private.touch_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.owner_id   := coalesce(new.owner_id, auth.uid());
    new.created_at := now();
    new.updated_at := now();
    new.revision   := 1;
    return new;
  end if;

  new.id         := old.id;
  new.owner_id   := old.owner_id;
  new.created_at := old.created_at;

  if (to_jsonb(new) - array['updated_at', 'revision']) = (to_jsonb(old) - array['updated_at', 'revision']) then
    new.updated_at := old.updated_at;
    new.revision   := old.revision;
  else
    new.updated_at := now();
    new.revision   := old.revision + 1;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key,
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nickname     text check (char_length(nickname) <= 40),
  tz           text not null default 'America/Asuncion',
  city         text check (char_length(city) <= 80),
  settings     jsonb not null default '{}'::jsonb,
  onboarded_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  revision     integer not null default 1,
  deleted_at   timestamptz,
  constraint profiles_owner_unique unique (owner_id),
  constraint profiles_id_is_owner check (id = owner_id)
);

create table if not exists public.days (
  id              uuid primary key,
  owner_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date      date not null,
  tz              text not null,
  woke_at         timestamptz,
  got_up_at       timestamptz,
  night_awake_min integer check (night_awake_min between 0 and 720),
  energy          smallint check (energy between 1 and 5),
  discomfort      text check (char_length(discomfort) <= 300),
  goals           jsonb not null default '{}'::jsonb,
  overrides       jsonb not null default '{}'::jsonb,
  note            text check (char_length(note) <= 2000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  revision        integer not null default 1,
  deleted_at      timestamptz
);
create unique index if not exists days_owner_date_unique
  on public.days (owner_id, local_date) where deleted_at is null;

create table if not exists public.sleep_segments (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date  date not null,
  kind        text not null default 'main' check (kind in ('main', 'nap')),
  start_at    timestamptz not null,
  end_at      timestamptz not null,
  source      text not null default 'manual',
  external_id text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  revision    integer not null default 1,
  deleted_at  timestamptz,
  constraint sleep_segments_order check (end_at > start_at),
  constraint sleep_segments_max check (end_at - start_at <= interval '20 hours')
);
create index if not exists sleep_segments_owner_date on public.sleep_segments (owner_id, local_date);
create unique index if not exists sleep_segments_external
  on public.sleep_segments (owner_id, source, external_id) where external_id is not null;

create table if not exists public.calendar_blocks (
  id                uuid primary key,
  owner_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 60),
  kind              text not null default 'other' check (kind in ('class', 'futsal', 'work', 'study', 'other')),
  weekdays          smallint[] not null default '{}',
  on_date           date,
  start_min         integer not null check (start_min between 0 and 1439),
  end_min           integer not null check (end_min between 1 and 1440),
  margin_before_min integer not null default 0 check (margin_before_min between 0 and 240),
  margin_after_min  integer not null default 0 check (margin_after_min between 0 and 240),
  skip_dates        date[] not null default '{}',
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  revision          integer not null default 1,
  deleted_at        timestamptz,
  constraint calendar_blocks_range check (end_min > start_min),
  constraint calendar_blocks_weekdays check (weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[])
);

create table if not exists public.drinks (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date  date not null,
  occurred_at timestamptz not null,
  tz          text not null,
  kind        text not null default 'water' check (kind in ('water', 'terere', 'other')),
  volume_ml   integer not null check (volume_ml > 0 and volume_ml <= 5000),
  container   text check (char_length(container) <= 40),
  note        text check (char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  revision    integer not null default 1,
  deleted_at  timestamptz
);
create index if not exists drinks_owner_date on public.drinks (owner_id, local_date);

create table if not exists public.foods (
  id            uuid primary key,
  owner_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  brand         text check (char_length(brand) <= 80),
  basis         text not null default '100g' check (basis in ('100g', 'portion')),
  portion_label text check (char_length(portion_label) <= 40),
  portion_g     numeric check (portion_g > 0),
  nutrients     jsonb not null default '{}'::jsonb,
  source        text not null default 'manual',
  favorite      boolean not null default false,
  version       integer not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  revision      integer not null default 1,
  deleted_at    timestamptz
);

create table if not exists public.meals (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  local_date  date not null,
  occurred_at timestamptz not null,
  tz          text not null,
  label       text not null check (label in ('desayuno', 'almuerzo', 'merienda', 'cena', 'colacion')),
  items       jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  note        text check (char_length(note) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  revision    integer not null default 1,
  deleted_at  timestamptz
);
create index if not exists meals_owner_date on public.meals (owner_id, local_date);

create table if not exists public.equipment_items (
  id         uuid primary key,
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type       text not null check (type in ('bar', 'plate', 'collar', 'dumbbell', 'backpack', 'pullup_bar', 'band', 'other')),
  label      text check (char_length(label) <= 60),
  mass_g     integer check (mass_g between 0 and 500000),
  quantity   integer not null default 1 check (quantity between 0 and 100),
  meta       jsonb not null default '{}'::jsonb,
  valid_from date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision   integer not null default 1,
  deleted_at timestamptz
);

create table if not exists public.measurements (
  id          uuid primary key,
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('weight', 'height', 'waist', 'arm')),
  value       numeric not null check (value > 0 and value < 1000),
  unit        text not null check (unit in ('kg', 'cm')),
  measured_at timestamptz not null,
  local_date  date not null,
  side        text check (side in ('left', 'right')),
  note        text check (char_length(note) <= 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  revision    integer not null default 1,
  deleted_at  timestamptz
);
create index if not exists measurements_owner_kind on public.measurements (owner_id, kind, measured_at);

-- ---------------------------------------------------------------
-- Seguridad por fila, revisión automática y permisos
-- ---------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'days', 'sleep_segments', 'calendar_blocks', 'drinks',
                           'foods', 'meals', 'equipment_items', 'measurements'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists owner_only on public.%I', t);
    execute format(
      'create policy owner_only on public.%I for all to authenticated
         using (owner_id = (select auth.uid()) and (select private.is_owner()))
         with check (owner_id = (select auth.uid()) and (select private.is_owner()))', t);
    execute format('drop trigger if exists touch_row on public.%I', t);
    execute format('create trigger touch_row before insert or update on public.%I
                      for each row execute function private.touch_row()', t);
    execute format('revoke all on table public.%I from anon, public', t);
    execute format('grant select, insert, update on table public.%I to authenticated', t);
    execute format('create index if not exists %I on public.%I (owner_id, updated_at)', t || '_sync_idx', t);
  end loop;
end
$$;

select 'Ultra Build: base lista' as resultado;
