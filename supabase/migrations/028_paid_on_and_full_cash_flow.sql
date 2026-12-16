-- 028: "Paid on" date for expenses, and a dashboard cash flow over the whole festival
--
-- 1. pay_expense takes an optional p_paid_on: the day the money actually left.
--    The ledger entry is dated that day (not the day it was recorded), so
--    bills entered after the festival land on the festival's dates. It cannot
--    be in the future. Without it, the entry is dated today as before.
-- 2. dashboard_summary's daily series covers the festival from its start (or
--    the first ledger entry, if earlier) to today or its last day, extended to
--    the latest ledger entry when that is later. The opening balance (and any
--    reversal of it) is left out: it is carried money, not festival cash flow.

drop function if exists public.pay_expense(uuid, text, text);

create or replace function public.pay_expense(
  p_expense uuid,
  p_payment_mode text,
  p_payment_reference text default null,
  p_paid_on date default null
)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense public.expenses;
  v_date    date := coalesce(p_paid_on, current_date);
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
  if v_date > current_date then
    raise exception 'The paid-on date cannot be in the future' using errcode = '22023';
  end if;
  if v_date < current_date - 3650 then
    raise exception 'The paid-on date is too far in the past' using errcode = '22023';
  end if;

  update public.expenses
     set status = 'paid', payment_mode = p_payment_mode, payment_reference = p_payment_reference,
         paid_by = auth.uid(),
         paid_at = case when v_date = current_date then now() else (v_date + time '12:00') at time zone 'Asia/Kolkata' end
   where id = p_expense
  returning * into v_expense;

  begin
    insert into public.transactions
      (festival_id, direction, amount_paise, source_type, source_id, reference, description, payment_mode,
       transaction_date, created_by)
    values
      (v_expense.festival_id, 'debit', v_expense.amount_paise, 'expense', v_expense.id,
       'EXP:' || v_expense.id, v_expense.title || coalesce(' - ' || v_expense.vendor, ''), p_payment_mode,
       v_date, auth.uid());
  exception
    when unique_violation then
      raise exception 'Duplicate ledger entry for reference %', 'EXP:' || v_expense.id using errcode = '23505';
  end;

  return v_expense;
end;
$$;

revoke all on function public.pay_expense(uuid, text, text, date) from public, anon;
grant execute on function public.pay_expense(uuid, text, text, date) to authenticated;


create or replace function public.dashboard_summary(p_festival uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_result jsonb;
  v_from   date;
  v_until  date;
begin
  if not public.is_festival_member(p_festival) then
    raise exception 'Not a member of this festival' using errcode = '42501';
  end if;

  -- From the festival's start (or the first entry) to today / its last day,
  -- or to the latest entry when that is later (bills recorded after the festival).
  select least(f.start_date, coalesce(min(t.transaction_date), f.start_date)),
         greatest(least(current_date, f.end_date), coalesce(max(t.transaction_date), least(current_date, f.end_date)))
    into v_from, v_until
    from public.festivals f
    left join public.transactions t
      on t.festival_id = f.id
     and t.source_type <> 'opening'
     and not (t.source_type = 'reversal' and exists (
           select 1 from public.transactions o where o.id = t.reversal_of and o.source_type = 'opening'))
   where f.id = p_festival
   group by f.start_date, f.end_date;
  v_from := greatest(v_from, v_until - 730);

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
    'daily_from', v_from,
    'daily_until', v_until,
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('date', d, 'credits_paise', c, 'debits_paise', db) order by d)
      from (
        select t.transaction_date as d,
               sum(t.amount_paise) filter (where t.direction = 'credit') as c,
               sum(t.amount_paise) filter (where t.direction = 'debit') as db
        from public.transactions t
        where t.festival_id = p_festival
          and t.transaction_date between v_from and v_until
          and t.source_type <> 'opening'
          and not (t.source_type = 'reversal' and exists (
                select 1 from public.transactions o where o.id = t.reversal_of and o.source_type = 'opening'))
        group by t.transaction_date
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
