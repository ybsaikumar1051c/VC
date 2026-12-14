-- =====================================================================
-- 013: Undo a wrong "previous year" link.
-- The festival (and any years that follow it) becomes its own series again
-- and its donors stop pointing at the other festival's donors. Ledger
-- entries are never removed: an opening balance already carried forward
-- stays and can be reversed from the ledger if it was wrong.
-- =====================================================================
create or replace function public.unlink_previous_festival(p_festival uuid)
returns public.festivals
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur  public.festivals;
  v_prev uuid;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  select * into v_cur from public.festivals where id = p_festival;
  v_prev := v_cur.previous_festival_id;
  if v_prev is null then
    raise exception '% is not linked to a previous year.', v_cur.name;
  end if;

  update public.festivals set previous_festival_id = null where id = p_festival;

  with recursive later(id) as (
    select p_festival
    union
    select f.id from public.festivals f join later l on f.previous_festival_id = l.id
  )
  update public.festivals set series_id = p_festival where id in (select id from later);

  update public.donors
     set previous_donor_id = null
   where festival_id = p_festival
     and previous_donor_id in (select id from public.donors where festival_id = v_prev);

  select * into v_cur from public.festivals where id = p_festival;
  return v_cur;
end;
$$;

revoke execute on function public.unlink_previous_festival(uuid) from public, anon;
grant execute on function public.unlink_previous_festival(uuid) to authenticated;
