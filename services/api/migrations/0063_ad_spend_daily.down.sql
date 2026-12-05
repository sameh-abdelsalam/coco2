DROP TABLE IF EXISTS ads_linked_tenants;
ALTER TABLE meta_ad_links DROP COLUMN IF EXISTS spend_synced_at;
ALTER TABLE meta_ad_links DROP COLUMN IF EXISTS currency;
ALTER TABLE meta_ad_links DROP COLUMN IF EXISTS fx_rate;
DROP TABLE IF EXISTS ad_spend_daily;
