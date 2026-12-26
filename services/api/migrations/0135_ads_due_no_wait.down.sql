-- The unique key again: a store listed twice keeps one row.
DELETE FROM ads_due a USING ads_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_ads_due_tenant;
ALTER TABLE ads_due ADD PRIMARY KEY (tenant_id);
