-- 010: Dashboard cash-flow window
-- The 30-day series now ends on the festival's last day once the festival is
-- over, so a finished festival still shows its final month instead of nothing.

create or replace function public.dashboard_summary(p_festival uuid)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_result jsonb;
  v_until  date;
begin
  if not public.is_festival_member(p_festival) then
    raise exception 'Not a member of this festival' using errcode = '42501';
  end if;

  -- 30-day cash-flow window ends today, or on the festival's last day once it is over.
  select least(current_date, f.end_date) into v_until from public.festivals f where f.id = p_festival;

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
        where festival_id = p_festival
          and transaction_date between v_until - 29 and v_until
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
