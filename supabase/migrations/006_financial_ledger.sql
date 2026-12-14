-- =====================================================================
-- 006_financial_ledger.sql
-- The unified financial ledger. This is the single source of truth for
-- money. Rules enforced here:
--   * amounts are positive integer paise; direction says credit or debit
--   * every entry has a UNIQUE reference -> a source can be posted only once
--     (COL:<id>, AUC:<id>, EXP:<id>, REV:<tx id>, OPEN:<festival id>)
--   * entries are never updated or deleted; corrections are reversal entries
--   * balance = sum(credits) - sum(debits), always computed from this table
-- =====================================================================

create table public.transactions (
  id                uuid primary key default gen_random_uuid(),
  festival_id       uuid not null references public.festivals (id) on delete restrict,
  direction         text not null check (direction in ('credit', 'debit')),
  amount_paise      bigint not null check (amount_paise > 0),
  source_type       text not null check (source_type in ('collection', 'auction', 'expense', 'reversal', 'opening')),
  source_id         uuid,
  reference         text not null unique,
  description       text not null,
  payment_mode      text,
  reversal_of       uuid unique references public.transactions (id),
  transaction_date  date not null default current_date,
  created_by        uuid references public.users (id) default auth.uid(),
  created_at        timestamptz not null default now(),
  constraint transactions_reversal_shape check (
    (source_type = 'reversal') = (reversal_of is not null)
  )
);

create index transactions_festival_date_idx on public.transactions (festival_id, created_at desc);
create index transactions_source_idx on public.transactions (source_type, source_id);

create or replace function public.prevent_ledger_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Ledger entries are immutable. Post a reversal entry instead.'
    using errcode = '42501';
end;
$$;

create trigger transactions_immutable
  before update or delete on public.transactions
  for each row execute function public.prevent_ledger_mutation();

create trigger transactions_no_truncate
  before truncate on public.transactions
  for each statement execute function public.prevent_ledger_mutation();

-- ---------------------------------------------------------------------
-- Internal: the only code path that inserts ledger entries.
-- Not executable by API roles (see 009).
-- ---------------------------------------------------------------------
create or replace function public.post_ledger_entry(
  p_festival     uuid,
  p_direction    text,
  p_amount_paise bigint,
  p_source_type  text,
  p_source_id    uuid,
  p_reference    text,
  p_description  text,
  p_payment_mode text,
  p_reversal_of  uuid default null
)
returns public.transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.transactions;
begin
  insert into public.transactions
    (festival_id, direction, amount_paise, source_type, source_id, reference, description, payment_mode, reversal_of, created_by)
  values
    (p_festival, p_direction, p_amount_paise, p_source_type, p_source_id, p_reference, p_description, p_payment_mode, p_reversal_of, auth.uid())
  returning * into v_tx;
  return v_tx;
exception
  when unique_violation then
    raise exception 'Duplicate ledger entry for reference %', p_reference using errcode = '23505';
end;
$$;

-- ---------------------------------------------------------------------
-- Balance view (security_invoker => respects RLS of the caller)
-- ---------------------------------------------------------------------
create view public.festival_balances
with (security_invoker = true) as
select
  f.id as festival_id,
  coalesce(sum(t.amount_paise) filter (where t.direction = 'credit'), 0)::bigint as credits_paise,
  coalesce(sum(t.amount_paise) filter (where t.direction = 'debit'), 0)::bigint  as debits_paise,
  (coalesce(sum(t.amount_paise) filter (where t.direction = 'credit'), 0)
   - coalesce(sum(t.amount_paise) filter (where t.direction = 'debit'), 0))::bigint as balance_paise,
  count(t.id) as entry_count
from public.festivals f
left join public.transactions t on t.festival_id = f.id
group by f.id;

-- =====================================================================
-- Financial operations (RPC). Each runs in a single database transaction,
-- so the status change, the receipt and the ledger entry succeed together
-- or not at all.
-- =====================================================================

-- One verified receipt creates one credit entry.
create or replace function public.verify_collection(p_collection uuid)
returns public.collections
language plpgsql
security definer
set search_path = public
as $$
declare
  v_col   public.collections;
  v_donor public.donors;
begin
  select * into v_col from public.collections where id = p_collection for update;
  if not found then
    raise exception 'Collection not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_col.festival_id, 'collections.verify');
  if v_col.status <> 'pending' then
    raise exception 'Only pending collections can be verified (current: %)', v_col.status;
  end if;

  select * into v_donor from public.donors where id = v_col.donor_id;

  update public.collections
     set status = 'received', verified_by = auth.uid(), verified_at = now()
   where id = p_collection
  returning * into v_col;

  perform public.post_ledger_entry(
    v_col.festival_id, 'credit', v_col.amount_paise, 'collection', v_col.id,
    'COL:' || v_col.id, 'Chandha from ' || v_donor.full_name, v_col.payment_mode
  );

  perform public.issue_receipt(
    v_col.festival_id, 'collection', v_col.id, v_donor.full_name, v_col.amount_paise, v_col.payment_mode
  );

  return v_col;
end;
$$;

create or replace function public.reject_collection(p_collection uuid, p_reason text)
returns public.collections
language plpgsql
security definer
set search_path = public
as $$
declare
  v_col public.collections;
begin
  select * into v_col from public.collections where id = p_collection for update;
  if not found then
    raise exception 'Collection not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_col.festival_id, 'collections.verify');
  if v_col.status <> 'pending' then
    raise exception 'Only pending collections can be rejected (current: %)', v_col.status;
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required to reject a collection';
  end if;

  update public.collections
     set status = 'rejected', rejection_reason = p_reason, verified_by = auth.uid(), verified_at = now()
   where id = p_collection
  returning * into v_col;
  return v_col;
end;
$$;

-- Close bidding: the highest bid wins (earliest bid breaks ties).
create or replace function public.close_auction(p_auction uuid)
returns public.auctions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auction public.auctions;
  v_bid     public.auction_bids;
begin
  select * into v_auction from public.auctions where id = p_auction for update;
  if not found then
    raise exception 'Auction not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_auction.festival_id, 'auctions.manage');
  if v_auction.status <> 'open' then
    raise exception 'Only open auctions can be closed (current: %)', v_auction.status;
  end if;

  select * into v_bid from public.auction_bids
   where auction_id = p_auction
   order by amount_paise desc, created_at asc
   limit 1;
  if not found then
    raise exception 'Cannot close an auction with no bids. Cancel it instead.';
  end if;

  update public.auctions
     set status = 'closed', winning_bid_id = v_bid.id
   where id = p_auction
  returning * into v_auction;
  return v_auction;
end;
$$;

create or replace function public.cancel_auction(p_auction uuid)
returns public.auctions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auction public.auctions;
begin
  select * into v_auction from public.auctions where id = p_auction for update;
  if not found then
    raise exception 'Auction not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_auction.festival_id, 'auctions.manage');
  if v_auction.status not in ('open', 'closed') then
    raise exception 'Only open or closed (unpaid) auctions can be cancelled (current: %)', v_auction.status;
  end if;
  update public.auctions set status = 'cancelled' where id = p_auction returning * into v_auction;
  return v_auction;
end;
$$;

-- Winner pays: one credit entry for the winning bid amount.
create or replace function public.record_auction_payment(
  p_auction           uuid,
  p_payment_mode      text,
  p_payment_reference text default null
)
returns public.auctions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auction public.auctions;
  v_bid     public.auction_bids;
begin
  select * into v_auction from public.auctions where id = p_auction for update;
  if not found then
    raise exception 'Auction not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_auction.festival_id, 'collections.verify');
  if v_auction.status <> 'closed' then
    raise exception 'Payment can only be recorded for a closed auction (current: %)', v_auction.status;
  end if;
  if p_payment_mode not in ('cash', 'upi', 'bank_transfer', 'cheque') then
    raise exception 'Invalid payment mode';
  end if;

  select * into v_bid from public.auction_bids where id = v_auction.winning_bid_id;

  update public.auctions
     set status = 'paid', payment_mode = p_payment_mode, payment_reference = p_payment_reference, paid_at = now()
   where id = p_auction
  returning * into v_auction;

  perform public.post_ledger_entry(
    v_auction.festival_id, 'credit', v_bid.amount_paise, 'auction', v_auction.id,
    'AUC:' || v_auction.id, v_auction.item_name || ' auction - ' || v_bid.bidder_name, p_payment_mode
  );

  perform public.issue_receipt(
    v_auction.festival_id, 'auction', v_auction.id, v_bid.bidder_name, v_bid.amount_paise, p_payment_mode
  );

  return v_auction;
end;
$$;

-- One approved and recorded payment creates one debit entry.
create or replace function public.pay_expense(
  p_expense           uuid,
  p_payment_mode      text,
  p_payment_reference text default null
)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense public.expenses;
begin
  select * into v_expense from public.expenses where id = p_expense for update;
  if not found then
    raise exception 'Expense not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_expense.festival_id, 'expenses.pay');
  if v_expense.status <> 'approved' then
    raise exception 'Only approved expenses can be paid (current: %)', v_expense.status;
  end if;
  if p_payment_mode not in ('cash', 'upi', 'bank_transfer', 'cheque') then
    raise exception 'Invalid payment mode';
  end if;

  update public.expenses
     set status = 'paid', payment_mode = p_payment_mode, payment_reference = p_payment_reference,
         paid_by = auth.uid(), paid_at = now()
   where id = p_expense
  returning * into v_expense;

  perform public.post_ledger_entry(
    v_expense.festival_id, 'debit', v_expense.amount_paise, 'expense', v_expense.id,
    'EXP:' || v_expense.id, v_expense.title || coalesce(' - ' || v_expense.vendor, ''), p_payment_mode
  );

  return v_expense;
end;
$$;

-- Correct a confirmed entry by posting the exact opposite entry.
-- The original stays untouched; its source record is marked 'reversed'.
create or replace function public.reverse_transaction(p_transaction uuid, p_reason text)
returns public.transactions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx  public.transactions;
  v_rev public.transactions;
begin
  select * into v_tx from public.transactions where id = p_transaction;
  if not found then
    raise exception 'Transaction not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_tx.festival_id, 'transactions.reverse');
  if v_tx.source_type = 'reversal' then
    raise exception 'A reversal entry cannot itself be reversed';
  end if;
  if exists (select 1 from public.transactions where reversal_of = v_tx.id) then
    raise exception 'This transaction has already been reversed' using errcode = '23505';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'A reason is required for a reversal';
  end if;

  v_rev := public.post_ledger_entry(
    v_tx.festival_id,
    case v_tx.direction when 'credit' then 'debit' else 'credit' end,
    v_tx.amount_paise, 'reversal', v_tx.source_id,
    'REV:' || v_tx.id, 'Reversal: ' || p_reason, v_tx.payment_mode, v_tx.id
  );

  if v_tx.source_type = 'collection' then
    update public.collections set status = 'reversed' where id = v_tx.source_id;
    update public.receipts set cancelled_at = now(), cancel_reason = p_reason
     where source_type = 'collection' and source_id = v_tx.source_id and cancelled_at is null;
  elsif v_tx.source_type = 'auction' then
    update public.auctions set status = 'reversed' where id = v_tx.source_id;
    update public.receipts set cancelled_at = now(), cancel_reason = p_reason
     where source_type = 'auction' and source_id = v_tx.source_id and cancelled_at is null;
  elsif v_tx.source_type = 'expense' then
    update public.expenses set status = 'reversed' where id = v_tx.source_id;
  end if;

  return v_rev;
end;
$$;

-- =====================================================================
-- Reporting RPCs (security invoker: RLS decides what the caller can see)
-- =====================================================================

create or replace function public.dashboard_summary(p_festival uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.is_festival_member(p_festival) then
    raise exception 'Not a member of this festival' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'credits_paise', b.credits_paise,
        'debits_paise', b.debits_paise,
        'balance_paise', b.balance_paise,
        'collections_paise', coalesce((select sum(case direction when 'credit' then amount_paise else -amount_paise end)
                                        from public.transactions t
                                        where t.festival_id = p_festival
                                          and (t.source_type = 'collection'
                                               or (t.source_type = 'reversal' and exists (
                                                    select 1 from public.transactions o where o.id = t.reversal_of and o.source_type = 'collection')))), 0),
        'auctions_paise', coalesce((select sum(case direction when 'credit' then amount_paise else -amount_paise end)
                                     from public.transactions t
                                     where t.festival_id = p_festival
                                       and (t.source_type = 'auction'
                                            or (t.source_type = 'reversal' and exists (
                                                 select 1 from public.transactions o where o.id = t.reversal_of and o.source_type = 'auction')))), 0),
        'pending_collections_paise', coalesce((select sum(amount_paise) from public.collections where festival_id = p_festival and status = 'pending'), 0),
        'pending_collections_count', (select count(*) from public.collections where festival_id = p_festival and status = 'pending'),
        'pending_expenses_paise', coalesce((select sum(amount_paise) from public.expenses where festival_id = p_festival and status in ('pending', 'approved')), 0),
        'pending_expenses_count', (select count(*) from public.expenses where festival_id = p_festival and status in ('pending', 'approved')),
        'donor_count', (select count(*) from public.donors where festival_id = p_festival),
        'open_auctions', (select count(*) from public.auctions where festival_id = p_festival and status = 'open')
      )
      from public.festival_balances b where b.festival_id = p_festival
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', d, 'credits_paise', c, 'debits_paise', db) order by d)
      from (
        select transaction_date as d,
               sum(amount_paise) filter (where direction = 'credit') as c,
               sum(amount_paise) filter (where direction = 'debit') as db
        from public.transactions
        where festival_id = p_festival and transaction_date >= current_date - 29
        group by transaction_date
      ) s
    ), '[]'::jsonb),
    'expense_by_category', coalesce((
      select jsonb_agg(jsonb_build_object('category_id', c.id, 'name', c.name, 'color', c.color,
                                          'amount_paise', coalesce(x.total, 0), 'budget_paise', c.budget_paise)
                       order by coalesce(x.total, 0) desc)
      from public.expense_categories c
      left join (select category_id, sum(amount_paise) total from public.expenses
                 where festival_id = p_festival and status = 'paid' group by category_id) x on x.category_id = c.id
      where c.festival_id = p_festival
    ), '[]'::jsonb),
    'recent_transactions', coalesce((
      select jsonb_agg(to_jsonb(t) order by t.created_at desc)
      from (select * from public.transactions where festival_id = p_festival order by created_at desc limit 8) t
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

create or replace function public.collection_report(p_festival uuid, p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
begin
  if not public.is_festival_member(p_festival) then
    raise exception 'Not a member of this festival' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'by_status', coalesce((
      select jsonb_agg(jsonb_build_object('status', status, 'count', n, 'amount_paise', total))
      from (select status, count(*) n, sum(amount_paise) total from public.collections
            where festival_id = p_festival
              and (p_from is null or collected_on >= p_from) and (p_to is null or collected_on <= p_to)
            group by status) s), '[]'::jsonb),
    'by_mode', coalesce((
      select jsonb_agg(jsonb_build_object('payment_mode', payment_mode, 'count', n, 'amount_paise', total))
      from (select payment_mode, count(*) n, sum(amount_paise) total from public.collections
            where festival_id = p_festival and status = 'received'
              and (p_from is null or collected_on >= p_from) and (p_to is null or collected_on <= p_to)
            group by payment_mode) s), '[]'::jsonb),
    'by_area', coalesce((
      select jsonb_agg(jsonb_build_object('area', area, 'count', n, 'amount_paise', total) order by total desc)
      from (select coalesce(d.area, 'Unspecified') area, count(*) n, sum(c.amount_paise) total
            from public.collections c join public.donors d on d.id = c.donor_id
            where c.festival_id = p_festival and c.status = 'received'
              and (p_from is null or c.collected_on >= p_from) and (p_to is null or c.collected_on <= p_to)
            group by 1) s), '[]'::jsonb),
    'top_donors', coalesce((
      select jsonb_agg(jsonb_build_object('donor_id', id, 'full_name', full_name, 'area', area, 'count', n, 'amount_paise', total) order by total desc)
      from (select d.id, d.full_name, d.area, count(*) n, sum(c.amount_paise) total
            from public.collections c join public.donors d on d.id = c.donor_id
            where c.festival_id = p_festival and c.status = 'received'
              and (p_from is null or c.collected_on >= p_from) and (p_to is null or c.collected_on <= p_to)
            group by d.id, d.full_name, d.area order by total desc limit 10) s), '[]'::jsonb),
    'auctions', coalesce((
      select jsonb_agg(jsonb_build_object('auction_id', a.id, 'item_name', a.item_name, 'status', a.status,
                                          'winner', b.bidder_name, 'amount_paise', b.amount_paise))
      from public.auctions a left join public.auction_bids b on b.id = a.winning_bid_id
      where a.festival_id = p_festival
        and (p_from is null or a.auction_date >= p_from) and (p_to is null or a.auction_date <= p_to)), '[]'::jsonb)
  );
end;
$$;

create or replace function public.expense_report(p_festival uuid, p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
begin
  if not public.is_festival_member(p_festival) then
    raise exception 'Not a member of this festival' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object('category_id', c.id, 'name', c.name, 'color', c.color,
                                          'budget_paise', c.budget_paise,
                                          'paid_paise', coalesce(x.paid, 0), 'committed_paise', coalesce(x.committed, 0),
                                          'count', coalesce(x.n, 0)) order by coalesce(x.paid, 0) desc)
      from public.expense_categories c
      left join (select category_id,
                        sum(amount_paise) filter (where status = 'paid') paid,
                        sum(amount_paise) filter (where status in ('pending', 'approved')) committed,
                        count(*) filter (where status in ('paid', 'pending', 'approved')) n
                 from public.expenses
                 where festival_id = p_festival
                   and (p_from is null or expense_date >= p_from) and (p_to is null or expense_date <= p_to)
                 group by category_id) x on x.category_id = c.id
      where c.festival_id = p_festival), '[]'::jsonb),
    'by_status', coalesce((
      select jsonb_agg(jsonb_build_object('status', status, 'count', n, 'amount_paise', total))
      from (select status, count(*) n, sum(amount_paise) total from public.expenses
            where festival_id = p_festival
              and (p_from is null or expense_date >= p_from) and (p_to is null or expense_date <= p_to)
            group by status) s), '[]'::jsonb),
    'top_vendors', coalesce((
      select jsonb_agg(jsonb_build_object('vendor', vendor, 'count', n, 'amount_paise', total) order by total desc)
      from (select coalesce(vendor, 'Unspecified') vendor, count(*) n, sum(amount_paise) total
            from public.expenses where festival_id = p_festival and status = 'paid'
              and (p_from is null or expense_date >= p_from) and (p_to is null or expense_date <= p_to)
            group by 1 order by total desc limit 10) s), '[]'::jsonb)
  );
end;
$$;

-- Balance sheet: income and expenditure net of reversals, from the ledger only.
create or replace function public.balance_sheet(p_festival uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
begin
  if not public.is_festival_member(p_festival) then
    raise exception 'Not a member of this festival' using errcode = '42501';
  end if;
  return (
    with entries as (
      select t.direction, t.amount_paise,
             coalesce(o.source_type, t.source_type) as origin,
             case when t.source_type = 'reversal' then -1 else 1 end as sign,
             coalesce(o.source_id, t.source_id) as origin_id
      from public.transactions t
      left join public.transactions o on o.id = t.reversal_of
      where t.festival_id = p_festival
    )
    select jsonb_build_object(
      'opening_paise',     coalesce(sum(amount_paise * sign) filter (where origin = 'opening'), 0),
      'collections_paise', coalesce(sum(amount_paise * sign) filter (where origin = 'collection'), 0),
      'auctions_paise',    coalesce(sum(amount_paise * sign) filter (where origin = 'auction'), 0),
      'expenses_paise',    coalesce(sum(amount_paise * sign) filter (where origin = 'expense'), 0),
      'credits_paise',     coalesce(sum(amount_paise) filter (where direction = 'credit'), 0),
      'debits_paise',      coalesce(sum(amount_paise) filter (where direction = 'debit'), 0),
      'balance_paise',     coalesce(sum(case direction when 'credit' then amount_paise else -amount_paise end), 0),
      'expense_lines', coalesce((
        select jsonb_agg(jsonb_build_object('category', c.name, 'color', c.color, 'amount_paise', s.total) order by s.total desc)
        from (select e.category_id, sum(x.amount_paise * x.sign) total
              from entries x join public.expenses e on e.id = x.origin_id
              where x.origin = 'expense' group by e.category_id) s
        join public.expense_categories c on c.id = s.category_id
        where s.total <> 0), '[]'::jsonb)
    )
    from entries
  );
end;
$$;
