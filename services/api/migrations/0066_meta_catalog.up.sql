-- Catalog (plan K1): the Meta catalog the store's product feed fills, and the scheduled feed CoCo
-- made in it (Meta reads /api/v1/feeds/<slug>.xml every hour).
ALTER TABLE meta_ad_links
    ADD COLUMN IF NOT EXISTS catalog_id TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS catalog_name TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS feed_id TEXT NOT NULL DEFAULT '';
