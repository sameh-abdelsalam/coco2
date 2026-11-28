-- Server-side order lists (owner, 2026-11-28): the dashboard pages, searches and filters orders on
-- the server, so search, the customer filter and the duplicate / blocked flags need indexes.
-- pg_trgm is a trusted extension: the database owner may create it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Search (LIKE '%text%' in internal/orders/list.go), one trigram index per searched column.
CREATE INDEX IF NOT EXISTS idx_orders_search_number ON orders USING gin (lower(order_number) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_search_name ON orders USING gin (lower(customer_name) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_search_phone ON orders USING gin (customer_phone gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_search_tracking ON orders USING gin (lower(tracking_number) gin_trgm_ops);

-- The digits of a phone, as compared by the customer filter and the flags (internal/orders/flags.go).
CREATE INDEX IF NOT EXISTS idx_orders_phone_digits
    ON orders (tenant_id, regexp_replace(customer_phone, '[^0-9]', '', 'g'), created_at);
CREATE INDEX IF NOT EXISTS idx_orders_alt_phone_digits
    ON orders (tenant_id, regexp_replace(customer_alt_phone, '[^0-9]', '', 'g')) WHERE customer_alt_phone <> '';
CREATE INDEX IF NOT EXISTS idx_customers_phone_digits
    ON customers (tenant_id, regexp_replace(phone, '[^0-9]', '', 'g'));
CREATE INDEX IF NOT EXISTS idx_customers_alt_phone_digits
    ON customers (tenant_id, regexp_replace(alt_phone, '[^0-9]', '', 'g')) WHERE alt_phone <> '';
