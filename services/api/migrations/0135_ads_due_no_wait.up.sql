-- As 0132.
ALTER TABLE ads_due DROP CONSTRAINT IF EXISTS ads_due_pkey;
CREATE INDEX IF NOT EXISTS idx_ads_due_tenant ON ads_due (tenant_id);
