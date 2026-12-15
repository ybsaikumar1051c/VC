-- =====================================================================
-- 020: Automatic WhatsApp sending (WhatsApp Business Cloud API).
--
-- * festivals.whatsapp_api_templates: which approved Meta template each
--   app message uses, its language and the order of its {{1}}, {{2}}…
--   values, e.g.
--     {"thank_you": {"name": "chandha_thank_you", "language": "en",
--                    "params": ["name", "amount", "festival"]}}
-- * whatsapp_messages: one row per message sent through the API, with the
--   delivery status that WhatsApp reports back (sent → delivered → read,
--   or failed). Rows are never deleted.
-- * whatsapp_status_update(): used by the API's webhook (service key only)
--   to record delivery reports.
-- The access token never reaches the database or the browser: it lives in
-- the API's settings (WHATSAPP_ACCESS_TOKEN).
-- =====================================================================

alter table public.festivals
  add column if not exists whatsapp_api_templates jsonb not null default '{}'::jsonb;
alter table public.festivals drop constraint if exists festivals_whatsapp_api_templates_shape;
alter table public.festivals
  add constraint festivals_whatsapp_api_templates_shape check (
    jsonb_typeof(whatsapp_api_templates) = 'object' and length(whatsapp_api_templates::text) <= 20000
  );

create table if not exists public.whatsapp_messages (
  id              uuid primary key default gen_random_uuid(),
  festival_id     uuid not null references public.festivals (id) on delete cascade,
  kind            text not null check (kind in ('thank_you', 'pending', 'festival', 'auction', 'auction_won', 'event', 'custom', 'test')),
  recipient_name  text check (recipient_name is null or length(recipient_name) <= 160),
  to_phone        text not null check (to_phone ~ '^[0-9]{8,15}$'),
  template_name   text not null check (length(template_name) between 1 and 512),
  language        text not null check (length(language) between 2 and 15),
  params          jsonb not null default '[]'::jsonb,
  wa_message_id   text unique,
  status          text not null default 'sent' check (status in ('sent', 'delivered', 'read', 'failed')),
  error           text,
  sent_by         uuid references public.users (id) default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists whatsapp_messages_festival_idx on public.whatsapp_messages (festival_id, created_at desc);

alter table public.whatsapp_messages enable row level security;
drop policy if exists whatsapp_messages_select on public.whatsapp_messages;
create policy whatsapp_messages_select on public.whatsapp_messages for select to authenticated
  using (public.is_festival_member(festival_id));
drop policy if exists whatsapp_messages_insert on public.whatsapp_messages;
create policy whatsapp_messages_insert on public.whatsapp_messages for insert to authenticated
  with check (public.has_permission(festival_id, 'collections.create') and sent_by = auth.uid());
grant select, insert on public.whatsapp_messages to authenticated;

-- Delivery reports from WhatsApp. A status only moves forward
-- (sent → delivered → read); failed is always recorded.
create or replace function public.whatsapp_status_update(p_wa_message_id text, p_status text, p_error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_status not in ('sent', 'delivered', 'read', 'failed') then
    return;
  end if;
  update public.whatsapp_messages
     set status = p_status,
         error = case when p_status = 'failed' then left(coalesce(p_error, 'Failed'), 500) else error end,
         updated_at = now()
   where wa_message_id = p_wa_message_id
     and (p_status = 'failed'
          or array_position(array['sent', 'delivered', 'read'], p_status)
             > coalesce(array_position(array['sent', 'delivered', 'read'], status), 0));
end;
$$;
revoke all on function public.whatsapp_status_update(text, text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_status_update(text, text, text) to service_role;

notify pgrst, 'reload schema';
