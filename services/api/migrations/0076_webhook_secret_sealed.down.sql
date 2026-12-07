DELETE FROM webhook_endpoints;
ALTER TABLE webhook_endpoints DROP COLUMN IF EXISTS secret_sealed;
ALTER TABLE webhook_endpoints DROP COLUMN IF EXISTS secret_end;
ALTER TABLE webhook_endpoints ADD COLUMN IF NOT EXISTS secret TEXT NOT NULL;
