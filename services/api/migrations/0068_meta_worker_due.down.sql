DROP TABLE IF EXISTS wa_click_tenants;
ALTER TABLE meta_audiences DROP COLUMN IF EXISTS fingerprint;
DROP TRIGGER IF EXISTS trg_meta_audiences_due ON meta_audiences;
DROP FUNCTION IF EXISTS koko_audiences_due();
DROP INDEX IF EXISTS idx_ads_linked_audiences_due;
ALTER TABLE ads_linked_tenants DROP COLUMN IF EXISTS audiences_due_at;
