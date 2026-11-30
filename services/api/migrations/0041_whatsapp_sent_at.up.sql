-- The WhatsApp message log (owner, 2026-11-30): when each message really reached WhatsApp or failed.
ALTER TABLE whatsapp_outbox ADD COLUMN IF NOT EXISTS done_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_outbox_log ON whatsapp_outbox(tenant_id, created_at DESC);
