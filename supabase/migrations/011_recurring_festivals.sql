-- =====================================================================
-- 011: Recurring festivals
-- The same festival happens every year with mostly the same donors and
-- committee. Each year stays a separate festival with its own ledger, but:
--   * festivals of the same event share a series_id and link to the
--     previous year (previous_festival_id);
--   * a donor copied into next year links to last year's record
--     (previous_donor_id), so "gave last year" and comparisons work;
--   * start_next_festival() creates next year from this year in one step;
--   * festival_comparison() returns year-over-year totals for reports;
--   * donor_summaries gives per-donor totals for this year and last year.
-- =====================================================================

alter table public.festivals
  add column series_id            uuid,
  add column previous_festival_id uuid references public.festivals (id) on delete set null;

update public.festivals set series_id = id where series_id is null;
alter table public.festivals alter column series_id set not null;
create index festivals_series_idx on public.festivals (series_id, start_date);

alter table public.festivals add constraint festivals_previous_not_self check (previous_festival_id is distinct from id);

-- A festival without a series starts its own.
create or replace function public.set_festival_series()
returns trigger
language plpgsql
as $$
begin
  new.series_id := coalesce(new.series_id, new.id);
  return new;
end;
$$;

create trigger festivals_set_series
  before insert on public.festivals
  for each row execute function public.set_festival_series();

alter table public.donors
  add column previous_donor_id uuid references public.donors (id) on delete set null;
create index donors_previous_idx on public.donors (previous_donor_id);

-- ---------------------------------------------------------------------
-- Start next year's festival from an existing one
-- ---------------------------------------------------------------------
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
  p_make_active     boolean default true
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

  return v_new;
end;
$$;

-- ---------------------------------------------------------------------
-- Link an existing festival to the previous year (for years created
-- separately). Donors are matched by phone, or by name when there is no phone.
-- ---------------------------------------------------------------------
create or replace function public.link_previous_festival(p_festival uuid, p_previous uuid)
returns public.festivals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur  public.festivals;
  v_prev public.festivals;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  perform public.require_permission(p_previous, 'settings.manage');
  select * into v_cur from public.festivals where id = p_festival;
  select * into v_prev from public.festivals where id = p_previous;
  if v_prev.start_date >= v_cur.start_date then
    raise exception 'The previous festival must start before this one.';
  end if;

  -- Move this festival (and any years already after it) into the previous year's series.
  update public.festivals set series_id = v_prev.series_id where series_id = v_cur.series_id;
  update public.festivals set previous_festival_id = v_prev.id where id = v_cur.id returning * into v_cur;

  update public.donors d
     set previous_donor_id = p.id
    from public.donors p
   where d.festival_id = p_festival and p.festival_id = p_previous
     and d.previous_donor_id is null
     and ((d.phone is not null and d.phone = p.phone)
          or (d.phone is null and p.phone is null and lower(trim(d.full_name)) = lower(trim(p.full_name))));

  return v_cur;
end;
$$;

-- ---------------------------------------------------------------------
-- Per-donor totals for this year and last year. Rows are limited to the
-- caller's festivals; last year's amounts are shown even to members who
-- joined the committee this year.
-- ---------------------------------------------------------------------
create view public.donor_summaries with (security_barrier = true) as
select d.id, d.festival_id, d.full_name, d.phone, d.email, d.address, d.area, d.notes,
       d.previous_donor_id, d.created_by, d.created_at, d.updated_at,
       coalesce(c.total, 0)      as total_paise,
       coalesce(c.cnt, 0)::int   as collection_count,
       c.last_on                 as last_collected_on,
       coalesce(c.cnt, 0) > 0    as has_given,
       p.total                   as previous_total_paise,
       (d.previous_donor_id is not null) as carried_over
  from public.donors d
  left join lateral (
    select sum(amount_paise) as total, count(*) as cnt, max(collected_on) as last_on
      from public.collections where donor_id = d.id and status = 'received'
  ) c on true
  left join lateral (
    select sum(amount_paise) as total
      from public.collections where donor_id = d.previous_donor_id and status = 'received'
  ) p on d.previous_donor_id is not null
 where public.is_festival_member(d.festival_id);

revoke all on public.donor_summaries from public, anon;
grant select on public.donor_summaries to authenticated;

-- ---------------------------------------------------------------------
-- Year-over-year comparison for the festival's series (up to 5 years,
-- ending with this one).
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
     limit 5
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
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'festival_id', s.id, 'name', s.name, 'year', s.year,
           'start_date', s.start_date, 'end_date', s.end_date,
           'is_current', s.id = p_festival,
           'opening_paise', coalesce(tt.opening, 0),
           'collections_paise', coalesce(tt.chandha, 0),
           'auctions_paise', coalesce(tt.auctions, 0),
           'expenses_paise', coalesce(tt.expenses, 0),
           'balance_paise', coalesce(tt.balance, 0),
           'donor_count', (select count(*) from public.donors d where d.festival_id = s.id),
           'giver_count', coalesce(g.givers, 0),
           'returning_givers', coalesce(g.returning_givers, 0),
           'gift_count', coalesce(g.gifts, 0),
           'by_category', coalesce(c.by_category, '{}'::jsonb)
         ) order by s.start_date), '[]'::jsonb)
    into v_result
    from s
    left join totals tt on tt.festival_id = s.id
    left join givers g on g.festival_id = s.id
    left join cats c on c.festival_id = s.id;

  return v_result;
end;
$$;

revoke execute on function
  public.start_next_festival(uuid, text, int, date, date, text, date, boolean, boolean, boolean, boolean, boolean),
  public.link_previous_festival(uuid, uuid),
  public.festival_comparison(uuid)
from public, anon;
grant execute on function
  public.start_next_festival(uuid, text, int, date, date, text, date, boolean, boolean, boolean, boolean, boolean),
  public.link_previous_festival(uuid, uuid),
  public.festival_comparison(uuid)
to authenticated;
revoke execute on function public.set_festival_series() from public, anon, authenticated;
