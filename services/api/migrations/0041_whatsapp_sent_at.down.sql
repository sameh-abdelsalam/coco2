DROP INDEX IF EXISTS idx_outbox_log;
ALTER TABLE whatsapp_outbox DROP COLUMN IF EXISTS done_at;
