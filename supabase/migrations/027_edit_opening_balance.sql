-- =====================================================================
-- 027: the opening balance can be edited in Settings (settings.manage).
--   set_opening_balance(): the ledger stays append-only. The live opening
--   entry (if any) is reversed and the new amount is posted as a fresh
--   opening credit. Amount 0 just removes it. Same amount: no change.
-- =====================================================================

create or replace function public.set_opening_balance(p_festival uuid, p_amount_paise bigint)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tx    public.transactions;
  v_count int;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  if p_amount_paise is null or p_amount_paise < 0 or p_amount_paise > 100000000000 then
    raise exception 'Opening balance must be between ₹0 and ₹100 crore.';
  end if;

  v_tx := public.live_opening_entry(p_festival);
  if coalesce(v_tx.amount_paise, 0) = p_amount_paise then
    return p_amount_paise;
  end if;

  if v_tx.id is not null then
    perform public.post_ledger_entry(
      p_festival, 'debit', v_tx.amount_paise, 'reversal', p_festival,
      'REV:' || v_tx.id, 'Reversal: opening balance changed in Settings', null, v_tx.id
    );
  end if;

  if p_amount_paise > 0 then
    select count(*) into v_count from public.transactions where festival_id = p_festival and source_type = 'opening';
    perform public.post_ledger_entry(
      p_festival, 'credit', p_amount_paise, 'opening', p_festival,
      'OPEN:' || p_festival || case when v_count > 0 then ':' || (v_count + 1) else '' end,
      'Opening balance', null
    );
  end if;
  return p_amount_paise;
end;
$$;

revoke all on function public.set_opening_balance(uuid, bigint) from public, anon;
grant execute on function public.set_opening_balance(uuid, bigint) to authenticated;

notify pgrst, 'reload schema';
