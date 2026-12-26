-- As 0132.
ALTER TABLE webhooks_due DROP CONSTRAINT IF EXISTS webhooks_due_pkey;
CREATE INDEX IF NOT EXISTS idx_webhooks_due_tenant ON webhooks_due (tenant_id);
