-- =====================================================================
-- 003_collections_and_donors.sql
-- Chandha contributors and donation records.
-- A collection starts as 'pending'. Only verify_collection() (migration 006)
-- moves it to 'received' and posts exactly one ledger credit.
-- =====================================================================

create table public.donors (
  id           uuid primary key default gen_random_uuid(),
  festival_id  uuid not null references public.festivals (id) on delete cascade,
  full_name    text not null check (length(trim(full_name)) between 1 and 120),
  phone        text check (phone is null or phone ~ '^[0-9+ -]{6,20}$'),
  email        text,
  address      text,
  area         text,
  notes        text,
  created_by   uuid references public.users (id) default auth.uid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index donors_festival_idx on public.donors (festival_id);
create index donors_name_idx on public.donors (festival_id, lower(full_name));
create unique index donors_unique_phone on public.donors (festival_id, phone) where phone is not null;

create trigger donors_set_updated_at
  before update on public.donors
  for each row execute function public.set_updated_at();

create table public.collections (
  id                 uuid primary key default gen_random_uuid(),
  festival_id        uuid not null references public.festivals (id) on delete cascade,
  donor_id           uuid not null references public.donors (id) on delete restrict,
  amount_paise       bigint not null check (amount_paise > 0 and amount_paise <= 100000000000),
  payment_mode       text not null check (payment_mode in ('cash', 'upi', 'bank_transfer', 'cheque')),
  payment_reference  text,                       -- UPI txn id / cheque number
  status             text not null default 'pending'
                       check (status in ('pending', 'received', 'rejected', 'reversed')),
  -- Idempotency / human reference. Unique => a double submit cannot create a duplicate.
  reference          text not null unique
                       default 'CH-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  collected_by       uuid references public.users (id) default auth.uid(),
  collected_on       date not null default current_date,
  verified_by        uuid references public.users (id),
  verified_at        timestamptz,
  rejection_reason   text,
  notes              text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index collections_festival_status_idx on public.collections (festival_id, status);
create index collections_donor_idx on public.collections (donor_id);
create index collections_date_idx on public.collections (festival_id, collected_on);

create trigger collections_set_updated_at
  before update on public.collections
  for each row execute function public.set_updated_at();

-- A donor must belong to the same festival as the collection.
create or replace function public.check_collection_donor()
returns trigger
language plpgsql
as $$
begin
  if not exists (select 1 from public.donors d where d.id = new.donor_id and d.festival_id = new.festival_id) then
    raise exception 'Donor does not belong to this festival';
  end if;
  return new;
end;
$$;

create trigger collections_check_donor
  before insert or update of donor_id, festival_id on public.collections
  for each row execute function public.check_collection_donor();
