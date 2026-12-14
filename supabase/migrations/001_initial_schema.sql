-- =====================================================================
-- 001_initial_schema.sql
-- Core extensions, shared helpers, user profiles and festivals.
-- Money is ALWAYS stored as integer paise (bigint). Never use float/numeric
-- for amounts in this database.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- users: application profile linked 1:1 with auth.users
-- ---------------------------------------------------------------------
create table public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  full_name   text not null default '',
  phone       text,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger users_set_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- Create a profile row automatically whenever a Supabase Auth user is created.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email, full_name, phone)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, ''), '@', 1)),
    new.phone
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ---------------------------------------------------------------------
-- festivals: one row per festival / financial period
-- ---------------------------------------------------------------------
create table public.festivals (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(trim(name)) between 2 and 120),
  year           int  not null check (year between 2000 and 2100),
  location       text,
  festival_date  date,
  start_date     date not null,               -- financial period start
  end_date       date not null,               -- financial period end
  currency       text not null default 'INR' check (currency = 'INR'),
  is_active      boolean not null default false,
  created_by     uuid references public.users (id) default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint festivals_period_valid check (end_date >= start_date)
);

-- At most one festival can be the "active" one at a time.
create unique index festivals_single_active on public.festivals ((is_active)) where is_active;

create trigger festivals_set_updated_at
  before update on public.festivals
  for each row execute function public.set_updated_at();
