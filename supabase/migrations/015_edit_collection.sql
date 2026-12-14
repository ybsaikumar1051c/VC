-- =====================================================================
-- 015: Chandha status and amount can be changed from the list.
--
-- Chandha no longer needs a separate "verify" step: whoever records
-- Chandha (collections.create) can set it Collected, Pending or
-- Cancelled and correct the amount. Expenses keep approve -> pay.
--
-- The ledger stays immutable. A change never edits an entry: the current
-- credit is reversed (REV:<tx id>) and, when the Chandha is Collected, a
-- new credit is posted for the new amount (COL:<id>, then COL:<id>:2, ...).
-- Receipts follow the same rule: the old one is cancelled and a new one is
-- issued, so only one live receipt exists per source.
-- =====================================================================

-- One LIVE receipt per source (cancelled ones stay as history).
do $$
declare v_con text;
begin
  select conname into v_con
    from pg_constraint
   where conrelid = 'public.receipts'::regclass and contype = 'u'
     and pg_get_constraintdef(oid) ilike '%(source_type, source_id)%';
  if v_con is not null then
    execute format('alter table public.receipts drop constraint %I', v_con);
  end if;
end $$;

create unique index if not exists receipts_live_source_uidx
  on public.receipts (source_type, source_id) where cancelled_at is null;

-- ---------------------------------------------------------------------
-- p_status: 'received' (Collected), 'pending' or 'cancelled'; null keeps it.
-- p_amount_paise: the corrected amount; null keeps it.
-- ---------------------------------------------------------------------
create or replace function public.update_collection(
  p_collection   uuid,
  p_status       text default null,
  p_amount_paise bigint default null,
  p_reason       text default null
)
returns public.collections
language plpgsql
security definer
set search_path = public
as $$
declare
  v_col        public.collections;
  v_donor      public.donors;
  v_live       public.transactions;
  v_target     text;
  v_amount     bigint;
  v_was_in     boolean;
  v_current    text;
  v_note       text;
  v_n          int;
  v_ref        text;
begin
  select * into v_col from public.collections where id = p_collection for update;
  if not found then
    raise exception 'Collection not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_col.festival_id, 'collections.create');

  if p_status is not null and p_status not in ('received', 'pending', 'cancelled') then
    raise exception 'Status must be received, pending or cancelled' using errcode = '22023';
  end if;
  if p_amount_paise is not null and (p_amount_paise <= 0 or p_amount_paise > 100000000000) then
    raise exception 'Amount must be more than zero' using errcode = '22023';
  end if;

  v_was_in  := v_col.status = 'received';
  v_current := case when v_col.status in ('rejected', 'reversed') then 'cancelled' else v_col.status end;
  v_target  := coalesce(p_status, v_current);
  v_amount := coalesce(p_amount_paise, v_col.amount_paise);
  v_note   := nullif(trim(coalesce(p_reason, '')), '');

  if v_target = v_current and v_amount = v_col.amount_paise then
    return v_col;  -- nothing to change
  end if;

  select * into v_donor from public.donors where id = v_col.donor_id;

  -- The credit currently counting for this Chandha, if any.
  select t.* into v_live
    from public.transactions t
   where t.source_type = 'collection' and t.source_id = v_col.id
     and not exists (select 1 from public.transactions r where r.reversal_of = t.id)
   order by t.created_at desc
   limit 1;

  -- Take the old credit (and receipt) out unless it already matches.
  if v_live.id is not null and not (v_target = 'received' and v_live.amount_paise = v_amount) then
    perform public.post_ledger_entry(
      v_col.festival_id, 'debit', v_live.amount_paise, 'reversal', v_col.id,
      'REV:' || v_live.id,
      'Reversal: ' || coalesce(v_note,
        case when v_target = 'received' then 'Chandha amount corrected'
             when v_target = 'pending'  then 'Chandha moved back to pending'
             else 'Chandha cancelled' end),
      v_live.payment_mode, v_live.id
    );
    update public.receipts
       set cancelled_at = now(),
           cancel_reason = coalesce(v_note, case when v_target = 'received' then 'Amount corrected' else 'Status changed' end)
     where source_type = 'collection' and source_id = v_col.id and cancelled_at is null;
    v_live := null;
  end if;

  update public.collections
     set amount_paise     = v_amount,
         status           = case v_target when 'cancelled' then 'rejected' else v_target end,
         collected_on     = case when v_target = 'received' and not v_was_in
                                 then (now() at time zone 'Asia/Kolkata')::date else collected_on end,
         verified_by      = case when v_target = 'received' then coalesce(case when v_was_in then verified_by end, auth.uid())
                                 when v_target = 'cancelled' then auth.uid() else null end,
         verified_at      = case when v_target = 'received' then coalesce(case when v_was_in then verified_at end, now())
                                 when v_target = 'cancelled' then now() else null end,
         rejection_reason = case when v_target = 'cancelled' then coalesce(v_note, 'Cancelled') else null end
   where id = v_col.id
  returning * into v_col;

  -- Post the credit (and receipt) for a Collected Chandha.
  if v_target = 'received' and v_live.id is null then
    select count(*) + 1 into v_n
      from public.transactions where source_type = 'collection' and source_id = v_col.id;
    v_ref := 'COL:' || v_col.id || case when v_n > 1 then ':' || v_n else '' end;
    perform public.post_ledger_entry(
      v_col.festival_id, 'credit', v_amount, 'collection', v_col.id,
      v_ref, 'Chandha from ' || v_donor.full_name, v_col.payment_mode
    );
    perform public.issue_receipt(
      v_col.festival_id, 'collection', v_col.id, v_donor.full_name, v_amount, v_col.payment_mode
    );
  end if;

  return v_col;
end;
$$;

revoke all on function public.update_collection(uuid, text, bigint, text) from public, anon;
grant execute on function public.update_collection(uuid, text, bigint, text) to authenticated;

-- The old verify endpoint now goes through the same path, so a Chandha
-- that was collected, moved back to pending and collected again never
-- reuses a ledger reference.
create or replace function public.verify_collection(p_collection uuid)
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
    raise exception 'Only pending collections can be verified (current: %)', v_col.status;
  end if;
  return public.update_collection(p_collection, 'received');
end;
$$;
