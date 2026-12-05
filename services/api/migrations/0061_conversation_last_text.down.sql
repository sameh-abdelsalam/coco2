DROP INDEX IF EXISTS idx_meta_inbound_done;
ALTER TABLE conversations DROP COLUMN IF EXISTS last_text;
