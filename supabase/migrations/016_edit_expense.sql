-- =====================================================================
-- 016: Expenses can be edited and moved between statuses from the list.
--
-- Bills keep their checks: approve (expenses.approve, never your own
-- unless admin) and pay (expenses.pay). New here:
--   * update_expense: edit a bill's details.
--       - a changed amount or category on an APPROVED bill sends it back to
--         pending, so it is approved again for what will actually be paid;
--       - editing a REJECTED bill resubmits it (back to pending);
--       - a PAID bill keeps its amount (the ledger already has it):
--         reverse the payment first.
--   * reopen_expense: approved / rejected -> pending.
--   * reverse_expense_payment: undo a paid bill with a reversal entry.
-- =====================================================================

create or replace function public.update_expense(p_expense uuid, p_changes jsonb)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exp     public.expenses;
  v_amount  bigint;
  v_cat     uuid;
  v_title   text;
  v_date    date;
  v_reapprove boolean := false;
begin
  select * into v_exp from public.expenses where id = p_expense for update;
  if not found then
    raise exception 'Expense not found' using errcode = 'P0002';
  end if;
  if not (public.has_permission(v_exp.festival_id, 'expenses.approve')
          or (public.has_permission(v_exp.festival_id, 'expenses.create') and v_exp.submitted_by = auth.uid())) then
    raise exception 'You can only edit expenses you submitted' using errcode = '42501';
  end if;
  if v_exp.status = 'reversed' then
    raise exception 'A reversed expense cannot be edited';
  end if;

  v_amount := coalesce((p_changes ->> 'amount_paise')::bigint, v_exp.amount_paise);
  v_cat    := coalesce((p_changes ->> 'category_id')::uuid, v_exp.category_id);
  v_title  := coalesce(nullif(trim(p_changes ->> 'title'), ''), v_exp.title);
  v_date   := coalesce((p_changes ->> 'expense_date')::date, v_exp.expense_date);

  if v_exp.status = 'paid' and v_amount <> v_exp.amount_paise then
    raise exception 'This bill is already paid. Reverse the payment first to change the amount.';
  end if;
  if v_date > (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Bill date cannot be in the future';
  end if;

  v_reapprove := (v_exp.status = 'approved' and (v_amount <> v_exp.amount_paise or v_cat <> v_exp.category_id))
                 or v_exp.status = 'rejected';

  update public.expenses
     set title        = v_title,
         vendor       = case when p_changes ? 'vendor' then nullif(trim(p_changes ->> 'vendor'), '') else vendor end,
         description  = case when p_changes ? 'description' then nullif(trim(p_changes ->> 'description'), '') else description end,
         amount_paise = v_amount,
         category_id  = v_cat,
         expense_date = v_date,
         status           = case when v_reapprove then 'pending' else status end,
         approved_by      = case when v_reapprove then null else approved_by end,
         approved_at      = case when v_reapprove then null else approved_at end,
         rejection_reason = case when v_reapprove then null else rejection_reason end
   where id = p_expense
  returning * into v_exp;

  return v_exp;
end;
$$;

create or replace function public.reopen_expense(p_expense uuid, p_reason text default null)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exp public.expenses;
begin
  select * into v_exp from public.expenses where id = p_expense for update;
  if not found then
    raise exception 'Expense not found' using errcode = 'P0002';
  end if;
  if v_exp.status not in ('approved', 'rejected') then
    raise exception 'Only approved or rejected expenses can go back to pending (current: %)', v_exp.status;
  end if;
  if not (public.has_permission(v_exp.festival_id, 'expenses.approve')
          or (v_exp.status = 'rejected' and v_exp.submitted_by = auth.uid()
              and public.has_permission(v_exp.festival_id, 'expenses.create'))) then
    raise exception 'You do not have permission to do this' using errcode = '42501';
  end if;

  update public.expenses
     set status = 'pending', approved_by = null, approved_at = null, rejection_reason = null
   where id = p_expense
  returning * into v_exp;
  return v_exp;
end;
$$;

create or replace function public.reverse_expense_payment(p_expense uuid, p_reason text)
returns public.expenses
language plpgsql
security definer
set search_path = public
as $$
declare
  v_exp public.expenses;
  v_tx  uuid;
begin
  select * into v_exp from public.expenses where id = p_expense for update;
  if not found then
    raise exception 'Expense not found' using errcode = 'P0002';
  end if;
  if v_exp.status <> 'paid' then
    raise exception 'Only paid expenses can be reversed (current: %)', v_exp.status;
  end if;
  select t.id into v_tx
    from public.transactions t
   where t.source_type = 'expense' and t.source_id = p_expense
     and not exists (select 1 from public.transactions r where r.reversal_of = t.id)
   limit 1;
  if v_tx is null then
    raise exception 'No ledger payment found for this expense';
  end if;
  -- checks transactions.reverse, needs a reason, marks the expense reversed
  perform public.reverse_transaction(v_tx, p_reason);
  select * into v_exp from public.expenses where id = p_expense;
  return v_exp;
end;
$$;

revoke all on function public.update_expense(uuid, jsonb) from public, anon;
revoke all on function public.reopen_expense(uuid, text) from public, anon;
revoke all on function public.reverse_expense_payment(uuid, text) from public, anon;
grant execute on function public.update_expense(uuid, jsonb) to authenticated;
grant execute on function public.reopen_expense(uuid, text) to authenticated;
grant execute on function public.reverse_expense_payment(uuid, text) to authenticated;
