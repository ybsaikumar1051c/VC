-- =====================================================================
-- 022: Carrying last year's balance forward is a choice that can be undone.
--   * remove_opening_balance(): reverse this festival's opening entry. The
--     ledger stays append-only: a reversal entry cancels the opening credit.
--   * carry_forward_balance(): allowed again once the opening entry has
--     been reversed (each posting gets its own unique reference).
-- =====================================================================

create or replace function public.live_opening_entry(p_festival uuid)
returns public.transactions
language sql
stable
security definer
set search_path = public
as $$
  select t.* from public.transactions t
   where t.festival_id = p_festival and t.source_type = 'opening'
     and not exists (select 1 from public.transactions r where r.reversal_of = t.id)
   order by t.created_at desc
   limit 1;
$$;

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
  v_count   int;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  select * into v_cur from public.festivals where id = p_festival;
  if v_cur.previous_festival_id is null then
    raise exception 'Link the previous year first.';
  end if;
  if (public.live_opening_entry(p_festival)).id is not null then
    raise exception 'This festival already has an opening balance.';
  end if;
  select * into v_prev from public.festivals where id = v_cur.previous_festival_id;
  select greatest(balance_paise, 0) into v_balance from public.festival_balances where festival_id = v_prev.id;
  if coalesce(v_balance, 0) = 0 then
    raise exception '% closed with no balance to carry forward.', v_prev.name;
  end if;

  select count(*) into v_count from public.transactions where festival_id = p_festival and source_type = 'opening';
  perform public.post_ledger_entry(
    p_festival, 'credit', v_balance, 'opening', p_festival,
    'OPEN:' || p_festival || case when v_count > 0 then ':' || (v_count + 1) else '' end,
    'Closing balance carried forward from ' || v_prev.name, null
  );
  return v_balance;
end;
$$;

create or replace function public.remove_opening_balance(p_festival uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx public.transactions;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  v_tx := public.live_opening_entry(p_festival);
  if v_tx.id is null then
    raise exception 'This festival has no opening balance to remove.';
  end if;
  perform public.post_ledger_entry(
    p_festival, 'debit', v_tx.amount_paise, 'reversal', p_festival,
    'REV:' || v_tx.id, 'Reversal: previous year''s balance not carried forward', null, v_tx.id
  );
  return v_tx.amount_paise;
end;
$$;

revoke all on function public.live_opening_entry(uuid) from public, anon, authenticated;
revoke all on function public.remove_opening_balance(uuid) from public, anon;
grant execute on function public.remove_opening_balance(uuid) to authenticated;

notify pgrst, 'reload schema';
