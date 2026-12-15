-- =====================================================================
-- 024: Laddu auction status and amount can be changed, like Chandha.
--
-- Status: open (bidding) / closed (awaiting payment) / paid / cancelled.
-- Amount: the winning amount. The winning bid is corrected in place
-- (only this function may do it; the audit log records the change).
--
-- The ledger stays immutable. When money is involved the current credit
-- is reversed (REV:<tx id>) and a new one posted (AUC:<id>, AUC:<id>:2…);
-- the old receipt is cancelled and a new one issued.
-- A laddu that pays next year is changed with Undo first.
-- =====================================================================

-- Bids stay history, except the winning amount corrected through update_auction().
create or replace function public.prevent_bid_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and current_setting('vf.bid_edit', true) = 'on'
     and (to_jsonb(new) - 'amount_paise') = (to_jsonb(old) - 'amount_paise') then
    return new;
  end if;
  raise exception 'Auction bids are immutable';
end;
$$;

create or replace function public.update_auction(
  p_auction       uuid,
  p_status        text default null,
  p_amount_paise  bigint default null,
  p_payment_mode  text default null,
  p_reason        text default null
)
returns public.auctions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_a       public.auctions;
  v_bid     public.auction_bids;
  v_top     public.auction_bids;
  v_live    public.transactions;
  v_cur     text;
  v_target  text;
  v_amount  bigint;
  v_mode    text;
  v_note    text;
  v_n       int;
begin
  select * into v_a from public.auctions where id = p_auction for update;
  if not found then
    raise exception 'Auction not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_a.festival_id, 'auctions.manage');

  if p_status is not null and p_status not in ('open', 'closed', 'paid', 'cancelled') then
    raise exception 'Status must be open, closed, paid or cancelled' using errcode = '22023';
  end if;
  if p_amount_paise is not null and (p_amount_paise <= 0 or p_amount_paise > 100000000000) then
    raise exception 'Amount must be more than zero' using errcode = '22023';
  end if;
  if v_a.status = 'carried_forward' then
    raise exception 'This laddu pays next year. Use Undo first, then change it.';
  end if;

  v_cur    := case when v_a.status = 'reversed' then 'cancelled' else v_a.status end;
  v_target := coalesce(p_status, v_cur);
  v_note   := nullif(trim(coalesce(p_reason, '')), '');
  select * into v_bid from public.auction_bids where id = v_a.winning_bid_id;
  v_amount := coalesce(p_amount_paise, v_bid.amount_paise);

  if v_target = v_cur and v_amount is not distinct from v_bid.amount_paise then
    return v_a;
  end if;

  -- Money changes need the treasurer's permission too.
  if v_cur = 'paid' or v_target = 'paid' then
    perform public.require_permission(v_a.festival_id, 'collections.verify');
  end if;

  if p_amount_paise is not null and v_target = 'open' then
    raise exception 'Close bidding first to set the winning amount.';
  end if;

  -- The winner: kept, or (closing / paying an open or cancelled auction) the highest bid.
  if v_target in ('closed', 'paid') and v_bid.id is null then
    select * into v_top from public.auction_bids where auction_id = v_a.id
     order by amount_paise desc, created_at asc limit 1;
    if not found then
      raise exception 'Cannot close an auction with no bids. Cancel it instead.';
    end if;
    v_bid := v_top;
    v_amount := coalesce(p_amount_paise, v_bid.amount_paise);
  end if;

  -- The credit currently counting for this auction, if any.
  select t.* into v_live from public.transactions t
   where t.source_type = 'auction' and t.source_id = v_a.id
     and not exists (select 1 from public.transactions r where r.reversal_of = t.id)
   order by t.created_at desc limit 1;

  if v_live.id is not null and not (v_target = 'paid' and v_live.amount_paise = v_amount) then
    perform public.post_ledger_entry(
      v_a.festival_id, 'debit', v_live.amount_paise, 'reversal', v_a.id, 'REV:' || v_live.id,
      'Reversal: ' || coalesce(v_note,
        case when v_target = 'paid' then 'auction amount corrected'
             when v_target = 'cancelled' then 'auction cancelled'
             else 'auction payment taken back' end),
      v_live.payment_mode, v_live.id
    );
    update public.receipts
       set cancelled_at = now(),
           cancel_reason = coalesce(v_note, case when v_target = 'paid' then 'Amount corrected' else 'Status changed' end)
     where source_type = 'auction' and source_id = v_a.id and cancelled_at is null;
    v_live := null;
  end if;

  -- Correct the winning amount.
  if v_bid.id is not null and v_amount <> v_bid.amount_paise then
    perform set_config('vf.bid_edit', 'on', true);
    update public.auction_bids set amount_paise = v_amount where id = v_bid.id;
    perform set_config('vf.bid_edit', 'off', true);
    -- A laddu carried in from last year: keep "bid + interest" adding up.
    if v_a.carried_from_auction_id is not null then
      update public.auctions
         set carried_principal_paise = least(carried_principal_paise, v_amount),
             carried_interest_paise  = v_amount - least(carried_principal_paise, v_amount)
       where id = v_a.id;
    end if;
  end if;

  v_mode := coalesce(p_payment_mode, v_a.payment_mode);
  if v_target = 'paid' and (v_mode is null or v_mode not in ('cash', 'upi', 'bank_transfer', 'cheque')) then
    raise exception 'Choose how the winner paid';
  end if;

  update public.auctions
     set status         = v_target,
         winning_bid_id = case when v_target = 'open' then null
                               when v_target in ('closed', 'paid') then v_bid.id
                               else winning_bid_id end,
         payment_mode   = case when v_target = 'paid' then v_mode else null end,
         payment_reference = case when v_target = 'paid' then payment_reference else null end,
         paid_at        = case when v_target = 'paid' then coalesce(case when v_cur = 'paid' then paid_at end, now()) else null end
   where id = v_a.id
  returning * into v_a;

  if v_target = 'paid' and v_live.id is null then
    select count(*) + 1 into v_n from public.transactions where source_type = 'auction' and source_id = v_a.id;
    perform public.post_ledger_entry(
      v_a.festival_id, 'credit', v_amount, 'auction', v_a.id,
      'AUC:' || v_a.id || case when v_n > 1 then ':' || v_n else '' end,
      v_a.item_name || ' auction - ' || v_bid.bidder_name, v_mode
    );
    perform public.issue_receipt(v_a.festival_id, 'auction', v_a.id, v_bid.bidder_name, v_amount, v_mode);
  end if;

  return v_a;
end;
$$;

revoke all on function public.update_auction(uuid, text, bigint, text, text) from public, anon;
grant execute on function public.update_auction(uuid, text, bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
