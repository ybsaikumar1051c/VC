-- =====================================================================
-- 012: Festival years, events & reminders, sponsors, donor history
--   * festival_events: poojas, processions, meetings ... with a reminder
--     window (remind_days_before). Carried to next year with the dates shifted.
--   * sponsorships: who sponsors what (idol, prasadam, lighting ...), cash
--     or in kind. Not money in the ledger: cash sponsorships are recorded
--     as Chandha so the ledger stays the single source of truth.
--   * start_next_festival() also carries events and sponsors forward.
--   * add_previous_festival(): add an earlier year (e.g. to type in 2024).
--   * carry_forward_balance(): post last year's closing balance as this
--     year's opening balance when the years were linked later.
--   * donor_history(): one donor across every year: Chandha, laddu wins,
--     bids and sponsorships.
--   * festival_comparison() now covers up to 10 years and adds laddu
--     winners and sponsors per year.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Events & reminders
-- ---------------------------------------------------------------------
create table public.festival_events (
  id                 uuid primary key default gen_random_uuid(),
  festival_id        uuid not null references public.festivals (id) on delete cascade,
  title              text not null check (length(trim(title)) between 2 and 120),
  kind               text not null default 'other'
                       check (kind in ('pooja', 'procession', 'auction', 'meeting', 'immersion', 'cultural', 'collection', 'other')),
  event_date         date not null,
  start_time         time,
  location           text,
  notes              text,
  remind_days_before int  not null default 1 check (remind_days_before between 0 and 60),
  status             text not null default 'scheduled' check (status in ('scheduled', 'done', 'cancelled')),
  carried_from       uuid references public.festival_events (id) on delete set null,
  created_by         uuid references public.users (id) default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index festival_events_date_idx on public.festival_events (festival_id, event_date);

create trigger festival_events_set_updated_at
  before update on public.festival_events
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Sponsors
-- ---------------------------------------------------------------------
create table public.sponsorships (
  id            uuid primary key default gen_random_uuid(),
  festival_id   uuid not null references public.festivals (id) on delete cascade,
  donor_id      uuid references public.donors (id) on delete set null,
  sponsor_name  text not null check (length(trim(sponsor_name)) between 1 and 120),
  sponsor_phone text check (sponsor_phone is null or sponsor_phone ~ '^[0-9+ -]{6,20}$'),
  item          text not null check (length(trim(item)) between 2 and 120),
  kind          text not null default 'in_kind' check (kind in ('cash', 'in_kind')),
  value_paise   bigint check (value_paise is null or (value_paise >= 0 and value_paise <= 100000000000)),
  status        text not null default 'pledged' check (status in ('pledged', 'fulfilled', 'cancelled')),
  notes         text,
  carried_from  uuid references public.sponsorships (id) on delete set null,
  created_by    uuid references public.users (id) default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index sponsorships_festival_idx on public.sponsorships (festival_id, status);
create index sponsorships_donor_idx on public.sponsorships (donor_id);

create trigger sponsorships_set_updated_at
  before update on public.sponsorships
  for each row execute function public.set_updated_at();

-- A sponsor's donor must belong to the same festival.
create or replace function public.check_sponsorship_donor()
returns trigger
language plpgsql
as $$
begin
  if new.donor_id is not null and not exists (
    select 1 from public.donors where id = new.donor_id and festival_id = new.festival_id
  ) then
    raise exception 'Donor does not belong to this festival';
  end if;
  return new;
end;
$$;

create trigger sponsorships_check_donor
  before insert or update of donor_id, festival_id on public.sponsorships
  for each row execute function public.check_sponsorship_donor();

-- Audit + RLS ----------------------------------------------------------
create trigger festival_events_audit after insert or update or delete on public.festival_events
  for each row execute function public.audit_trigger();
create trigger sponsorships_audit after insert or update or delete on public.sponsorships
  for each row execute function public.audit_trigger();

alter table public.festival_events enable row level security;
alter table public.sponsorships    enable row level security;

create policy events_select on public.festival_events for select to authenticated
  using (public.is_festival_member(festival_id));
create policy events_insert on public.festival_events for insert to authenticated
  with check (public.has_permission(festival_id, 'settings.manage'));
create policy events_update on public.festival_events for update to authenticated
  using (public.has_permission(festival_id, 'settings.manage'))
  with check (public.has_permission(festival_id, 'settings.manage'));

create policy sponsorships_select on public.sponsorships for select to authenticated
  using (public.is_festival_member(festival_id));
create policy sponsorships_insert on public.sponsorships for insert to authenticated
  with check (public.has_permission(festival_id, 'donors.manage'));
create policy sponsorships_update on public.sponsorships for update to authenticated
  using (public.has_permission(festival_id, 'donors.manage'))
  with check (public.has_permission(festival_id, 'donors.manage'));

revoke all on public.festival_events, public.sponsorships from public, anon;
grant select, insert, update on public.festival_events, public.sponsorships to authenticated;

-- ---------------------------------------------------------------------
-- Next year also carries events (dates shifted) and sponsors (as pledged).
-- ---------------------------------------------------------------------
drop function public.start_next_festival(uuid, text, int, date, date, text, date, boolean, boolean, boolean, boolean, boolean);

create or replace function public.start_next_festival(
  p_from            uuid,
  p_name            text,
  p_year            int,
  p_start_date      date,
  p_end_date        date,
  p_location        text default null,
  p_festival_date   date default null,
  p_carry_balance   boolean default true,
  p_copy_donors     boolean default true,
  p_copy_members    boolean default true,
  p_copy_categories boolean default true,
  p_make_active     boolean default true,
  p_copy_events     boolean default true,
  p_copy_sponsors   boolean default true
)
returns public.festivals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from    public.festivals;
  v_new     public.festivals;
  v_balance bigint := 0;
  v_shift   int;
begin
  perform public.require_permission(p_from, 'settings.manage');
  select * into v_from from public.festivals where id = p_from;
  if p_start_date <= v_from.start_date then
    raise exception 'The new festival must start after % (%).', v_from.name, v_from.start_date;
  end if;

  if p_carry_balance then
    select greatest(balance_paise, 0) into v_balance from public.festival_balances where festival_id = p_from;
  end if;

  v_new := public.create_festival(p_name, p_year, p_start_date, p_end_date, p_location, p_festival_date, 0, p_make_active);

  update public.festivals
     set series_id = v_from.series_id, previous_festival_id = v_from.id
   where id = v_new.id
  returning * into v_new;

  if coalesce(v_balance, 0) > 0 then
    perform public.post_ledger_entry(
      v_new.id, 'credit', v_balance, 'opening', v_new.id,
      'OPEN:' || v_new.id, 'Closing balance carried forward from ' || v_from.name, null
    );
  end if;

  if p_copy_members then
    insert into public.festival_members (festival_id, user_id, role_code)
    select v_new.id, m.user_id, m.role_code
      from public.festival_members m
     where m.festival_id = p_from and m.is_active and m.user_id <> auth.uid()
    on conflict do nothing;
  end if;

  if p_copy_categories then
    update public.expense_categories n
       set budget_paise = o.budget_paise, color = o.color
      from public.expense_categories o
     where n.festival_id = v_new.id and o.festival_id = p_from and lower(o.name) = lower(n.name);

    insert into public.expense_categories (festival_id, name, color, budget_paise)
    select v_new.id, o.name, o.color, o.budget_paise
      from public.expense_categories o
     where o.festival_id = p_from
       and not exists (select 1 from public.expense_categories n
                        where n.festival_id = v_new.id and lower(n.name) = lower(o.name));
  end if;

  if p_copy_donors then
    insert into public.donors (festival_id, full_name, phone, email, address, area, notes, previous_donor_id, created_by)
    select v_new.id, d.full_name, d.phone, d.email, d.address, d.area, d.notes, d.id, auth.uid()
      from public.donors d
     where d.festival_id = p_from;
  end if;

  -- Same events next year, shifted by the gap between the two periods.
  if p_copy_events then
    v_shift := coalesce(p_festival_date - v_from.festival_date, p_start_date - v_from.start_date);
    insert into public.festival_events (festival_id, title, kind, event_date, start_time, location, notes, remind_days_before, carried_from, created_by)
    select v_new.id, e.title, e.kind, e.event_date + v_shift, e.start_time, e.location, e.notes, e.remind_days_before, e.id, auth.uid()
      from public.festival_events e
     where e.festival_id = p_from and e.status <> 'cancelled';
  end if;

  -- Sponsors usually sponsor the same thing again: carry them as "pledged" to confirm.
  if p_copy_sponsors then
    insert into public.sponsorships (festival_id, donor_id, sponsor_name, sponsor_phone, item, kind, value_paise, status, notes, carried_from, created_by)
    select v_new.id, nd.id, s.sponsor_name, s.sponsor_phone, s.item, s.kind, s.value_paise, 'pledged', s.notes, s.id, auth.uid()
      from public.sponsorships s
      left join public.donors nd on nd.festival_id = v_new.id and nd.previous_donor_id = s.donor_id and s.donor_id is not null
     where s.festival_id = p_from and s.status <> 'cancelled';
  end if;

  return v_new;
end;
$$;

-- ---------------------------------------------------------------------
-- Add an earlier year to a festival's history (e.g. to type in 2024's
-- records). Donors can be copied back so their amounts can be entered;
-- this year's donors are linked to those copies.
-- ---------------------------------------------------------------------
create or replace function public.add_previous_festival(
  p_before        uuid,
  p_name          text,
  p_year          int,
  p_start_date    date,
  p_end_date      date,
  p_location      text default null,
  p_festival_date date default null,
  p_copy_donors   boolean default true
)
returns public.festivals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before public.festivals;
  v_new    public.festivals;
  r        public.donors;
  v_id     uuid;
begin
  perform public.require_permission(p_before, 'settings.manage');
  select * into v_before from public.festivals where id = p_before;
  if v_before.previous_festival_id is not null then
    raise exception '% already has a previous year. Add the earlier year from the oldest year instead.', v_before.name;
  end if;
  if p_start_date >= v_before.start_date then
    raise exception 'The earlier year must start before % (%).', v_before.name, v_before.start_date;
  end if;

  v_new := public.create_festival(p_name, p_year, p_start_date, p_end_date, p_location, p_festival_date, 0, false);
  update public.festivals set series_id = v_before.series_id where id = v_new.id returning * into v_new;
  update public.festivals set previous_festival_id = v_new.id where id = p_before;

  insert into public.festival_members (festival_id, user_id, role_code)
  select v_new.id, m.user_id, m.role_code
    from public.festival_members m
   where m.festival_id = p_before and m.is_active and m.user_id <> auth.uid()
  on conflict do nothing;

  update public.expense_categories n
     set budget_paise = o.budget_paise, color = o.color
    from public.expense_categories o
   where n.festival_id = v_new.id and o.festival_id = p_before and lower(o.name) = lower(n.name);

  if p_copy_donors then
    for r in select * from public.donors where festival_id = p_before order by full_name loop
      insert into public.donors (festival_id, full_name, phone, email, address, area, notes, created_by)
      values (v_new.id, r.full_name, r.phone, r.email, r.address, r.area, r.notes, auth.uid())
      returning id into v_id;
      update public.donors set previous_donor_id = v_id where id = r.id and previous_donor_id is null;
    end loop;
  end if;

  return v_new;
end;
$$;

-- ---------------------------------------------------------------------
-- Bring last year's closing balance into this year (once).
-- ---------------------------------------------------------------------
create or replace function public.carry_forward_balance(p_festival uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur     public.festivals;
  v_prev    public.festivals;
  v_balance bigint;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  select * into v_cur from public.festivals where id = p_festival;
  if v_cur.previous_festival_id is null then
    raise exception 'Link the previous year first.';
  end if;
  if exists (select 1 from public.transactions where festival_id = p_festival and source_type = 'opening') then
    raise exception 'This festival already has an opening balance.';
  end if;
  select * into v_prev from public.festivals where id = v_cur.previous_festival_id;
  select greatest(balance_paise, 0) into v_balance from public.festival_balances where festival_id = v_prev.id;
  if coalesce(v_balance, 0) = 0 then
    raise exception '% closed with no balance to carry forward.', v_prev.name;
  end if;

  perform public.post_ledger_entry(
    p_festival, 'credit', v_balance, 'opening', p_festival,
    'OPEN:' || p_festival, 'Closing balance carried forward from ' || v_prev.name, null
  );
  return v_balance;
end;
$$;

-- ---------------------------------------------------------------------
-- Is this bid by this donor? The bid names the donor, or has their phone,
-- or has their exact name and a phone that belongs to no other donor.
-- ---------------------------------------------------------------------
create or replace function public.bid_is_donor(p_bid public.auction_bids, p_donor uuid, p_festival uuid, p_phone text, p_name text)
returns boolean
language sql
stable
set search_path = public
as $$
  select case
    when p_bid.donor_id is not null then p_bid.donor_id = p_donor
    when p_phone is not null and p_bid.bidder_phone = p_phone then true
    when lower(trim(p_bid.bidder_name)) <> lower(trim(p_name)) then false
    else p_bid.bidder_phone is null or not exists (
      select 1 from public.donors o
       where o.festival_id = p_festival and o.phone = p_bid.bidder_phone and o.id <> p_donor)
  end;
$$;

-- ---------------------------------------------------------------------
-- One donor across all years of the festival.
-- Records are linked by previous_donor_id (either direction) and by phone.
-- Laddu wins and bids are matched with bid_is_donor().
-- ---------------------------------------------------------------------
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
                    where a.festival_id = r.festival_id and a.status in ('closed', 'paid')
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

-- ---------------------------------------------------------------------
-- Year-over-year comparison: up to 10 years, with laddu winners and sponsors.
-- ---------------------------------------------------------------------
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
     where a.festival_id in (select id from s) and a.status in ('closed', 'paid')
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

revoke execute on function
  public.start_next_festival(uuid, text, int, date, date, text, date, boolean, boolean, boolean, boolean, boolean, boolean, boolean),
  public.add_previous_festival(uuid, text, int, date, date, text, date, boolean),
  public.carry_forward_balance(uuid),
  public.donor_history(uuid)
from public, anon;
grant execute on function
  public.start_next_festival(uuid, text, int, date, date, text, date, boolean, boolean, boolean, boolean, boolean, boolean, boolean),
  public.add_previous_festival(uuid, text, int, date, date, text, date, boolean),
  public.carry_forward_balance(uuid),
  public.donor_history(uuid)
to authenticated;
revoke execute on function public.check_sponsorship_donor() from public, anon, authenticated;
revoke execute on function public.bid_is_donor(public.auction_bids, uuid, uuid, text, text) from public, anon, authenticated;
