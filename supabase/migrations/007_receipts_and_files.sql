-- =====================================================================
-- 007_receipts_and_files.sql
-- Receipts are issued automatically when money is confirmed received.
-- File attachments hold metadata only; files live in Google Drive.
-- =====================================================================

create sequence public.receipt_number_seq start 1;

create table public.receipts (
  id             uuid primary key default gen_random_uuid(),
  festival_id    uuid not null references public.festivals (id) on delete restrict,
  receipt_no     text not null unique,
  source_type    text not null check (source_type in ('collection', 'auction')),
  source_id      uuid not null,
  donor_name     text not null,
  amount_paise   bigint not null check (amount_paise > 0),
  payment_mode   text,
  issued_by      uuid references public.users (id) default auth.uid(),
  issued_at      timestamptz not null default now(),
  cancelled_at   timestamptz,
  cancel_reason  text,
  unique (source_type, source_id)
);

create index receipts_festival_idx on public.receipts (festival_id, issued_at desc);

-- Internal: called by verify_collection / record_auction_payment.
create or replace function public.issue_receipt(
  p_festival     uuid,
  p_source_type  text,
  p_source_id    uuid,
  p_donor_name   text,
  p_amount_paise bigint,
  p_payment_mode text
)
returns public.receipts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year    int;
  v_receipt public.receipts;
begin
  select year into v_year from public.festivals where id = p_festival;
  insert into public.receipts (festival_id, receipt_no, source_type, source_id, donor_name, amount_paise, payment_mode, issued_by)
  values (
    p_festival,
    'VF/' || v_year || '/' || lpad(nextval('public.receipt_number_seq')::text, 6, '0'),
    p_source_type, p_source_id, p_donor_name, p_amount_paise, p_payment_mode, auth.uid()
  )
  returning * into v_receipt;
  return v_receipt;
end;
$$;

-- Receipts may only be cancelled (by reverse_transaction), never edited otherwise or deleted.
create or replace function public.guard_receipt_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Receipts cannot be deleted';
  end if;
  if (new.receipt_no, new.source_type, new.source_id, new.donor_name, new.amount_paise, new.festival_id)
     is distinct from
     (old.receipt_no, old.source_type, old.source_id, old.donor_name, old.amount_paise, old.festival_id) then
    raise exception 'Receipt details are immutable';
  end if;
  return new;
end;
$$;

create trigger receipts_guard
  before update or delete on public.receipts
  for each row execute function public.guard_receipt_mutation();

create table public.file_attachments (
  id              uuid primary key default gen_random_uuid(),
  festival_id     uuid not null references public.festivals (id) on delete cascade,
  entity_type     text not null check (entity_type in ('expense', 'collection', 'auction', 'festival')),
  entity_id       uuid not null,
  drive_file_id   text not null,
  file_name       text not null,
  mime_type       text,
  size_bytes      bigint check (size_bytes is null or size_bytes >= 0),
  web_view_link   text,
  thumbnail_link  text,
  uploaded_by     uuid references public.users (id) default auth.uid(),
  created_at      timestamptz not null default now()
);

create index file_attachments_entity_idx on public.file_attachments (entity_type, entity_id);
