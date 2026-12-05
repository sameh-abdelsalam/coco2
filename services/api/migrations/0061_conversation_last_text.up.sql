-- The chat list shows each chat's last text from its own row, instead of reading the newest
-- message of every chat on every list read (docs/17).
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_text TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_meta_inbound_done ON meta_inbound(processed_at) WHERE processed_at IS NOT NULL;
