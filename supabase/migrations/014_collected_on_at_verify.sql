-- =====================================================================
-- 014: The collection date is recorded automatically.
-- The app no longer asks for "Collected on": a collection saved as
-- collected gets today's date, and a pending one gets the date it is
-- verified (the day the money actually reached the committee), in IST.
-- =====================================================================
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
     set status = 'received', verified_by = auth.uid(), verified_at = now(),
         collected_on = (now() at time zone 'Asia/Kolkata')::date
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
