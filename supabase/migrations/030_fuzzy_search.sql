-- 030: Spelling-tolerant search
--
-- Names are written many ways: Srinivas / Sreenivas, Koteswara / Koteshwara,
-- Dasarath / Dhasarath, Lakshmi / Laxmi, Venkatesh / Venkatesu, Madhusudhan /
-- Madhu Sudhan. search_key() maps those variants to one spelling; on top of
-- that, pg_trgm similarity forgives a typo in longer words.
--
-- fuzzy_search_ids() returns the ids of matching rows. It runs with the
-- caller's rights (security invoker), so row-level security still decides
-- what each person can see. The API adds these ids to its normal search.

create extension if not exists pg_trgm with schema extensions;

-- One spelling for common transliteration variants (lower case, letters only).
create or replace function public.search_key(p text)
returns text
language sql
immutable
parallel safe
set search_path = public
as $$
  select trim(regexp_replace(
    regexp_replace(              -- trailing y → i   (Reddy / Reddi)
    regexp_replace(              -- final su → s   (Venkatesu / Venkatesh, Rameshu / Ramesh after sh→s)
    regexp_replace(              -- doubled letters once   (Reddy → Redy, Pattabhi → Patabi)
    replace(replace(replace(replace(replace(
    replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
    replace(replace(
      regexp_replace(lower(coalesce(p, '')), '[^a-zఀ-౿]+', ' ', 'g'),
    'ksh', 'x'), 'ks', 'x'),
    'sh', 's'), 'th', 't'), 'dh', 'd'), 'bh', 'b'), 'kh', 'k'), 'gh', 'g'), 'ph', 'f'), 'ch', 'c'), 'jh', 'j'), 'ck', 'k'), 'q', 'k'),
    'ee', 'i'), 'oo', 'u'), 'w', 'v'), 'z', 'j'), 'h', ''),
    '([a-z])\1+', '\1', 'g'),
    'su(\s|$)', 's\1', 'g'),
    'y(\s|$)', 'i\1', 'g'),
    '\s+', ' ', 'g'));
$$;

-- Does every word of the search appear (or nearly appear) in the text?
create or replace function public.search_matches(p_text text, p_words text[])
returns boolean
language sql
immutable
parallel safe
set search_path = public, extensions
as $$
  with k as (select public.search_key(p_text) as spaced),
       f as (select spaced, replace(spaced, ' ', '') as flat from k)
  select coalesce(bool_and(
           strpos(f.spaced, w) > 0
           or strpos(f.flat, w) > 0
           or (length(w) >= 5 and greatest(word_similarity(w, f.spaced), word_similarity(w, f.flat)) >= 0.55)
         ), false)
    from f, unnest(p_words) as w;
$$;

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
  -- Words of 3+ letters (after search_key), at most 5.
  select coalesce(array_agg(w), '{}') into words
    from (select distinct w from unnest(string_to_array(public.search_key(left(p_term, 80)), ' ')) as w
           where length(w) >= 3 limit 5) x;
  if cardinality(words) = 0 then
    return;
  end if;

  if p_kind = 'donors' then
    return query select d.id from public.donors d
      where d.festival_id = p_festival and public.search_matches(concat_ws(' ', d.full_name, d.area), words) limit 300;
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

revoke all on function public.search_key(text) from public, anon;
revoke all on function public.search_matches(text, text[]) from public, anon;
revoke all on function public.fuzzy_search_ids(uuid, text, text) from public, anon;
grant execute on function public.search_key(text) to authenticated;
grant execute on function public.search_matches(text, text[]) to authenticated;
grant execute on function public.fuzzy_search_ids(uuid, text, text) to authenticated;
