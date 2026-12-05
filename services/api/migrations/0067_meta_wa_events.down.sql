DROP TABLE IF EXISTS meta_wa_order_events;
ALTER TABLE conversations DROP COLUMN IF EXISTS ctwa_at, DROP COLUMN IF EXISTS ctwa_clid;
ALTER TABLE meta_channels DROP COLUMN IF EXISTS dataset_id, DROP COLUMN IF EXISTS waba_id;
