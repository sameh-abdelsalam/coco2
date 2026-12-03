DROP INDEX IF EXISTS idx_collections_summary;
DROP INDEX IF EXISTS idx_items_tenant_order;
CREATE INDEX IF NOT EXISTS idx_orders_search_number ON orders USING gin (lower(order_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_search_name ON orders USING gin (lower(customer_name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_search_phone ON orders USING gin (customer_phone gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_search_tracking ON orders USING gin (lower(tracking_number) gin_trgm_ops);
ALTER TABLE orders DROP COLUMN IF EXISTS search_text;
DROP INDEX IF EXISTS idx_orders_tab_counts;
