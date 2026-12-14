-- =====================================================================
-- Dummy LAST YEAR for trying "Compare years" and "Gave last year": creates
-- the previous year's festival (same donors, finished, not active) and links
-- it as the previous year of the most recent festival that has donors
-- (normally the one dummy_data.sql filled). DEMO ONLY. Run it as the
-- `postgres` user (SQL Editor or psql) after dummy_data.sql.
--
-- * 92 of this year's 100 donors gave last year too (same phone numbers),
--   plus 6 people who gave only last year; 8 donors are new this year.
-- * Everything goes through the app's database functions, then timestamps
--   are moved back into last year's period (as in dummy_data.sql).
-- * Linking does not move money: this year's ledger is not changed.
-- * Which festival is active does not change.
-- * Safe to re-run: does nothing if that festival already has a previous year.
-- =====================================================================
do $$
declare
  v_cur     public.festivals;
  v_prev    uuid;
  v_admin   uuid;
  v_start   date;
  v_end     date;
  v_chavithi date;
  v_donor   uuid;
  v_col     uuid;
  v_auc     uuid;
  v_exp     uuid;
  v_cat     uuid;
  v_mode    text;
  i         int;
  firsts   text[] := array['Ramesh','Suresh','Lakshmi','Venkatesh','Srinivas','Padma','Kiran','Anitha','Ravi','Sravani',
                             'Mahesh','Divya','Naresh','Swathi','Prasad','Kavya','Rajesh','Bhavani','Harish','Madhavi',
                             'Sai','Deepika','Gopal','Sunitha','Vamsi'];
  lasts    text[] := array['Reddy','Rao','Sharma','Naidu','Goud','Chowdary','Varma','Kumar','Yadav','Shetty',
                             'Prasad','Murthy','Raju','Patel','Achari','Sastry','Babu','Gupta','Nair','Iyer'];
  areas    text[] := array['Gandhi Nagar','Main Street','Temple Road','Railway Colony','Vidya Nagar',
                             'Market Area','Lake View','Teachers Colony'];
  amounts  int[]  := array[11600, 20100, 25100, 50100, 50100, 100100, 100100, 111600, 111600, 200100,
                             211600, 250000, 300000, 500100, 1011600, 151600, 75100, 101600, 201600, 51600];
  modes    text[] := array['cash','cash','upi','cash','upi','cash','cash','bank_transfer','upi','cash'];
  r        record;
begin
  select * into v_cur from public.festivals f
  where exists (select 1 from public.donors d where d.festival_id = f.id)
  order by f.is_active desc, f.start_date desc, f.created_at desc limit 1;
  if v_cur.id is null then raise exception 'Run dummy_data.sql first, so there are donors to carry over.'; end if;
  if v_cur.previous_festival_id is not null then
    raise notice 'Festival % already has a previous year: nothing added.', v_cur.name;
    return;
  end if;

  select user_id into v_admin from public.festival_members
  where festival_id = v_cur.id and role_code = 'admin' and is_active order by created_at limit 1;
  if v_admin is null then raise exception 'The festival has no active admin.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  v_start    := (v_cur.start_date - interval '1 year')::date;
  v_end      := (v_cur.end_date - interval '1 year')::date;
  v_chavithi := least(v_end, greatest(v_start, date '2025-08-27' + (v_cur.year - 1 - 2025) * 365));

  select id into v_prev from public.create_festival(
    regexp_replace(v_cur.name, v_cur.year::text, (v_cur.year - 1)::text) ||
      case when position(v_cur.year::text in v_cur.name) = 0 then ' ' || (v_cur.year - 1) else '' end,
    v_cur.year - 1, v_start, v_end, v_cur.location, v_chavithi, 1250000, false);

  -- The same committee
  insert into public.festival_members (festival_id, user_id, role_code)
  select v_prev, user_id, role_code from public.festival_members
  where festival_id = v_cur.id and is_active and user_id <> v_admin
  on conflict do nothing;

  update public.expense_categories set budget_paise = case name
      when 'Idol & Decoration' then 4500000 when 'Pandal & Tent' then 3500000
      when 'Lighting & Sound'  then 3000000 when 'Prasadam & Food' then 3000000
      when 'Pooja Samagri'     then 700000  when 'Cultural Events' then 1500000
      when 'Immersion'         then 1800000 else 1000000 end
  where festival_id = v_prev;

  -- ---------------------------------------------------------------- donors + Chandha
  -- i 1..92: same people as this year (same name formula and phone);
  -- i 101..106: gave only last year.
  for i in select g from generate_series(1, 92) g union all select g from generate_series(101, 106) g loop
    insert into public.donors (festival_id, full_name, phone, area, created_by)
    values (v_prev,
            firsts[1 + (i - 1) % 25] || ' ' || lasts[1 + ((i - 1) * 7 + (i - 1) / 25) % 20],
            case when i <= 100 then '98480' || lpad(i::text, 5, '0') else '98481' || lpad(i::text, 5, '0') end,
            areas[1 + (i * 3) % 8],
            v_admin)
    returning id into v_donor;

    continue when i % 15 = 0;                                   -- on the list, but did not give

    v_mode := modes[1 + (i * 3) % 10];
    insert into public.collections (festival_id, donor_id, amount_paise, payment_mode, payment_reference,
                                    collected_by, collected_on)
    values (v_prev, v_donor, amounts[1 + (i * 17) % 20], v_mode,
            case v_mode when 'upi' then 'UPI' || lpad((318230 + i * 41)::text, 9, '0')
                        when 'bank_transfer' then 'NEFT' || lpad((8120 + i)::text, 8, '0') end,
            v_admin,
            least(v_end, greatest(v_start, v_chavithi - 26 + (i * 37) % 30)))
    returning id into v_col;
    perform public.verify_collection(v_col);
  end loop;

  -- ---------------------------------------------------------------- auctions
  for r in select * from (values
      (1, 'Ganesh Laddu (21 kg)', 'The main laddu offered to Lord Ganesha', 2000000, array[2100000, 2600000, 3300000, 4111600],
          array['Mahesh Goud','Srinivas Reddy','Rajesh Naidu','Srinivas Reddy']),
      (2, 'Silver Kalash',        'Kalash used in the daily pooja',          500000, array[550000, 811600],
          array['Padma Rao','Lakshmi Sharma'])
    ) as a(n, item, descr, base, bids, names)
  loop
    insert into public.auctions (festival_id, item_name, description, base_price_paise, auction_date, created_by)
    values (v_prev, r.item, r.descr, r.base, v_chavithi + 18, v_admin) returning id into v_auc;
    for i in 1..array_length(r.bids, 1) loop
      insert into public.auction_bids (auction_id, bidder_name, bidder_phone, amount_paise, created_by)
      values (v_auc, r.names[i], '99590' || lpad((r.n * 10 + i)::text, 5, '0'), r.bids[i], v_admin);
    end loop;
    perform public.close_auction(v_auc);
    perform public.record_auction_payment(v_auc, 'cash', null);
  end loop;

  -- ---------------------------------------------------------------- expenses (all paid: the year is closed)
  for r in select * from (values
      ('Idol & Decoration', 'Ganesh idol (8 ft, clay)',         'Sri Lakshmi Idol Works', 4000000, -12, 'bank_transfer'),
      ('Pandal & Tent',     'Pandal structure and tent',        'Sai Tent House',         2900000,  -5, 'bank_transfer'),
      ('Lighting & Sound',  'LED lighting and generator',       'Bright Lights Co.',      1600000,  -2, 'upi'),
      ('Lighting & Sound',  'Sound system for 9 days',          'DJ Ravi Sounds',         1000000,  -1, 'upi'),
      ('Prasadam & Food',   'Annadanam: 1,200 plates',          'Annapurna Caterers',     1850000,   5, 'bank_transfer'),
      ('Pooja Samagri',     'Pooja items and flowers',          'Pushpa Flower Mart',      480000,   2, 'cash'),
      ('Cultural Events',   'Bhajan programme',                 'Sri Rama Bhajan Mandali', 600000,   6, 'cash'),
      ('Immersion',         'Immersion lorry and band',         'Sri Durga Transports',   1300000,  10, 'cash')
    ) as e(cat, title, vendor, amount, day, paymode)
  loop
    select id into v_cat from public.expense_categories where festival_id = v_prev and name = r.cat;
    insert into public.expenses (festival_id, category_id, title, vendor, amount_paise, expense_date, submitted_by)
    values (v_prev, v_cat, r.title, r.vendor, r.amount, least(v_end, greatest(v_start, v_chavithi + r.day)), v_admin)
    returning id into v_exp;
    perform public.decide_expense(v_exp, 'approved', null);
    perform public.pay_expense(v_exp, r.paymode, null);
  end loop;

  -- ---------------------------------------------------------------- move dates into last year
  execute 'alter table public.festivals          disable trigger user';
  execute 'alter table public.festival_members   disable trigger user';
  execute 'alter table public.expense_categories disable trigger user';
  execute 'alter table public.collections        disable trigger user';
  execute 'alter table public.donors             disable trigger user';
  execute 'alter table public.transactions       disable trigger user';
  execute 'alter table public.receipts           disable trigger user';
  execute 'alter table public.auctions           disable trigger user';
  execute 'alter table public.auction_bids       disable trigger user';
  execute 'alter table public.expenses           disable trigger user';
  execute 'alter table public.approvals          disable trigger user';
  execute 'alter table public.audit_logs         disable trigger user';

  update public.festivals set created_at = v_start + time '09:00', updated_at = v_start + time '09:00' where id = v_prev;
  update public.festival_members set created_at = v_start + time '09:00' where festival_id = v_prev;
  update public.expense_categories set created_at = v_start + time '09:00' where festival_id = v_prev;

  update public.collections c set
    created_at  = c.collected_on + time '09:30' + make_interval(mins => abs(hashtext(c.id::text)) % 600),
    verified_at = least(c.collected_on + (abs(hashtext(c.id::text)) % 3), v_end) + time '19:15',
    updated_at  = least(c.collected_on + (abs(hashtext(c.id::text)) % 3), v_end) + time '19:15'
  where c.festival_id = v_prev;

  update public.donors d set created_at = coalesce(
           (select min(c.created_at) from public.collections c where c.donor_id = d.id), v_start + time '10:00'),
         updated_at = coalesce(
           (select min(c.created_at) from public.collections c where c.donor_id = d.id), v_start + time '10:00')
  where d.festival_id = v_prev;

  update public.transactions t set created_at = c.verified_at, transaction_date = c.verified_at::date
  from public.collections c where t.source_type = 'collection' and t.source_id = c.id and t.festival_id = v_prev;
  update public.receipts rc set issued_at = c.verified_at
  from public.collections c where rc.source_type = 'collection' and rc.source_id = c.id and rc.festival_id = v_prev;

  update public.auctions a set created_at = a.auction_date + time '18:00', updated_at = a.auction_date + 1 + time '10:30',
         paid_at = a.auction_date + 1 + time '10:30'
  where a.festival_id = v_prev;
  update public.auction_bids b set created_at = a.auction_date + time '19:00' + make_interval(mins => 4 * (
           select count(*) from public.auction_bids b2 where b2.auction_id = b.auction_id and b2.amount_paise < b.amount_paise)::int)
  from public.auctions a where a.id = b.auction_id and a.festival_id = v_prev;
  update public.transactions t set created_at = a.paid_at, transaction_date = a.paid_at::date
  from public.auctions a where t.source_type = 'auction' and t.source_id = a.id and t.festival_id = v_prev;
  update public.receipts rc set issued_at = a.paid_at
  from public.auctions a where rc.source_type = 'auction' and rc.source_id = a.id and rc.festival_id = v_prev;

  update public.expenses e set
    created_at  = e.expense_date + time '11:00',
    approved_at = least(e.expense_date + 1, v_end) + time '12:00',
    paid_at     = least(e.expense_date + 1, v_end) + time '16:00',
    updated_at  = least(e.expense_date + 1, v_end) + time '16:00'
  where e.festival_id = v_prev;
  update public.approvals ap set created_at = e.approved_at
  from public.expenses e where ap.expense_id = e.id and e.festival_id = v_prev;
  update public.transactions t set created_at = e.paid_at, transaction_date = e.paid_at::date
  from public.expenses e where t.source_type = 'expense' and t.source_id = e.id and t.festival_id = v_prev;

  update public.transactions set created_at = v_start + time '09:00', transaction_date = v_start
  where source_type = 'opening' and festival_id = v_prev;

  update public.audit_logs l set created_at = coalesce(
      case l.table_name
        when 'festivals'          then v_start + time '09:00'
        when 'festival_members'   then v_start + time '09:00'
        when 'expense_categories' then v_start + time '09:00'
        when 'donors'       then (select created_at from public.donors where id = l.record_id)
        when 'collections'  then (select case when l.action = 'INSERT' then created_at else verified_at end
                                  from public.collections where id = l.record_id)
        when 'transactions' then (select created_at from public.transactions where id = l.record_id)
        when 'receipts'     then (select issued_at from public.receipts where id = l.record_id)
        when 'auctions'     then (select case when l.action = 'INSERT' then created_at else coalesce(paid_at, updated_at) end
                                  from public.auctions where id = l.record_id)
        when 'auction_bids' then (select created_at from public.auction_bids where id = l.record_id)
        when 'expenses'     then (select case when l.action = 'INSERT' then created_at else coalesce(paid_at, approved_at) end
                                  from public.expenses where id = l.record_id)
        when 'approvals'    then (select created_at from public.approvals where id = l.record_id)
      end, l.created_at)
  where l.festival_id = v_prev;

  execute 'alter table public.festivals          enable trigger user';
  execute 'alter table public.festival_members   enable trigger user';
  execute 'alter table public.expense_categories enable trigger user';
  execute 'alter table public.collections        enable trigger user';
  execute 'alter table public.donors             enable trigger user';
  execute 'alter table public.transactions       enable trigger user';
  execute 'alter table public.receipts           enable trigger user';
  execute 'alter table public.auctions           enable trigger user';
  execute 'alter table public.auction_bids       enable trigger user';
  execute 'alter table public.expenses           enable trigger user';
  execute 'alter table public.approvals          enable trigger user';
  execute 'alter table public.audit_logs         enable trigger user';

  -- Link: same series, previous_festival_id, donors matched by phone.
  perform public.link_previous_festival(v_cur.id, v_prev);

  raise notice 'Previous year % added and linked to %', v_prev, v_cur.name;
end
$$;
