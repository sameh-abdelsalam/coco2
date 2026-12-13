ALTER TABLE store_domains DROP COLUMN IF EXISTS away;
ALTER TABLE store_domains DROP COLUMN IF EXISTS dns_order;
UPDATE store_domains SET status = 'pending' WHERE status = 'ready';
ALTER TABLE store_domains DROP CONSTRAINT IF EXISTS store_domains_status_check;
ALTER TABLE store_domains ADD CONSTRAINT store_domains_status_check
    CHECK (status IN ('pending', 'issuing', 'active', 'failed'));
DROP TABLE IF EXISTS store_old_links;
