CREATE INDEX IF NOT EXISTS idx_orders_tenant_view ON orders (tenant_id, status_view);
DROP INDEX IF EXISTS idx_orders_tab_page;
