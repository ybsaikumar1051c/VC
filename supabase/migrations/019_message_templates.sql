-- =====================================================================
-- 019: WhatsApp message templates, shared by the committee.
--
-- festivals.message_templates holds the texts the app fills in and opens
-- in WhatsApp (click-to-chat; nothing is sent automatically), e.g.
--   {"thank_you": "Namaste {name} garu ...", "pending": "...",
--    "signature": "Vinayaka Chavithi 2026 Committee", "upi_id": "abc@upi"}
-- Missing keys fall back to the app's default texts. Edited with
-- PATCH /settings/festival (settings.manage).
-- =====================================================================

alter table public.festivals
  add column if not exists message_templates jsonb not null default '{}'::jsonb;

alter table public.festivals
  drop constraint if exists festivals_message_templates_shape;
alter table public.festivals
  add constraint festivals_message_templates_shape check (
    jsonb_typeof(message_templates) = 'object' and length(message_templates::text) <= 20000
  );

notify pgrst, 'reload schema';
