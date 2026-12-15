-- =====================================================================
-- 021: Remove automatic WhatsApp sending (WhatsApp Business Cloud API).
--
-- Undoes 020. The app keeps free click-to-chat (019, message_templates),
-- which needs nothing in the database besides the committee's texts.
-- Drops the whatsapp_messages log (messages sent through the API).
-- =====================================================================

drop function if exists public.whatsapp_status_update(text, text, text);
drop table if exists public.whatsapp_messages;
alter table public.festivals drop constraint if exists festivals_whatsapp_api_templates_shape;
alter table public.festivals drop column if exists whatsapp_api_templates;

notify pgrst, 'reload schema';
