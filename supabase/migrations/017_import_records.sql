-- =====================================================================
-- 017: Import Chandha and bills from an Excel / CSV file.
--
-- import_records(festival, kind, rows, dry_run)
--   kind 'chandha': name, phone, area, amount_paise, year, date,
--                   payment_mode, notes
--   kind 'expense': title, amount_paise, year, date, category, vendor,
--                   payment_mode, notes
--
-- * Each row goes to the festival of its year in the same series as the
--   current festival (year column, else the date's year, else this year).
--   A year that does not exist yet is created (inactive), with this
--   year's members and categories, and linked into the year chain.
-- * Chandha: the donor is matched in that year by phone, else by name
--   (when the phones don't conflict); a donor not found is created with
--   name and phone and linked to the same person in the years around it.
--   The Chandha is saved as Collected: ledger credit dated on the
--   collection date, plus a receipt.
-- * Bills are saved as pending approval (approve -> pay as usual). A
--   category not found is created.
-- * Every row gets a reference made from its contents, so importing the
--   same file twice skips the rows already imported (status 'duplicate').
-- * A bad row is reported and skipped; the other rows still import.
-- * dry_run = true runs everything and rolls it back, so the preview is
--   exactly what the import will do (no receipt numbers are used).
-- =====================================================================

create or replace function public.import_clean_phone(p_phone text)
returns text
language sql
immutable
as $$
  select case
           when d is null or d = '' then null
           when length(d) = 12 and d like '91%' then right(d, 10)
           when length(d) = 11 and d like '0%' then right(d, 10)
           when length(d) between 6 and 15 then d
           else null
         end
    from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) s;
$$;

-- Donor of a festival with this phone, else with this name (when the
-- phones don't conflict). Oldest record first.
create or replace function public.import_find_donor(p_festival uuid, p_name text, p_phone text)
returns uuid
language plpgsql
stable
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_festival is null then
    return null;
  end if;
  if p_phone is not null then
    select d.id into v_id
      from public.donors d
     where d.festival_id = p_festival
       and d.phone is not null
       and right(regexp_replace(d.phone, '\D', '', 'g'), 10) = right(p_phone, 10)
     order by d.created_at
     limit 1;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  select d.id into v_id
    from public.donors d
   where d.festival_id = p_festival
     and lower(trim(d.full_name)) = lower(trim(p_name))
     and (p_phone is null or d.phone is null)
   order by d.created_at
   limit 1;
  return v_id;
end;
$$;

create or replace function public.import_records_apply(p_festival uuid, p_kind text, p_rows jsonb, p_dry_run boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cur       public.festivals;
  v_fest      public.festivals;
  v_prev      public.festivals;
  v_next      public.festivals;
  v_base      text;
  v_today     date := (now() at time zone 'Asia/Kolkata')::date;
  v_max_year  int;
  v_found     text;
  v_years     jsonb := '{}';
  v_created   jsonb := '[]';
  v_seen      jsonb := '{}';
  v_out       jsonb := '[]';
  v_row       jsonb;
  v_i         int;
  v_year      int;
  v_date      date;
  v_on        date;
  v_name      text;
  v_phone     text;
  v_amount    bigint;
  v_mode      text;
  v_key       text;
  v_occ       int;
  v_ref       text;
  v_donor     uuid;
  v_donor_new boolean;
  v_link      uuid;
  v_col       public.collections;
  v_cat       uuid;
  v_cat_name  text;
  v_cat_new   boolean;
  v_exp       public.expenses;
  v_new_id    uuid;
begin
  select * into v_cur from public.festivals where id = p_festival;
  v_max_year := greatest(extract(year from v_today)::int, v_cur.year);
  v_base := trim(regexp_replace(v_cur.name, '\s*\m(19|20)[0-9]{2}\M', '', 'g'));
  if length(v_base) < 2 then
    v_base := 'Festival';
  end if;

  -- Pass 1: the festival of every year in the file (created when missing).
  for v_row in select e from jsonb_array_elements(p_rows) e loop
    -- only rows that pass the checks below create a year
    continue when coalesce((v_row->>'amount_paise')::bigint, 0) <= 0
               or coalesce(trim(v_row->>case when p_kind = 'chandha' then 'name' else 'title' end), '') = ''
               or (v_row->>'date')::date > v_today
               or coalesce(nullif(trim(coalesce(v_row->>'payment_mode', '')), ''), 'cash')
                    not in ('cash', 'upi', 'bank_transfer', 'cheque');
    v_year := coalesce((v_row->>'year')::int, extract(year from (v_row->>'date')::date)::int, v_cur.year);
    continue when v_year not between 2000 and v_max_year or v_years ? v_year::text;

    select * into v_fest
      from public.festivals
     where series_id = v_cur.series_id and year = v_year
     order by start_date
     limit 1;
    if not found then
      v_fest := public.create_festival(
        case when v_cur.name ~ '\m(19|20)[0-9]{2}\M'
             then regexp_replace(v_cur.name, '\m(19|20)[0-9]{2}\M', v_year::text)
             else v_base || ' ' || v_year end,
        v_year,
        (v_cur.start_date + make_interval(years => v_year - v_cur.year))::date,
        (v_cur.end_date + make_interval(years => v_year - v_cur.year))::date,
        v_cur.location,
        (v_cur.festival_date + make_interval(years => v_year - v_cur.year))::date,
        0,
        false
      );
      -- the years around it, in this series
      select * into v_prev from public.festivals
       where series_id = v_cur.series_id and year < v_year order by year desc, start_date desc limit 1;
      select * into v_next from public.festivals
       where series_id = v_cur.series_id and year > v_year order by year, start_date limit 1;
      update public.festivals
         set series_id = v_cur.series_id, previous_festival_id = v_prev.id
       where id = v_fest.id
      returning * into v_fest;
      if v_next.id is not null then
        update public.festivals set previous_festival_id = v_fest.id where id = v_next.id;
      end if;

      insert into public.festival_members (festival_id, user_id, role_code)
      select v_fest.id, m.user_id, m.role_code
        from public.festival_members m
       where m.festival_id = v_cur.id and m.is_active and m.user_id <> auth.uid()
      on conflict do nothing;
      insert into public.expense_categories (festival_id, name, color)
      select v_fest.id, o.name, o.color
        from public.expense_categories o
       where o.festival_id = v_cur.id
         and not exists (select 1 from public.expense_categories n
                          where n.festival_id = v_fest.id and lower(n.name) = lower(o.name));

      v_created := v_created || jsonb_build_object('year', v_year, 'name', v_fest.name, 'id', v_fest.id);
    end if;
    v_years := v_years || jsonb_build_object(v_year::text, v_fest.id);
  end loop;

  -- Pass 2: the rows. A failing row rolls back alone and is reported.
  for v_row, v_i in select e.value, e.ord::int from jsonb_array_elements(p_rows) with ordinality e(value, ord) loop
    begin
      v_amount := (v_row->>'amount_paise')::bigint;
      v_date   := (v_row->>'date')::date;
      v_year   := coalesce((v_row->>'year')::int, extract(year from v_date)::int, v_cur.year);
      v_mode   := nullif(trim(coalesce(v_row->>'payment_mode', '')), '');

      if coalesce(v_amount, 0) <= 0 or v_amount > 100000000000 then
        raise exception 'Amount is missing or not more than zero';
      end if;
      if v_year not between 2000 and v_max_year then
        raise exception 'Year % is not valid (must be % or earlier)', v_year, v_max_year;
      end if;
      if v_date > v_today then
        raise exception 'Date % is in the future', to_char(v_date, 'DD-MM-YYYY');
      end if;
      if v_mode is not null and v_mode not in ('cash', 'upi', 'bank_transfer', 'cheque') then
        raise exception 'Payment mode must be cash, upi, bank_transfer or cheque';
      end if;
      select * into v_fest from public.festivals where id = (v_years->>v_year::text)::uuid;
      if not found then
        raise exception 'No festival for year %', v_year;
      end if;
      v_on := coalesce(v_date, least(coalesce(v_fest.festival_date, v_fest.start_date), v_today));

      if p_kind = 'chandha' then
        v_name  := trim(coalesce(v_row->>'name', ''));
        v_phone := public.import_clean_phone(v_row->>'phone');
        if v_name = '' then
          raise exception 'Donor name is missing';
        end if;
        if length(v_name) > 120 then
          raise exception 'Donor name is too long';
        end if;

        v_key := v_fest.id || '|' || coalesce(right(v_phone, 10), lower(v_name)) || '|' || v_amount || '|' || coalesce(v_date::text, '-');
        v_occ := coalesce((v_seen->>v_key)::int, 0) + 1;
        v_seen := v_seen || jsonb_build_object(v_key, v_occ);
        v_ref := 'CH-I' || upper(substr(md5(v_key || '|' || v_occ), 1, 9));

        if exists (select 1 from public.collections where reference = v_ref) then
          v_out := v_out || jsonb_build_object(
            'row', v_i, 'status', 'duplicate', 'year', v_year, 'festival', v_fest.name,
            'name', v_name, 'amount_paise', v_amount, 'reference', v_ref,
            'message', 'Already imported earlier');
          continue;
        end if;

        v_donor := public.import_find_donor(v_fest.id, v_name, v_phone);
        v_donor_new := v_donor is null;
        if v_donor_new then
          v_link := public.import_find_donor(v_fest.previous_festival_id, v_name, v_phone);
          insert into public.donors (festival_id, full_name, phone, area, previous_donor_id, created_by)
          values (v_fest.id, v_name, v_phone, nullif(trim(coalesce(v_row->>'area', '')), ''), v_link, auth.uid())
          returning id into v_donor;
          -- the same person next year, if already there and not linked
          v_link := public.import_find_donor(
                      (select n.id from public.festivals n where n.previous_festival_id = v_fest.id limit 1),
                      v_name, v_phone);
          if v_link is not null then
            update public.donors set previous_donor_id = v_donor
             where id = v_link and previous_donor_id is null;
          end if;
          v_link := (select previous_donor_id from public.donors where id = v_donor);
        else
          -- fill in what the donor record is missing
          update public.donors
             set phone = coalesce(phone, v_phone),
                 area  = coalesce(area, nullif(trim(coalesce(v_row->>'area', '')), ''))
           where id = v_donor and (phone is null and v_phone is not null
                                   or area is null and nullif(trim(coalesce(v_row->>'area', '')), '') is not null);
        end if;

        insert into public.collections
          (festival_id, donor_id, amount_paise, payment_mode, status, reference, collected_by, collected_on,
           verified_by, verified_at, notes)
        values
          (v_fest.id, v_donor, v_amount, coalesce(v_mode, 'cash'), 'received', v_ref, auth.uid(), v_on,
           auth.uid(), now(), coalesce(nullif(trim(coalesce(v_row->>'notes', '')), ''), 'Imported from file'))
        returning * into v_col;

        insert into public.transactions
          (festival_id, direction, amount_paise, source_type, source_id, reference, description, payment_mode,
           transaction_date, created_by)
        values
          (v_fest.id, 'credit', v_amount, 'collection', v_col.id, 'COL:' || v_col.id, 'Chandha from ' || v_name,
           v_col.payment_mode, v_on, auth.uid());

        if not p_dry_run then
          perform public.issue_receipt(v_fest.id, 'collection', v_col.id, v_name, v_amount, v_col.payment_mode);
        end if;

        v_out := v_out || jsonb_build_object(
          'row', v_i, 'status', 'ok', 'year', v_year, 'festival', v_fest.name,
          'festival_new', exists (select 1 from jsonb_array_elements(v_created) c where c->>'id' = v_fest.id::text),
          'name', v_name, 'phone', v_phone, 'donor', case when v_donor_new then 'new' else 'existing' end,
          'linked_previous', v_donor_new and v_link is not null,
          'amount_paise', v_amount, 'date', v_on, 'reference', v_ref, 'id', v_col.id,
          'message', case when v_occ > 1 then 'Same donor, amount and date as an earlier row: check it is not typed twice' end);

      else
        v_name := trim(coalesce(v_row->>'title', ''));
        if length(v_name) < 2 then
          raise exception 'Bill title is missing';
        end if;
        if length(v_name) > 160 then
          raise exception 'Bill title is too long';
        end if;

        v_key := v_fest.id || '|' || lower(v_name) || '|' || v_amount || '|' || coalesce(v_date::text, '-')
                 || '|' || lower(trim(coalesce(v_row->>'vendor', '')));
        v_occ := coalesce((v_seen->>v_key)::int, 0) + 1;
        v_seen := v_seen || jsonb_build_object(v_key, v_occ);
        v_ref := 'EX-I' || upper(substr(md5(v_key || '|' || v_occ), 1, 9));

        if exists (select 1 from public.expenses where reference = v_ref) then
          v_out := v_out || jsonb_build_object(
            'row', v_i, 'status', 'duplicate', 'year', v_year, 'festival', v_fest.name,
            'name', v_name, 'amount_paise', v_amount, 'reference', v_ref,
            'message', 'Already imported earlier');
          continue;
        end if;

        v_cat_name := nullif(trim(coalesce(v_row->>'category', '')), '');
        v_cat_new := false;
        v_cat := null;
        if v_cat_name is not null then
          select id, name into v_cat, v_found from public.expense_categories
           where festival_id = v_fest.id and lower(name) = lower(v_cat_name);
          if v_cat is not null then
            v_cat_name := v_found;
          else
            if length(v_cat_name) not between 2 and 60 then
              raise exception 'Category name must be 2 to 60 letters';
            end if;
            insert into public.expense_categories (festival_id, name, color)
            values (v_fest.id, v_cat_name, '#64748b')
            returning id into v_cat;
            v_cat_new := true;
          end if;
        else
          select id, name into v_cat, v_cat_name from public.expense_categories
           where festival_id = v_fest.id
           order by (lower(name) = 'miscellaneous') desc, created_at
           limit 1;
          if v_cat is null then
            insert into public.expense_categories (festival_id, name, color)
            values (v_fest.id, 'Miscellaneous', '#64748b')
            returning id, name into v_cat, v_cat_name;
            v_cat_new := true;
          end if;
        end if;

        insert into public.expenses
          (festival_id, category_id, title, vendor, description, amount_paise, expense_date, status,
           payment_mode, reference, submitted_by)
        values
          (v_fest.id, v_cat, v_name, nullif(trim(coalesce(v_row->>'vendor', '')), ''),
           coalesce(nullif(trim(coalesce(v_row->>'notes', '')), ''), 'Imported from file'),
           v_amount, v_on, 'pending', v_mode, v_ref, auth.uid())
        returning * into v_exp;

        v_out := v_out || jsonb_build_object(
          'row', v_i, 'status', 'ok', 'year', v_year, 'festival', v_fest.name,
          'festival_new', exists (select 1 from jsonb_array_elements(v_created) c where c->>'id' = v_fest.id::text),
          'name', v_name, 'category', v_cat_name, 'category_new', v_cat_new,
          'amount_paise', v_amount, 'date', v_on, 'reference', v_ref, 'id', v_exp.id,
          'message', case when v_occ > 1 then 'Same bill, amount and date as an earlier row: check it is not typed twice' end);
      end if;
    exception when others then
      v_out := v_out || jsonb_build_object('row', v_i, 'status', 'error', 'message', sqlerrm);
    end;
  end loop;

  return jsonb_build_object('rows', v_out, 'festivals_created', v_created);
end;
$$;

create or replace function public.import_records(p_festival uuid, p_kind text, p_rows jsonb, p_dry_run boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public.require_permission(p_festival, 'settings.manage');
  if p_kind not in ('chandha', 'expense') then
    raise exception 'Import type must be chandha or expense' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'The file has no rows to import' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 2000 then
    raise exception 'Import at most 2000 rows at a time' using errcode = '22023';
  end if;

  if not p_dry_run then
    return public.import_records_apply(p_festival, p_kind, p_rows, false);
  end if;

  -- Preview: do the real work, then roll all of it back.
  begin
    v_result := public.import_records_apply(p_festival, p_kind, p_rows, true);
    raise exception 'preview only' using errcode = 'VFDRY';
  exception when sqlstate 'VFDRY' then
    return v_result;
  end;
end;
$$;

revoke all on function public.import_clean_phone(text) from public, anon;
revoke all on function public.import_find_donor(uuid, text, text) from public, anon, authenticated;
revoke all on function public.import_records_apply(uuid, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.import_records(uuid, text, jsonb, boolean) from public, anon;
grant execute on function public.import_clean_phone(text) to authenticated;
grant execute on function public.import_records(uuid, text, jsonb, boolean) to authenticated;

notify pgrst, 'reload schema';
