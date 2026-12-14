-- =====================================================================
-- 004_auctions_and_bids.sql
-- Laddu auction lifecycle:
--   open --close_auction()--> closed --record_auction_payment()--> paid
--   open/closed --cancel_auction()--> cancelled
--   paid --reverse_transaction()--> reversed
-- =====================================================================

create table public.auctions (
  id                 uuid primary key default gen_random_uuid(),
  festival_id        uuid not null references public.festivals (id) on delete cascade,
  item_name          text not null default 'Ganesh Laddu' check (length(trim(item_name)) between 2 and 120),
  description        text,
  base_price_paise   bigint not null default 0 check (base_price_paise >= 0),
  auction_date       date not null default current_date,
  status             text not null default 'open'
                       check (status in ('open', 'closed', 'paid', 'cancelled', 'reversed')),
  winning_bid_id     uuid,
  payment_mode       text check (payment_mode is null or payment_mode in ('cash', 'upi', 'bank_transfer', 'cheque')),
  payment_reference  text,
  paid_at            timestamptz,
  reference          text not null unique
                       default 'AU-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  created_by         uuid references public.users (id) default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index auctions_festival_idx on public.auctions (festival_id, status);

create trigger auctions_set_updated_at
  before update on public.auctions
  for each row execute function public.set_updated_at();

create table public.auction_bids (
  id            uuid primary key default gen_random_uuid(),
  auction_id    uuid not null references public.auctions (id) on delete cascade,
  donor_id      uuid references public.donors (id) on delete set null,
  bidder_name   text not null check (length(trim(bidder_name)) between 1 and 120),
  bidder_phone  text,
  amount_paise  bigint not null check (amount_paise > 0 and amount_paise <= 100000000000),
  reference     text not null unique
                  default 'BID-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  created_by    uuid references public.users (id) default auth.uid(),
  created_at    timestamptz not null default now()
);

create index auction_bids_auction_idx on public.auction_bids (auction_id, amount_paise desc);

alter table public.auctions
  add constraint auctions_winning_bid_fk foreign key (winning_bid_id) references public.auction_bids (id);

-- Bids are only accepted on open auctions and must beat the current highest bid.
-- The auction row is locked so two concurrent bids cannot both "win".
create or replace function public.validate_auction_bid()
returns trigger
language plpgsql
security definer          -- needs FOR UPDATE on auctions, which API roles cannot do directly
set search_path = public
as $$
declare
  v_auction public.auctions;
  v_highest bigint;
begin
  select * into v_auction from public.auctions where id = new.auction_id for update;
  if not found then
    raise exception 'Auction not found';
  end if;
  if v_auction.status <> 'open' then
    raise exception 'Bids are closed for this auction (status: %)', v_auction.status;
  end if;
  if new.amount_paise < v_auction.base_price_paise then
    raise exception 'Bid must be at least the base price';
  end if;
  select max(amount_paise) into v_highest from public.auction_bids where auction_id = new.auction_id;
  if v_highest is not null and new.amount_paise <= v_highest then
    raise exception 'Bid must be higher than the current highest bid';
  end if;
  return new;
end;
$$;

create trigger auction_bids_validate
  before insert on public.auction_bids
  for each row execute function public.validate_auction_bid();

-- Bids are history: never edited or deleted.
create or replace function public.prevent_bid_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Auction bids are immutable';
end;
$$;

create trigger auction_bids_immutable
  before update or delete on public.auction_bids
  for each row
  when (pg_trigger_depth() = 0)
  execute function public.prevent_bid_mutation();
