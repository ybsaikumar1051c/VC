-- =====================================================================
-- 005_expenses.sql
-- Expense lifecycle:
--   pending --decide_expense(approved)--> approved --pay_expense()--> paid
--   pending --decide_expense(rejected)--> rejected
--   paid --reverse_transaction()--> reversed
-- =====================================================================

create table public.expense_categories (
  id            uuid primary key default gen_random_uuid(),
  festival_id   uuid not null references public.festivals (id) on delete cascade,
  name          text not null check (length(trim(name)) between 2 and 60),
  color         text not null default '#f97316' check (color ~ '^#[0-9a-fA-F]{6}$'),
  budget_paise  bigint check (budget_paise is null or budget_paise >= 0),
  created_at    timestamptz not null default now()
);

create unique index expense_categories_unique_name on public.expense_categories (festival_id, lower(name));

create or replace function public.seed_default_categories(p_festival uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.expense_categories (festival_id, name, color) values
    (p_festival, 'Idol & Decoration', '#f97316'),
    (p_festival, 'Pooja Samagri',     '#eab308'),
    (p_festival, 'Prasadam & Food',   '#16a34a'),
    (p_festival, 'Lighting & Sound',  '#2563eb'),
    (p_festival, 'Pandal & Tent',     '#9333ea'),
    (p_festival, 'Cultural Events',   '#db2777'),
    (p_festival, 'Immersion',         '#0891b2'),
    (p_festival, 'Miscellaneous',     '#64748b')
  on conflict do nothing;
$$;

create table public.expenses (
  id                 uuid primary key default gen_random_uuid(),
  festival_id        uuid not null references public.festivals (id) on delete cascade,
  category_id        uuid not null references public.expense_categories (id),
  title              text not null check (length(trim(title)) between 2 and 160),
  vendor             text,
  description        text,
  amount_paise       bigint not null check (amount_paise > 0 and amount_paise <= 100000000000),
  expense_date       date not null default current_date,
  status             text not null default 'pending'
                       check (status in ('pending', 'approved', 'rejected', 'paid', 'reversed')),
  payment_mode       text check (payment_mode is null or payment_mode in ('cash', 'upi', 'bank_transfer', 'cheque')),
  payment_reference  text,
  reference          text not null unique
                       default 'EX-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  submitted_by       uuid references public.users (id) default auth.uid(),
  approved_by        uuid references public.users (id),
  approved_at        timestamptz,
  paid_by            uuid references public.users (id),
  paid_at            timestamptz,
  rejection_reason   text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index expenses_festival_status_idx on public.expenses (festival_id, status);
create index expenses_category_idx on public.expenses (category_id);

create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

create or replace function public.check_expense_category()
returns trigger
language plpgsql
as $$
begin
  if not exists (select 1 from public.expense_categories c where c.id = new.category_id and c.festival_id = new.festival_id) then
    raise exception 'Category does not belong to this festival';
  end if;
  return new;
end;
$$;

create trigger expenses_check_category
  before insert or update of category_id, festival_id on public.expenses
  for each row execute function public.check_expense_category();

create table public.approvals (
  id           uuid primary key default gen_random_uuid(),
  expense_id   uuid not null references public.expenses (id) on delete cascade,
  decision     text not null check (decision in ('approved', 'rejected')),
  remarks      text,
  decided_by   uuid references public.users (id) default auth.uid(),
  created_at   timestamptz not null default now()
);

create index approvals_expense_idx on public.approvals (expense_id);

-- Approve or reject a pending expense. Non-admin approvers cannot approve
-- their own submissions (segregation of duties).
create or replace function public.decide_expense(p_expense uuid, p_decision text, p_remarks text default null)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_expense public.expenses;
begin
  select * into v_expense from public.expenses where id = p_expense for update;
  if not found then
    raise exception 'Expense not found' using errcode = 'P0002';
  end if;
  perform public.require_permission(v_expense.festival_id, 'expenses.approve');

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decision must be approved or rejected';
  end if;
  if v_expense.status <> 'pending' then
    raise exception 'Only pending expenses can be decided (current: %)', v_expense.status;
  end if;
  if p_decision = 'approved'
     and v_expense.submitted_by = auth.uid()
     and not public.has_permission(v_expense.festival_id, '*') then
    raise exception 'You cannot approve an expense you submitted' using errcode = '42501';
  end if;
  if p_decision = 'rejected' and coalesce(trim(p_remarks), '') = '' then
    raise exception 'A reason is required to reject an expense';
  end if;

  insert into public.approvals (expense_id, decision, remarks) values (p_expense, p_decision, p_remarks);

  update public.expenses
     set status = p_decision,
         approved_by = case when p_decision = 'approved' then auth.uid() end,
         approved_at = case when p_decision = 'approved' then now() end,
         rejection_reason = case when p_decision = 'rejected' then p_remarks end
   where id = p_expense
  returning * into v_expense;

  return v_expense;
end;
$$;
