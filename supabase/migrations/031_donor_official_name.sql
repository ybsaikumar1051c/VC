-- 031: Donor official name
--
-- The list name is often short ("y.bhaskar reddy"); the official name is the
-- full name with surname as it should appear on receipts and in WhatsApp
-- messages ("Yerram Bhaskar Reddy"). Empty means: use the list name.
--
-- * donors.official_name, shown in donor_summaries;
-- * new receipts (Chandha and auction wins) carry the official name;
-- * a donor carried into the next year keeps it;
-- * search also looks at it (spelling-tolerant search from 030).

alter table public.donors
  add column if not exists official_name text check (official_name is null or length(official_name) <= 150);

-- Same view as before with official_name added at the end.
create or replace view public.donor_summaries with (security_barrier = true) as
select d.id,
       d.festival_id,
       d.full_name,
       d.phone,
       d.email,
       d.address,
       d.area,
       d.notes,
       d.previous_donor_id,
       d.created_by,
       d.created_at,
       d.updated_at,
       coalesce(c.total, 0::numeric) as total_paise,
       coalesce(c.cnt, 0::bigint)::integer as collection_count,
       c.last_on as last_collected_on,
       coalesce(c.cnt, 0::bigint) > 0 as has_given,
       p.total as previous_total_paise,
       d.previous_donor_id is not null as carried_over,
       d.official_name
  from public.donors d
  left join lateral (
         select sum(collections.amount_paise) as total, count(*) as cnt, max(collections.collected_on) as last_on
           from public.collections
          where collections.donor_id = d.id and collections.status = 'received'::text) c on true
  left join lateral (
         select sum(collections.amount_paise) as total
           from public.collections
          where collections.donor_id = d.previous_donor_id and collections.status = 'received'::text) p on d.previous_donor_id is not null
 where public.is_festival_member(d.festival_id);


-- The name to print for a donor: official name when given, else the list name.
create or replace function public.donor_display_name(p_donor uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(trim(d.official_name), ''), d.full_name) from public.donors d where d.id = p_donor;
$$;


-- Receipts use the donor's official name (Chandha: the entry's donor; auction:
-- the winning bidder when they are a donor). Callers are unchanged.
create or replace function public.issue_receipt(
  p_festival uuid, p_source_type text, p_source_id uuid, p_donor_name text, p_amount_paise bigint, p_payment_mode text
)
returns public.receipts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year    int;
  v_name    text;
  v_receipt public.receipts;
begin
  select year into v_year from public.festivals where id = p_festival;

  if p_source_type = 'collection' then
    select public.donor_display_name(c.donor_id) into v_name from public.collections c where c.id = p_source_id;
  elsif p_source_type = 'auction' then
    select public.donor_display_name(b.donor_id) into v_name
      from public.auctions a join public.auction_bids b on b.id = a.winning_bid_id
     where a.id = p_source_id and b.donor_id is not null;
  end if;

  insert into public.receipts (festival_id, receipt_no, source_type, source_id, donor_name, amount_paise, payment_mode, issued_by)
  values (
    p_festival,
    'VF/' || v_year || '/' || lpad(nextval('public.receipt_number_seq')::text, 6, '0'),
    p_source_type, p_source_id, coalesce(v_name, p_donor_name), p_amount_paise, p_payment_mode, auth.uid()
  )
  returning * into v_receipt;
  return v_receipt;
end;
$$;


-- Carried into the next year (start_next_festival): keep the official name.
create or replace function public.donors_carry_official_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.official_name is null and new.previous_donor_id is not null then
    select d.official_name into new.official_name from public.donors d where d.id = new.previous_donor_id;
  end if;
  return new;
end;
$$;

drop trigger if exists donors_carry_official_name on public.donors;
create trigger donors_carry_official_name
  before insert on public.donors
  for each row execute function public.donors_carry_official_name();


-- Spelling-tolerant search also looks at the official name.
create or replace function public.fuzzy_search_ids(p_festival uuid, p_kind text, p_term text)
returns setof uuid
language plpgsql
stable
security invoker
set search_path = public, extensions
as $$
declare
  words text[];
begin
  if p_kind not in ('donors', 'expenses', 'transactions', 'receipts') then
    raise exception 'Unknown search kind: %', p_kind using errcode = '22023';
  end if;
  select coalesce(array_agg(w), '{}') into words
    from (select distinct w from unnest(string_to_array(public.search_key(left(p_term, 80)), ' ')) as w
           where length(w) >= 3 limit 5) x;
  if cardinality(words) = 0 then
    return;
  end if;

  if p_kind = 'donors' then
    return query select d.id from public.donors d
      where d.festival_id = p_festival and public.search_matches(concat_ws(' ', d.full_name, d.official_name, d.area), words) limit 300;
  elsif p_kind = 'expenses' then
    return query select e.id from public.expenses e
      where e.festival_id = p_festival and public.search_matches(concat_ws(' ', e.title, e.vendor, e.description), words) limit 300;
  elsif p_kind = 'transactions' then
    return query select t.id from public.transactions t
      where t.festival_id = p_festival and public.search_matches(t.description, words) limit 300;
  else
    return query select r.id from public.receipts r
      where r.festival_id = p_festival and public.search_matches(r.donor_name, words) limit 300;
  end if;
end;
$$;


revoke all on function public.donor_display_name(uuid) from public, anon, authenticated;
revoke all on function public.donors_carry_official_name() from public, anon, authenticated;
revoke all on function public.issue_receipt(uuid, text, uuid, text, bigint, text) from public, anon, authenticated;
revoke all on function public.fuzzy_search_ids(uuid, text, text) from public, anon;
grant execute on function public.fuzzy_search_ids(uuid, text, text) to authenticated;
