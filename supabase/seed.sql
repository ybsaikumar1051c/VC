-- =====================================================================
-- seed.sql — optional demo data for local development.
--
-- Prerequisite: create at least one user in Supabase Auth (Dashboard ->
-- Authentication -> Add user). The first auth user becomes the admin of
-- the demo festival. Safe to run once; it does nothing if a festival exists.
--
-- Run with:  supabase db reset   (applies migrations + this file)
--       or:  psql "$DATABASE_URL" -f supabase/seed.sql
-- =====================================================================

do $$
declare
  v_admin    uuid;
  v_festival uuid;
  v_donor    uuid;
  v_cat      uuid;
  v_auction  uuid;
  v_col      uuid;
  v_exp      uuid;
  v_names    text[] := array['Ramesh Reddy','Lakshmi Devi','Srinivas Rao','Padma Kumari','Venkatesh Naidu',
                             'Anjali Sharma','Krishna Murthy','Sai Teja','Divya Sri','Mahesh Babu'];
  v_areas    text[] := array['Main Street','Temple Road','Gandhi Nagar','Station Road','Lake View'];
  i int;
begin
  select id into v_admin from auth.users order by created_at limit 1;
  if v_admin is null then
    raise notice 'No auth users found - create a user first, then re-run seed.sql';
    return;
  end if;
  if exists (select 1 from public.festivals) then
    raise notice 'Festival already exists - skipping seed';
    return;
  end if;

  -- Act as the admin so auth.uid(), RLS-style checks and audit logs work.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  select id into v_festival from public.create_festival(
    'Vinayaka Chavithi 2026', 2026, date '2026-08-15', date '2026-09-30',
    'Sri Vinayaka Youth Association', date '2026-09-14', 1500000, true
  );

  for i in 1 .. array_length(v_names, 1) loop
    insert into public.donors (festival_id, full_name, phone, area, created_by)
    values (v_festival, v_names[i], '98480' || lpad((10000 + i * 137)::text, 5, '0'), v_areas[1 + (i % 5)], v_admin)
    returning id into v_donor;

    insert into public.collections (festival_id, donor_id, amount_paise, payment_mode, collected_by, collected_on)
    values (v_festival, v_donor, (2000 + i * 500) * 100, case when i % 3 = 0 then 'upi' else 'cash' end, v_admin,
            date '2026-09-01' + i)
    returning id into v_col;

    if i <= 7 then
      perform public.verify_collection(v_col);
    end if;
  end loop;

  insert into public.auctions (festival_id, item_name, description, base_price_paise, auction_date, created_by)
  values (v_festival, 'Ganesh Laddu (21 kg)', 'Main prasadam laddu', 1000000, date '2026-09-23', v_admin)
  returning id into v_auction;

  insert into public.auction_bids (auction_id, bidder_name, amount_paise, created_by) values
    (v_auction, 'Ramesh Reddy', 1100000, v_admin),
    (v_auction, 'Srinivas Rao', 1500000, v_admin),
    (v_auction, 'Venkatesh Naidu', 2100000, v_admin);

  select id into v_cat from public.expense_categories where festival_id = v_festival and name = 'Idol & Decoration';
  insert into public.expenses (festival_id, category_id, title, vendor, amount_paise, expense_date, submitted_by)
  values (v_festival, v_cat, 'Ganesh idol (9 ft)', 'Sri Sai Idol Works', 2500000, date '2026-09-05', v_admin)
  returning id into v_exp;
  perform public.decide_expense(v_exp, 'approved', 'Advance as agreed');
  perform public.pay_expense(v_exp, 'bank_transfer', 'NEFT-2026-0905');

  select id into v_cat from public.expense_categories where festival_id = v_festival and name = 'Lighting & Sound';
  insert into public.expenses (festival_id, category_id, title, vendor, amount_paise, expense_date, submitted_by)
  values (v_festival, v_cat, 'LED lighting - 10 days', 'Bright Lights', 1800000, date '2026-09-10', v_admin);

  raise notice 'Seeded demo festival %', v_festival;
end;
$$;
