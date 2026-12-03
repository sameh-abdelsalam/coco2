DROP INDEX IF EXISTS idx_return_cases_summary;
DROP INDEX IF EXISTS idx_orders_report;
CREATE INDEX IF NOT EXISTS idx_orders_tenant_created ON orders(tenant_id, created_at DESC);
