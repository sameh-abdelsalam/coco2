DROP INDEX IF EXISTS idx_meta_channels_confirmations;
ALTER TABLE meta_channels DROP COLUMN IF EXISTS template_reason,
    DROP COLUMN IF EXISTS inbox, DROP COLUMN IF EXISTS template_status, DROP COLUMN IF EXISTS confirmations;
