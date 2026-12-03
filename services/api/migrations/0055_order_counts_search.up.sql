-- Order list under load (load test 2026-12-03, quality P01).
-- 1. The status tab counters read the store's orders once, from this index alone (no table reads),
--    instead of four passes over the whole store on every list call.
-- 2. Search compares (fields kept apart by a line break, so a search never matches across two) one stored lower-case text instead of five lower() calls per order. Row-level
--    security never lets LIKE use a trigram index (LIKE is not leakproof), so the four trigram
--    indexes only slowed every order write and are dropped.

CREATE INDEX IF NOT EXISTS idx_orders_tab_counts
    ON orders(tenant_id, status_view, waits_for_transfer) INCLUDE (needs_action_reason);

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS search_text TEXT
        GENERATED ALWAYS AS (lower(order_number || E'\n' || customer_name || E'\n' || customer_phone
            || E'\n' || customer_city || E'\n' || tracking_number)) STORED;

DROP INDEX IF EXISTS idx_orders_search_number;
DROP INDEX IF EXISTS idx_orders_search_name;
DROP INDEX IF EXISTS idx_orders_search_phone;
DROP INDEX IF EXISTS idx_orders_search_tracking;

-- 3. Best sellers (reports/overview.go) read only the store's items, with what they sum, instead of
--    joining every item of every store.
CREATE INDEX IF NOT EXISTS idx_items_tenant_order
    ON order_items(tenant_id, order_id) INCLUDE (name, quantity, unit_price_piasters);

-- 4. The collections summary sums by status and holder from this index alone.
CREATE INDEX IF NOT EXISTS idx_collections_summary
    ON collections(tenant_id, status, holder_type) INCLUDE (amount_piasters, fees_piasters, remitted_at);
