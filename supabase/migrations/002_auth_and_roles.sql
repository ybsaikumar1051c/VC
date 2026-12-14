-- =====================================================================
-- 002_auth_and_roles.sql
-- Roles, committee membership and permission helpers.
--
-- Permission codes (actions; every active member can VIEW festival data):
--   collections.create   record a Chandha collection (pending)
--   collections.verify   confirm money received -> ledger credit
--   donors.manage        add / edit donors
--   auctions.manage      create, close, cancel auctions
--   auctions.bid         record bids
--   expenses.create      submit an expense
--   expenses.approve     approve / reject expenses
--   expenses.pay         record payment of an approved expense -> ledger debit
--   transactions.reverse post reversal entries
--   reports.export       export PDF / CSV reports
--   members.manage       invite members, change roles
--   settings.manage      festival settings, role permissions
--   audit.view           read audit logs
--   *                    everything (admin)
-- =====================================================================

create table public.roles (
  code         text primary key check (code ~ '^[a-z_]+$'),
  name         text not null,
  description  text,
  permissions  text[] not null default '{}',
  is_system    boolean not null default true,
  updated_at   timestamptz not null default now()
);

create trigger roles_set_updated_at
  before update on public.roles
  for each row execute function public.set_updated_at();

insert into public.roles (code, name, description, permissions) values
  ('admin', 'Admin', 'Full control over the festival, members and settings', array['*']),
  ('treasurer', 'Treasurer', 'Verifies money received, approves and pays expenses',
    array['collections.create','collections.verify','donors.manage','auctions.manage','auctions.bid',
          'expenses.create','expenses.approve','expenses.pay','transactions.reverse','reports.export','audit.view']),
  ('member', 'Member', 'Records collections, bids and submits expenses',
    array['collections.create','donors.manage','auctions.bid','expenses.create']);

create table public.festival_members (
  id           uuid primary key default gen_random_uuid(),
  festival_id  uuid not null references public.festivals (id) on delete cascade,
  user_id      uuid not null references public.users (id) on delete cascade,
  role_code    text not null references public.roles (code),
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (festival_id, user_id)
);

create index festival_members_user_idx on public.festival_members (user_id);

create trigger festival_members_set_updated_at
  before update on public.festival_members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Permission helpers (security definer so they work inside RLS policies
-- without recursive policy evaluation)
-- ---------------------------------------------------------------------
create or replace function public.is_festival_member(p_festival uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.festival_members m
    where m.festival_id = p_festival and m.user_id = auth.uid() and m.is_active
  );
$$;

create or replace function public.has_permission(p_festival uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.festival_members m
    join public.roles r on r.code = m.role_code
    where m.festival_id = p_festival
      and m.user_id = auth.uid()
      and m.is_active
      and (p_permission = any (r.permissions) or '*' = any (r.permissions))
  );
$$;

create or replace function public.is_any_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.festival_members m
    where m.user_id = auth.uid() and m.is_active and m.role_code = 'admin'
  );
$$;

create or replace function public.require_permission(p_festival uuid, p_permission text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if not public.has_permission(p_festival, p_permission) then
    raise exception 'Permission denied: %', p_permission using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- create_festival: the first festival can be created by any signed-in user
-- (bootstrap) and they become its admin. After that only admins can create.
-- The opening balance is posted to the ledger, never stored as a total.
-- ---------------------------------------------------------------------
create or replace function public.create_festival(
  p_name                  text,
  p_year                  int,
  p_start_date            date,
  p_end_date              date,
  p_location              text default null,
  p_festival_date         date default null,
  p_opening_balance_paise bigint default 0,
  p_make_active           boolean default true
)
returns public.festivals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_festival public.festivals;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if exists (select 1 from public.festivals) and not public.is_any_admin() then
    raise exception 'Only admins can create festivals' using errcode = '42501';
  end if;
  if coalesce(p_opening_balance_paise, 0) < 0 then
    raise exception 'Opening balance cannot be negative';
  end if;

  if p_make_active then
    update public.festivals set is_active = false where is_active;
  end if;

  insert into public.festivals (name, year, location, festival_date, start_date, end_date, is_active, created_by)
  values (trim(p_name), p_year, p_location, p_festival_date, p_start_date, p_end_date, p_make_active, auth.uid())
  returning * into v_festival;

  insert into public.festival_members (festival_id, user_id, role_code)
  values (v_festival.id, auth.uid(), 'admin');

  perform public.seed_default_categories(v_festival.id);

  if coalesce(p_opening_balance_paise, 0) > 0 then
    perform public.post_ledger_entry(
      v_festival.id, 'credit', p_opening_balance_paise, 'opening', v_festival.id,
      'OPEN:' || v_festival.id, 'Opening balance carried forward', null
    );
  end if;

  return v_festival;
end;
$$;

create or replace function public.activate_festival(p_festival uuid)
returns public.festivals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_festival public.festivals;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  update public.festivals set is_active = false where is_active and id <> p_festival;
  update public.festivals set is_active = true where id = p_festival returning * into v_festival;
  return v_festival;
end;
$$;
