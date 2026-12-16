-- 026: committee name on each festival year (e.g. "Sri Vinayaka Yuvajana Sangham").
-- Set when the first festival is created, editable in Settings, and carried
-- into next year's festival automatically (the form can change it).

alter table public.festivals
  add column if not exists committee_name text
  check (committee_name is null or char_length(committee_name) between 1 and 120);

create or replace function public.carry_committee_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.committee_name is null and new.previous_festival_id is not null then
    select committee_name into new.committee_name from public.festivals where id = new.previous_festival_id;
  end if;
  return new;
end;
$$;
revoke execute on function public.carry_committee_name() from public, anon, authenticated;

drop trigger if exists festivals_carry_committee_name on public.festivals;
create trigger festivals_carry_committee_name
  before insert on public.festivals
  for each row execute function public.carry_committee_name();
