DROP INDEX IF EXISTS idx_ledger_auto;
CREATE INDEX IF NOT EXISTS idx_ledger_tenant_at ON order_money_ledger (tenant_id, at);
DROP INDEX IF EXISTS idx_ledger_period;
CREATE INDEX IF NOT EXISTS idx_orders_report ON orders (tenant_id, created_at) INCLUDE (delivery_status, total_piasters, carrier, carrier_label);
DROP INDEX IF EXISTS idx_orders_period;
CREATE INDEX IF NOT EXISTS idx_orders_tenant_view ON orders (tenant_id, status_view);
DROP INDEX IF EXISTS idx_orders_tab_page;
