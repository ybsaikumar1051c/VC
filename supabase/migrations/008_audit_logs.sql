-- =====================================================================
-- 008_audit_logs.sql
-- Every insert / update / delete on business tables is recorded with the
-- acting user (auth.uid() from the forwarded JWT). Audit rows are immutable.
-- =====================================================================

create table public.audit_logs (
  id              bigint generated always as identity primary key,
  festival_id     uuid,
  table_name      text not null,
  record_id       uuid,
  action          text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data        jsonb,
  new_data        jsonb,
  changed_fields  text[],
  actor_id        uuid,
  created_at      timestamptz not null default now()
);

create index audit_logs_festival_idx on public.audit_logs (festival_id, created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);

create or replace function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old      jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new      jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row      jsonb := coalesce(v_new, v_old);
  v_festival uuid;
  v_changed  text[];
begin
  if tg_table_name = 'festivals' then
    v_festival := (v_row ->> 'id')::uuid;
  elsif v_row ? 'festival_id' then
    v_festival := (v_row ->> 'festival_id')::uuid;
  elsif tg_table_name = 'auction_bids' then
    select festival_id into v_festival from public.auctions where id = (v_row ->> 'auction_id')::uuid;
  elsif tg_table_name = 'approvals' then
    select festival_id into v_festival from public.expenses where id = (v_row ->> 'expense_id')::uuid;
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(key order by key) into v_changed
    from jsonb_each(v_new) n
    where n.key <> 'updated_at' and n.value is distinct from v_old -> n.key;
    if v_changed is null then
      return new; -- nothing meaningful changed
    end if;
  end if;

  insert into public.audit_logs (festival_id, table_name, record_id, action, old_data, new_data, changed_fields, actor_id)
  values (
    v_festival, tg_table_name,
    case when tg_table_name = 'roles' then null else (v_row ->> 'id')::uuid end,
    tg_op, v_old, v_new, v_changed, auth.uid()
  );
  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'festivals', 'festival_members', 'roles', 'donors', 'collections', 'auctions', 'auction_bids',
    'expense_categories', 'expenses', 'approvals', 'transactions', 'receipts', 'file_attachments'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_trigger()',
      t || '_audit', t
    );
  end loop;
end;
$$;

create or replace function public.prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Audit logs are immutable';
end;
$$;

create trigger audit_logs_immutable
  before update or delete on public.audit_logs
  for each row execute function public.prevent_audit_mutation();
