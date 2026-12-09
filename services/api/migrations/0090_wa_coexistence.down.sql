DROP TABLE IF EXISTS wa_contacts;
DROP INDEX IF EXISTS idx_meta_channel_routes_waba;
ALTER TABLE meta_channel_routes DROP COLUMN IF EXISTS waba_id;
