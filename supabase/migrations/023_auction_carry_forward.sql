-- =====================================================================
-- 023: An auction winner can pay later. "Carry forward" moves an unpaid
-- laddu to next year's festival with an interest rate the committee picks:
--   next year it appears as an unpaid (closed) auction for
--   winning bid + interest, so the normal "Record payment" works there.
--   If it is still unpaid, it can be carried forward again: the interest
--   is then charged on the new total (bid + earlier interest).
-- The money is income of the year it is actually paid in.
-- If next year's festival does not exist yet, the laddu waits and is
-- created there as soon as next year is started or linked.
-- =====================================================================

alter table public.auctions drop constraint if exists auctions_status_check;
alter table public.auctions add constraint auctions_status_check
  check (status in ('open', 'closed', 'paid', 'cancelled', 'reversed', 'carried_forward'));

alter table public.auctions
  add column if not exists carry_interest_pct      numeric(6,2) check (carry_interest_pct is null or carry_interest_pct between 0 and 100),
  add column if not exists carried_from_auction_id uuid unique references public.auctions (id),
  add column if not exists carried_principal_paise bigint check (carried_principal_paise is null or carried_principal_paise > 0),
  add column if not exists carried_interest_paise  bigint check (carried_interest_paise is null or carried_interest_paise >= 0);

-- Create the carried laddu in p_target (next year) for an auction marked carried_forward.
create or replace function public.create_carried_auction(p_parent uuid, p_target uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent public.auctions;
  v_bid    public.auction_bids;
  v_from   public.festivals;
  v_to     public.festivals;
  v_int    bigint;
  v_due    bigint;
  v_new    uuid;
  v_bid_id uuid;
  v_donor  uuid;
begin
  select * into v_parent from public.auctions where id = p_parent for update;
  if v_parent.status <> 'carried_forward' then
    return null;
  end if;
  if exists (select 1 from public.auctions where carried_from_auction_id = p_parent) then
    return (select id from public.auctions where carried_from_auction_id = p_parent);
  end if;
  select * into v_bid  from public.auction_bids where id = v_parent.winning_bid_id;
  select * into v_from from public.festivals where id = v_parent.festival_id;
  select * into v_to   from public.festivals where id = p_target;

  v_int := round(v_bid.amount_paise * coalesce(v_parent.carry_interest_pct, 0) / 100.0);
  v_due := v_bid.amount_paise + v_int;

  -- The donor list of the new year links each donor to last year's record.
  if v_bid.donor_id is not null then
    select id into v_donor from public.donors where festival_id = p_target and previous_donor_id = v_bid.donor_id limit 1;
  end if;

  insert into public.auctions (festival_id, item_name, description, base_price_paise, auction_date, status,
                               carried_from_auction_id, carried_principal_paise, carried_interest_paise)
  values (p_target, v_parent.item_name,
          'Carried forward from ' || v_from.name || ': ₹' || trim(to_char(v_bid.amount_paise / 100.0, 'FM999,999,999,990.##'), '.')
            || ' + ' || trim(to_char(coalesce(v_parent.carry_interest_pct, 0), 'FM990.##'), '.') || '% interest',
          0, v_to.start_date, 'open', p_parent, v_bid.amount_paise, v_int)
  returning id into v_new;

  insert into public.auction_bids (auction_id, donor_id, bidder_name, bidder_phone, amount_paise)
  values (v_new, v_donor, v_bid.bidder_name, v_bid.bidder_phone, v_due)
  returning id into v_bid_id;

  update public.auctions set status = 'closed', winning_bid_id = v_bid_id where id = v_new;
  return v_new;
end;
$$;

-- Winner will pay next year, with interest.
create or replace function public.carry_forward_auction(p_auction uuid, p_interest_pct numeric)
returns public.auctions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auction public.auctions;
  v_next    uuid;
begin
  select * into v_auction from public.auctions where id = p_auction for update;
  if not found then
    raise exception 'Auction not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_auction.festival_id, 'auctions.manage');
  if v_auction.status <> 'closed' or v_auction.winning_bid_id is null then
    raise exception 'Only a closed, unpaid auction can be carried forward (current: %)', v_auction.status;
  end if;
  if p_interest_pct is null or p_interest_pct < 0 or p_interest_pct > 100 then
    raise exception 'Interest must be between 0 and 100 percent';
  end if;

  update public.auctions set status = 'carried_forward', carry_interest_pct = round(p_interest_pct, 2)
   where id = p_auction returning * into v_auction;

  select id into v_next from public.festivals where previous_festival_id = v_auction.festival_id
   order by start_date limit 1;
  if v_next is not null then
    perform public.create_carried_auction(p_auction, v_next);
  end if;
  return v_auction;
end;
$$;

-- Undo a carry forward made by mistake, while next year's laddu is still unpaid.
create or replace function public.undo_carry_forward(p_auction uuid)
returns public.auctions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auction public.auctions;
  v_child   public.auctions;
begin
  select * into v_auction from public.auctions where id = p_auction for update;
  if not found then
    raise exception 'Auction not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_auction.festival_id, 'auctions.manage');
  if v_auction.status <> 'carried_forward' then
    raise exception 'This auction was not carried forward.';
  end if;
  select * into v_child from public.auctions where carried_from_auction_id = p_auction for update;
  if found then
    if v_child.status <> 'closed' then
      raise exception 'Next year''s laddu is already %, so this cannot be undone.', v_child.status;
    end if;
    update public.auctions set status = 'cancelled' where id = v_child.id;
  end if;
  update public.auctions set status = 'closed', carry_interest_pct = null
   where id = p_auction returning * into v_auction;
  return v_auction;
end;
$$;

-- When next year is started or linked, bring the waiting laddus in.
create or replace function public.bring_carried_auctions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if new.previous_festival_id is null or new.previous_festival_id is not distinct from old.previous_festival_id then
    return new;
  end if;
  for r in select a.id from public.auctions a
            where a.festival_id = new.previous_festival_id and a.status = 'carried_forward'
              and not exists (select 1 from public.auctions c where c.carried_from_auction_id = a.id)
  loop
    perform public.create_carried_auction(r.id, new.id);
  end loop;
  return new;
end;
$$;

drop trigger if exists festivals_bring_carried_auctions on public.festivals;
create trigger festivals_bring_carried_auctions
  after update of previous_festival_id on public.festivals
  for each row execute function public.bring_carried_auctions();

revoke all on function public.create_carried_auction(uuid, uuid) from public, anon, authenticated;
revoke all on function public.bring_carried_auctions() from public, anon, authenticated;
revoke all on function public.carry_forward_auction(uuid, numeric), public.undo_carry_forward(uuid) from public, anon;
grant execute on function public.carry_forward_auction(uuid, numeric), public.undo_carry_forward(uuid) to authenticated;

-- Winner lists: a carried laddu still counts as won in its own year, once.
create or replace function public.donor_history(p_donor uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_donor  public.donors;
  v_series uuid;
  v_years  jsonb;
begin
  select * into v_donor from public.donors where id = p_donor;
  if v_donor.id is null or not public.is_festival_member(v_donor.festival_id) then
    raise exception 'Donor not found' using errcode = 'P0002';
  end if;
  select series_id into v_series from public.festivals where id = v_donor.festival_id;

  with recursive linked(id) as (
    select d.id from public.donors d join public.festivals f on f.id = d.festival_id
     where f.series_id = v_series
       and (d.id = p_donor or (v_donor.phone is not null and d.phone = v_donor.phone))
    union
    select n.id
      from linked l
      join public.donors x on x.id = l.id
      join public.donors n on n.previous_donor_id = x.id or n.id = x.previous_donor_id
  ), recs as (
    select distinct on (d.festival_id) d.*, f.name as festival_name, f.year, f.start_date
      from public.donors d
      join public.festivals f on f.id = d.festival_id
     where d.id in (select id from linked) and f.series_id = v_series
     order by d.festival_id, (d.id = p_donor) desc, d.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'festival_id', r.festival_id, 'festival_name', r.festival_name, 'year', r.year,
           'donor_id', r.id, 'is_current', r.festival_id = v_donor.festival_id,
           'chandha_paise', coalesce((select sum(c.amount_paise) from public.collections c
                                       where c.donor_id = r.id and c.status = 'received'), 0),
           'gifts', coalesce((select jsonb_agg(jsonb_build_object(
                       'id', c.id, 'amount_paise', c.amount_paise, 'payment_mode', c.payment_mode,
                       'collected_on', c.collected_on, 'status', c.status, 'reference', c.reference)
                       order by c.collected_on desc)
                     from public.collections c where c.donor_id = r.id), '[]'::jsonb),
           'auctions_won', coalesce((select jsonb_agg(jsonb_build_object(
                       'auction_id', a.id, 'item_name', a.item_name, 'amount_paise', b.amount_paise,
                       'status', a.status, 'auction_date', a.auction_date)
                       order by a.auction_date)
                     from public.auctions a
                     join public.auction_bids b on b.id = a.winning_bid_id
                    where a.festival_id = r.festival_id and a.status in ('closed', 'paid', 'carried_forward') and a.carried_from_auction_id is null
                      and public.bid_is_donor(b, r.id, r.festival_id, r.phone, r.full_name)), '[]'::jsonb),
           'bid_count', (select count(*) from public.auction_bids b
                          join public.auctions a on a.id = b.auction_id
                         where a.festival_id = r.festival_id
                           and public.bid_is_donor(b, r.id, r.festival_id, r.phone, r.full_name)),
           'sponsorships', coalesce((select jsonb_agg(jsonb_build_object(
                       'id', s.id, 'item', s.item, 'kind', s.kind, 'value_paise', s.value_paise, 'status', s.status)
                       order by s.created_at)
                     from public.sponsorships s
                    where s.festival_id = r.festival_id and s.status <> 'cancelled'
                      and (s.donor_id = r.id or (s.donor_id is null and r.phone is not null and s.sponsor_phone = r.phone))), '[]'::jsonb)
         ) order by r.start_date desc), '[]'::jsonb)
    into v_years
    from recs r;

  return jsonb_build_object('donor', to_jsonb(v_donor), 'years', v_years);
end;
$$;

create or replace function public.festival_comparison(p_festival uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_festival_member(p_festival) then
    raise exception 'Not a member of this festival' using errcode = '42501';
  end if;

  with cur as (
    select * from public.festivals where id = p_festival
  ), s as (
    select f.* from public.festivals f, cur
     where f.series_id = cur.series_id and f.start_date <= cur.start_date
     order by f.start_date desc
     limit 10
  ), t as (
    select t.festival_id,
           coalesce(o.source_type, t.source_type) as origin,
           case t.direction when 'credit' then t.amount_paise else -t.amount_paise end as signed
      from public.transactions t
      left join public.transactions o on o.id = t.reversal_of
     where t.festival_id in (select id from s)
  ), totals as (
    select festival_id,
           coalesce(sum(signed) filter (where origin = 'opening'), 0)    as opening,
           coalesce(sum(signed) filter (where origin = 'collection'), 0) as chandha,
           coalesce(sum(signed) filter (where origin = 'auction'), 0)    as auctions,
           coalesce(-sum(signed) filter (where origin = 'expense'), 0)   as expenses,
           coalesce(sum(signed), 0)                                      as balance
      from t group by festival_id
  ), givers as (
    select d.festival_id,
           count(*) as givers,
           count(*) filter (where exists (
             select 1 from public.collections pc
              where pc.donor_id = d.previous_donor_id and pc.status = 'received')) as returning_givers,
           sum(g.cnt) as gifts
      from public.donors d
      join lateral (select count(*) as cnt from public.collections c
                     where c.donor_id = d.id and c.status = 'received') g on g.cnt > 0
     where d.festival_id in (select id from s)
     group by d.festival_id
  ), cats as (
    select e.festival_id, jsonb_object_agg(ec.name, e.paid) as by_category
      from (select festival_id, category_id, sum(amount_paise) as paid
              from public.expenses where status = 'paid' and festival_id in (select id from s)
             group by festival_id, category_id) e
      join public.expense_categories ec on ec.id = e.category_id
     group by e.festival_id
  ), winners as (
    select a.festival_id,
           jsonb_agg(jsonb_build_object(
             'auction_id', a.id, 'item_name', a.item_name, 'winner_name', b.bidder_name,
             'donor_id', b.donor_id, 'amount_paise', b.amount_paise, 'status', a.status,
             'auction_date', a.auction_date) order by b.amount_paise desc) as list
      from public.auctions a
      join public.auction_bids b on b.id = a.winning_bid_id
     where a.festival_id in (select id from s) and a.status in ('closed', 'paid', 'carried_forward') and a.carried_from_auction_id is null
     group by a.festival_id
  ), sponsors as (
    select sp.festival_id,
           count(*) as cnt,
           coalesce(sum(sp.value_paise), 0) as value_paise,
           jsonb_agg(jsonb_build_object('sponsor_name', sp.sponsor_name, 'item', sp.item, 'status', sp.status, 'kind', sp.kind)
                     order by sp.value_paise desc nulls last, sp.created_at) as list
      from public.sponsorships sp
     where sp.festival_id in (select id from s) and sp.status <> 'cancelled'
     group by sp.festival_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'festival_id', s.id, 'name', s.name, 'year', s.year,
           'start_date', s.start_date, 'end_date', s.end_date, 'festival_date', s.festival_date,
           'is_current', s.id = p_festival, 'is_active', s.is_active,
           'opening_paise', coalesce(tt.opening, 0),
           'collections_paise', coalesce(tt.chandha, 0),
           'auctions_paise', coalesce(tt.auctions, 0),
           'expenses_paise', coalesce(tt.expenses, 0),
           'balance_paise', coalesce(tt.balance, 0),
           'donor_count', (select count(*) from public.donors d where d.festival_id = s.id),
           'giver_count', coalesce(g.givers, 0),
           'returning_givers', coalesce(g.returning_givers, 0),
           'gift_count', coalesce(g.gifts, 0),
           'by_category', coalesce(c.by_category, '{}'::jsonb),
           'winners', coalesce(w.list, '[]'::jsonb),
           'sponsor_count', coalesce(sp.cnt, 0),
           'sponsorship_paise', coalesce(sp.value_paise, 0),
           'sponsors', coalesce(sp.list, '[]'::jsonb)
         ) order by s.start_date), '[]'::jsonb)
    into v_result
    from s
    left join totals tt on tt.festival_id = s.id
    left join givers g on g.festival_id = s.id
    left join cats c on c.festival_id = s.id
    left join winners w on w.festival_id = s.id
    left join sponsors sp on sp.festival_id = s.id;

  return v_result;
end;
$$;

notify pgrst, 'reload schema';
