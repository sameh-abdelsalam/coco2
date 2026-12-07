-- Webhook secrets are kept encrypted (internal/webhooks/seal.go, platform/seal), so a copy of the
-- database cannot sign forged webhooks to a store's systems (owner 2026-12-07). No endpoint existed
-- on the server when this ran (checked 2026-12-07), so old rows are not carried over.
DELETE FROM webhook_endpoints;
ALTER TABLE webhook_endpoints DROP COLUMN IF EXISTS secret;
ALTER TABLE webhook_endpoints ADD COLUMN IF NOT EXISTS secret_sealed BYTEA NOT NULL;
ALTER TABLE webhook_endpoints ADD COLUMN IF NOT EXISTS secret_end TEXT NOT NULL DEFAULT '';
