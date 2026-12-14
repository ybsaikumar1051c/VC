-- =====================================================================
-- 009_security_policies.sql
-- Row Level Security. The backend forwards each user's JWT to PostgREST,
-- so these policies apply to every API request.
--
-- Summary:
--   * active festival members can read all data of their festival
--   * direct inserts are allowed only for "draft" records (pending status)
--   * status changes and ledger postings happen only through the
--     security-definer RPCs, which check permissions themselves
--   * transactions, receipts, approvals and audit logs have no write policy
-- =====================================================================

alter table public.users              enable row level security;
alter table public.festivals          enable row level security;
alter table public.roles              enable row level security;
alter table public.festival_members   enable row level security;
alter table public.donors             enable row level security;
alter table public.collections        enable row level security;
alter table public.auctions           enable row level security;
alter table public.auction_bids       enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses           enable row level security;
alter table public.approvals          enable row level security;
alter table public.transactions       enable row level security;
alter table public.receipts           enable row level security;
alter table public.file_attachments   enable row level security;
alter table public.audit_logs         enable row level security;

-- users ---------------------------------------------------------------
create policy users_select on public.users for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.festival_members mine
      join public.festival_members theirs on theirs.festival_id = mine.festival_id
      where mine.user_id = auth.uid() and mine.is_active and theirs.user_id = users.id
    )
  );
create policy users_update_self on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- festivals -----------------------------------------------------------
create policy festivals_select on public.festivals for select to authenticated
  using (public.is_festival_member(id));
create policy festivals_update on public.festivals for update to authenticated
  using (public.has_permission(id, 'settings.manage'))
  with check (public.has_permission(id, 'settings.manage'));

-- roles ---------------------------------------------------------------
create policy roles_select on public.roles for select to authenticated using (true);
create policy roles_update on public.roles for update to authenticated
  using (public.is_any_admin()) with check (public.is_any_admin() and code <> 'admin');

-- festival_members ----------------------------------------------------
create policy members_select on public.festival_members for select to authenticated
  using (public.is_festival_member(festival_id) or user_id = auth.uid());
create policy members_insert on public.festival_members for insert to authenticated
  with check (public.has_permission(festival_id, 'members.manage'));
create policy members_update on public.festival_members for update to authenticated
  using (public.has_permission(festival_id, 'members.manage') and user_id <> auth.uid())
  with check (public.has_permission(festival_id, 'members.manage'));

-- donors --------------------------------------------------------------
create policy donors_select on public.donors for select to authenticated
  using (public.is_festival_member(festival_id));
create policy donors_insert on public.donors for insert to authenticated
  with check (public.has_permission(festival_id, 'donors.manage') or public.has_permission(festival_id, 'collections.create'));
create policy donors_update on public.donors for update to authenticated
  using (public.has_permission(festival_id, 'donors.manage'))
  with check (public.has_permission(festival_id, 'donors.manage'));

-- collections ---------------------------------------------------------
create policy collections_select on public.collections for select to authenticated
  using (public.is_festival_member(festival_id));
create policy collections_insert on public.collections for insert to authenticated
  with check (
    public.has_permission(festival_id, 'collections.create')
    and status = 'pending' and verified_by is null and verified_at is null
    and collected_by = auth.uid()
  );

-- auctions ------------------------------------------------------------
create policy auctions_select on public.auctions for select to authenticated
  using (public.is_festival_member(festival_id));
create policy auctions_insert on public.auctions for insert to authenticated
  with check (
    public.has_permission(festival_id, 'auctions.manage')
    and status = 'open' and winning_bid_id is null and paid_at is null
  );

create policy bids_select on public.auction_bids for select to authenticated
  using (exists (select 1 from public.auctions a where a.id = auction_id and public.is_festival_member(a.festival_id)));
create policy bids_insert on public.auction_bids for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (select 1 from public.auctions a where a.id = auction_id and public.has_permission(a.festival_id, 'auctions.bid'))
  );

-- expense categories --------------------------------------------------
create policy categories_select on public.expense_categories for select to authenticated
  using (public.is_festival_member(festival_id));
create policy categories_insert on public.expense_categories for insert to authenticated
  with check (public.has_permission(festival_id, 'settings.manage') or public.has_permission(festival_id, 'expenses.approve'));
create policy categories_update on public.expense_categories for update to authenticated
  using (public.has_permission(festival_id, 'settings.manage') or public.has_permission(festival_id, 'expenses.approve'))
  with check (public.has_permission(festival_id, 'settings.manage') or public.has_permission(festival_id, 'expenses.approve'));

-- expenses ------------------------------------------------------------
create policy expenses_select on public.expenses for select to authenticated
  using (public.is_festival_member(festival_id));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (
    public.has_permission(festival_id, 'expenses.create')
    and status = 'pending' and approved_by is null and paid_by is null and paid_at is null
    and submitted_by = auth.uid()
  );

create policy approvals_select on public.approvals for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_festival_member(e.festival_id)));

-- ledger, receipts, files, audit --------------------------------------
create policy transactions_select on public.transactions for select to authenticated
  using (public.is_festival_member(festival_id));

create policy receipts_select on public.receipts for select to authenticated
  using (public.is_festival_member(festival_id));

create policy files_select on public.file_attachments for select to authenticated
  using (public.is_festival_member(festival_id));
create policy files_insert on public.file_attachments for insert to authenticated
  with check (public.is_festival_member(festival_id) and uploaded_by = auth.uid());

create policy audit_select on public.audit_logs for select to authenticated
  using (public.has_permission(festival_id, 'audit.view'));

-- =====================================================================
-- Grants
-- =====================================================================
-- Supabase grants ALL on new public tables to anon/authenticated by default
-- ("Grant API access to new tables automatically"). Start from nothing and
-- grant back only what the app needs, so the grants never depend on that setting.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, public;

grant select on all tables in schema public to authenticated;
grant insert on public.donors, public.collections, public.auctions, public.auction_bids,
                public.expense_categories, public.expenses, public.file_attachments,
                public.festival_members to authenticated;
grant update on public.users, public.festivals, public.roles, public.festival_members,
                public.donors, public.expense_categories to authenticated;
grant usage on sequence public.receipt_number_seq to authenticated;

-- Callable RPCs
grant execute on function
  public.is_festival_member(uuid),
  public.has_permission(uuid, text),
  public.is_any_admin(),
  public.create_festival(text, int, date, date, text, date, bigint, boolean),
  public.activate_festival(uuid),
  public.verify_collection(uuid),
  public.reject_collection(uuid, text),
  public.close_auction(uuid),
  public.cancel_auction(uuid),
  public.record_auction_payment(uuid, text, text),
  public.decide_expense(uuid, text, text),
  public.pay_expense(uuid, text, text),
  public.reverse_transaction(uuid, text),
  public.dashboard_summary(uuid),
  public.collection_report(uuid, date, date),
  public.expense_report(uuid, date, date),
  public.balance_sheet(uuid)
to authenticated;

-- Internal functions stay private (only callable from the definer RPCs above).
revoke execute on function public.post_ledger_entry(uuid, text, bigint, text, uuid, text, text, text, uuid) from authenticated;
revoke execute on function public.issue_receipt(uuid, text, uuid, text, bigint, text) from authenticated;
revoke execute on function public.seed_default_categories(uuid) from authenticated;
revoke execute on function public.require_permission(uuid, text) from authenticated;
