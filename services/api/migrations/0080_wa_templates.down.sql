ALTER TABLE meta_channels
    ADD COLUMN IF NOT EXISTS template_status TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS template_reason TEXT NOT NULL DEFAULT '';
DROP TABLE IF EXISTS wa_templates;
ALTER TABLE store_settings DROP COLUMN IF EXISTS wa_messages;
ALTER TABLE whatsapp_outbox DROP COLUMN IF EXISTS data;
