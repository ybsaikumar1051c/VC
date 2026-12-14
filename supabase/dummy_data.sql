-- =====================================================================
-- Dummy data for trying the app: 100 donors with Chandha, 4 auctions and
-- 13 expenses, for the ACTIVE festival. DEMO ONLY: do not run on a festival
-- that holds real money. Run it as the `postgres` user (SQL Editor or psql).
--
-- Everything goes through the same database functions the app uses
-- (verify_collection, close_auction, pay_expense, ...), so the ledger,
-- receipts and audit log stay consistent. Afterwards the timestamps are moved
-- back into the festival period so charts and timelines look realistic.
-- Safe to re-run: it does nothing if the festival already has donors.
-- =====================================================================
do $$
declare
  v_fest   uuid;
  v_start  date;
  v_end    date;
  v_admin  uuid;
  v_donor  uuid;
  v_col    uuid;
  v_auc    uuid;
  v_exp    uuid;
  v_tx     uuid;
  v_cat    uuid;
  i        int;
  firsts   text[] := array['Ramesh','Suresh','Lakshmi','Venkatesh','Srinivas','Padma','Kiran','Anitha','Ravi','Sravani',
                             'Mahesh','Divya','Naresh','Swathi','Prasad','Kavya','Rajesh','Bhavani','Harish','Madhavi',
                             'Sai','Deepika','Gopal','Sunitha','Vamsi'];
  lasts    text[] := array['Reddy','Rao','Sharma','Naidu','Goud','Chowdary','Varma','Kumar','Yadav','Shetty',
                             'Prasad','Murthy','Raju','Patel','Achari','Sastry','Babu','Gupta','Nair','Iyer'];
  areas    text[] := array['Gandhi Nagar','Main Street','Temple Road','Railway Colony','Vidya Nagar',
                             'Market Area','Lake View','Teachers Colony'];
  amounts  int[]  := array[11600, 20100, 25100, 50100, 50100, 100100, 100100, 111600, 111600, 200100,
                             211600, 250000, 300000, 500100, 1011600, 151600, 75100, 101600, 201600, 51600];
  modes    text[] := array['cash','cash','upi','cash','upi','upi','cash','bank_transfer','upi','cash',
                             'cash','upi','cheque','upi','cash','bank_transfer','upi','cash','upi','cash'];
  v_mode   text;
  v_bids   int[];
  v_names  text[];
  r        record;
begin
  select id, start_date, end_date into v_fest, v_start, v_end
  from public.festivals order by is_active desc, created_at desc limit 1;
  if v_fest is null then raise exception 'Create a festival in the app first.'; end if;

  if exists (select 1 from public.donors where festival_id = v_fest) then
    raise notice 'Festival already has donors: dummy data not added.';
    return;
  end if;

  select user_id into v_admin from public.festival_members
  where festival_id = v_fest and role_code = 'admin' and is_active order by created_at limit 1;
  if v_admin is null then raise exception 'The festival has no active admin.'; end if;

  -- Act as the festival admin so auth.uid() and the permission checks work.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  -- Category budgets
  update public.expense_categories set budget_paise = case name
      when 'Idol & Decoration' then 5000000 when 'Pandal & Tent' then 4000000
      when 'Lighting & Sound'  then 3500000 when 'Prasadam & Food' then 3500000
      when 'Pooja Samagri'     then 800000  when 'Cultural Events' then 1800000
      when 'Immersion'         then 2000000 else 1200000 end
  where festival_id = v_fest;

  -- ---------------------------------------------------------------- donors + Chandha
  for i in 1..100 loop
    insert into public.donors (festival_id, full_name, phone, area, created_by)
    values (v_fest,
            firsts[1 + (i - 1) % 25] || ' ' || lasts[1 + ((i - 1) * 7 + (i - 1) / 25) % 20],
            '98480' || lpad(i::text, 5, '0'),
            areas[1 + (i * 3) % 8],
            v_admin)
    returning id into v_donor;

    v_mode := modes[1 + (i * 7) % 20];
    insert into public.collections (festival_id, donor_id, amount_paise, payment_mode, payment_reference,
                                    collected_by, collected_on, notes)
    values (v_fest, v_donor, amounts[1 + (i * 13) % 20], v_mode,
            case v_mode when 'upi' then 'UPI' || lpad((418230 + i * 37)::text, 9, '0')
                        when 'bank_transfer' then 'NEFT' || lpad((9120 + i)::text, 8, '0')
                        when 'cheque' then 'CHQ ' || (304500 + i) else null end,
            v_admin,
            least(v_end, greatest(v_start, date '2026-08-01' + (i * 41) % 44)),
            case when i % 17 = 0 then 'Collected door to door' end)
    returning id into v_col;

    if i % 11 = 0 then
      null;                                                     -- 9 left pending verification
    elsif i in (25, 62) then
      perform public.reject_collection(v_col, 'Payment not received in bank account');
    else
      perform public.verify_collection(v_col);                  -- credit + receipt
      if i = 40 then                                            -- one correction via reversal
        select id into v_tx from public.transactions where source_type = 'collection' and source_id = v_col;
        perform public.reverse_transaction(v_tx, 'Entered twice by mistake: duplicate of an earlier receipt');
      end if;
    end if;
  end loop;

  -- ---------------------------------------------------------------- auctions
  for r in select * from (values
      (1, 'Ganesh Laddu (21 kg)',   'The main laddu offered to Lord Ganesha', 2500000, date '2026-09-14', 'paid'),
      (2, 'Silver Kalash',          'Kalash used in the daily pooja',          500000, date '2026-09-14', 'paid'),
      (3, 'Small Laddu (5 kg)',     'Second laddu',                             500000, date '2026-09-15', 'closed'),
      (4, 'Ganesha Pattu Vastram',  'Silk cloth offered to the idol',           200000, date '2026-09-15', 'open')
    ) as a(n, item, descr, base, adate, final)
  loop
    insert into public.auctions (festival_id, item_name, description, base_price_paise, auction_date, created_by)
    values (v_fest, r.item, r.descr, r.base, r.adate, v_admin) returning id into v_auc;

    v_bids := case r.n when 1 then array[2600000, 3100000, 3600000, 4500000, 5111600]
                       when 2 then array[600000, 750000, 1011600]
                       when 3 then array[550000, 701600]
                       else array[250000, 311600] end;
    v_names := case r.n when 1 then array['Srinivas Reddy','Mahesh Goud','Srinivas Reddy','Rajesh Naidu','Venkatesh Chowdary']
                        when 2 then array['Padma Rao','Kiran Varma','Lakshmi Sharma']
                        when 3 then array['Harish Yadav','Sai Kumar']
                        else array['Bhavani Raju','Gopal Murthy'] end;
    for i in 1..array_length(v_bids, 1) loop
      insert into public.auction_bids (auction_id, bidder_name, bidder_phone, amount_paise, created_by)
      values (v_auc, v_names[i], '99590' || lpad((r.n * 10 + i)::text, 5, '0'), v_bids[i], v_admin);
    end loop;

    if r.final in ('closed', 'paid') then perform public.close_auction(v_auc); end if;
    if r.final = 'paid' then
      perform public.record_auction_payment(v_auc, case r.n when 1 then 'upi' else 'cash' end,
                                            case r.n when 1 then 'UPI552190044817' end);
    end if;
  end loop;

  -- ---------------------------------------------------------------- expenses
  for r in select * from (values
      ('Idol & Decoration', 'Ganesh idol (9 ft, eco-friendly clay)', 'Sri Lakshmi Idol Works', 4500000, date '2026-08-20', 'paid',     'bank_transfer'),
      ('Pandal & Tent',     'Pandal structure and tent',             'Sai Tent House',         3200000, date '2026-08-28', 'paid',     'bank_transfer'),
      ('Pandal & Tent',     'Chairs and carpets on rent',            'Sai Tent House',          450000, date '2026-09-08', 'paid',     'cash'),
      ('Lighting & Sound',  'LED lighting and generator',            'Bright Lights Co.',      1850000, date '2026-09-05', 'paid',     'upi'),
      ('Lighting & Sound',  'Sound system for 11 days',              'DJ Ravi Sounds',         1200000, date '2026-09-06', 'paid',     'upi'),
      ('Prasadam & Food',   'Annadanam: 1,500 plates',               'Annapurna Caterers',     2275000, date '2026-09-14', 'paid',     'bank_transfer'),
      ('Prasadam & Food',   'Daily prasadam ingredients',            'Venkat Kirana Stores',    680000, date '2026-09-10', 'paid',     'cash'),
      ('Pooja Samagri',     'Pooja items and flowers',               'Pushpa Flower Mart',      540000, date '2026-09-12', 'paid',     'cash'),
      ('Miscellaneous',     'Banners and printing',                  'Vijaya Printers',         320000, date '2026-08-25', 'paid',     'upi'),
      ('Cultural Events',   'Kuchipudi dance programme',             'Natya Kala Academy',     1500000, date '2026-09-16', 'approved', null),
      ('Immersion',         'Immersion lorry and crane',             'Sri Durga Transports',    900000, date '2026-09-22', 'pending',  null),
      ('Immersion',         'Band and drums for the procession',     'Sri Rama Band',           750000, date '2026-09-22', 'pending',  null),
      ('Miscellaneous',     'Fireworks',                             'Sivakasi Crackers',      1000000, date '2026-09-21', 'rejected', null)
    ) as e(cat, title, vendor, amount, edate, final, paymode)
  loop
    select id into v_cat from public.expense_categories where festival_id = v_fest and name = r.cat;
    insert into public.expenses (festival_id, category_id, title, vendor, amount_paise, expense_date, submitted_by)
    values (v_fest, v_cat, r.title, r.vendor, r.amount, r.edate, v_admin) returning id into v_exp;

    if r.final = 'rejected' then
      perform public.decide_expense(v_exp, 'rejected', 'Fireworks are not allowed under the ward guidelines');
    elsif r.final in ('approved', 'paid') then
      perform public.decide_expense(v_exp, 'approved', null);
      if r.final = 'paid' then
        perform public.pay_expense(v_exp, r.paymode, case r.paymode when 'upi' then 'UPI' || (700100 + length(r.title)) end);
      end if;
    end if;
  end loop;

  -- ---------------------------------------------------------------- move dates into the festival
  -- The functions above stamp everything with today's date. Rewrite the
  -- timestamps (triggers paused so the immutable ledger allows this one-off fix).
  execute 'alter table public.collections  disable trigger user';
  execute 'alter table public.donors       disable trigger user';
  execute 'alter table public.transactions disable trigger user';
  execute 'alter table public.receipts     disable trigger user';
  execute 'alter table public.auctions     disable trigger user';
  execute 'alter table public.auction_bids disable trigger user';
  execute 'alter table public.expenses     disable trigger user';
  execute 'alter table public.approvals    disable trigger user';
  execute 'alter table public.audit_logs   disable trigger user';

  update public.collections c set
    created_at  = c.collected_on + time '09:30' + make_interval(mins => (extract(epoch from c.created_at)::int % 600)),
    verified_at = case when c.verified_at is not null
                       then least(c.collected_on + (abs(hashtext(c.id::text)) % 3), date '2026-09-14') + time '19:15' end,
    updated_at  = coalesce(least(c.collected_on + 1, v_end) + time '20:00', c.updated_at)
  where c.festival_id = v_fest;

  update public.donors d set created_at = c.created_at, updated_at = c.created_at
  from public.collections c where c.donor_id = d.id and d.festival_id = v_fest;

  update public.transactions t set created_at = c.verified_at, transaction_date = c.verified_at::date
  from public.collections c where t.source_type = 'collection' and t.source_id = c.id and t.festival_id = v_fest;

  update public.receipts rc set issued_at = c.verified_at,
         cancelled_at = case when rc.cancelled_at is not null then timestamptz '2026-09-16 11:00+05:30' end
  from public.collections c where rc.source_type = 'collection' and rc.source_id = c.id and rc.festival_id = v_fest;

  update public.auctions a set
    created_at = a.auction_date + time '18:00',
    updated_at = a.auction_date + time '21:00',
    paid_at    = case when a.paid_at is not null then a.auction_date + 1 + time '10:30' end
  where a.festival_id = v_fest;

  update public.auction_bids b set created_at = a.auction_date + time '19:00' + make_interval(mins => 4 * (
           select count(*) from public.auction_bids b2 where b2.auction_id = b.auction_id and b2.amount_paise < b.amount_paise)::int)
  from public.auctions a where a.id = b.auction_id and a.festival_id = v_fest;

  update public.transactions t set created_at = a.paid_at, transaction_date = a.paid_at::date
  from public.auctions a where t.source_type = 'auction' and t.source_id = a.id and t.festival_id = v_fest;

  update public.receipts rc set issued_at = a.paid_at
  from public.auctions a where rc.source_type = 'auction' and rc.source_id = a.id and rc.festival_id = v_fest;

  update public.expenses e set
    created_at  = e.expense_date + time '11:00',
    approved_at = case when e.approved_at is not null then e.expense_date + 1 + time '12:00' end,
    paid_at     = case when e.paid_at is not null then e.expense_date + 2 + time '16:00' end,
    updated_at  = e.expense_date + 2 + time '16:00'
  where e.festival_id = v_fest;

  update public.approvals ap set created_at = e.expense_date + 1 + time '12:00'
  from public.expenses e where ap.expense_id = e.id and e.festival_id = v_fest;

  update public.transactions t set created_at = e.paid_at, transaction_date = e.paid_at::date
  from public.expenses e where t.source_type = 'expense' and t.source_id = e.id and t.festival_id = v_fest;

  update public.transactions t set created_at = timestamptz '2026-09-16 11:00+05:30', transaction_date = date '2026-09-16'
  where t.source_type = 'reversal' and t.festival_id = v_fest;

  -- Audit entries follow the record they describe
  update public.audit_logs l set created_at = coalesce(
      case l.table_name
        when 'donors'       then (select created_at from public.donors where id = l.record_id)
        when 'collections'  then (select case when l.action = 'INSERT' then created_at
                                              else coalesce(verified_at, updated_at) end
                                  from public.collections where id = l.record_id)
        when 'transactions' then (select created_at from public.transactions where id = l.record_id)
        when 'receipts'     then (select coalesce(case when l.action = 'UPDATE' then cancelled_at end, issued_at)
                                  from public.receipts where id = l.record_id)
        when 'auctions'     then (select case when l.action = 'INSERT' then created_at
                                              else coalesce(paid_at, updated_at) end
                                  from public.auctions where id = l.record_id)
        when 'auction_bids' then (select created_at from public.auction_bids where id = l.record_id)
        when 'expenses'     then (select case when l.action = 'INSERT' then created_at
                                              else coalesce(paid_at, approved_at, updated_at) end
                                  from public.expenses where id = l.record_id)
        when 'approvals'    then (select created_at from public.approvals where id = l.record_id)
      end, l.created_at)
  where l.festival_id = v_fest;

  execute 'alter table public.collections  enable trigger user';
  execute 'alter table public.donors       enable trigger user';
  execute 'alter table public.transactions enable trigger user';
  execute 'alter table public.receipts     enable trigger user';
  execute 'alter table public.auctions     enable trigger user';
  execute 'alter table public.auction_bids enable trigger user';
  execute 'alter table public.expenses     enable trigger user';
  execute 'alter table public.approvals    enable trigger user';
  execute 'alter table public.audit_logs   enable trigger user';

  raise notice 'Dummy data added to festival %', v_fest;
end
$$;
