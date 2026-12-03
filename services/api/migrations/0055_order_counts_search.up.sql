-- Order list under load (load test 2026-12-03, quality P01).
-- 1. The status tab counters: see 5 below.
-- 2. Search compares one stored lower-case text instead of five lower() calls per order (fields
--    kept apart by a line break, so a search never matches across two). Row-level security never
--    lets LIKE use a trigram index (LIKE is not leakproof), so the four trigram indexes only
--    slowed every order write and are dropped.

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

-- 5. The tab counters kept as numbers: every order write appends signed changes (+1 / -1) through a
--    trigger, and the list reads their sum, instead of counting the whole store on every call (load
--    test: 0.4 to 1 s on a store of 300,000 orders). Only appends, never an update of a shared row,
--    so order writes never wait on or deadlock over the counters. The list folds a store's changes
--    into one row per counter when they pile up (orders/list.go, compactTabCounts).
CREATE TABLE IF NOT EXISTS order_tab_counts (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    status_view TEXT NOT NULL,
    waits_for_transfer BOOLEAN NOT NULL,
    needs_action BOOLEAN NOT NULL,
    n BIGINT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_tab_counts_tenant ON order_tab_counts(tenant_id);
ALTER TABLE order_tab_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_tab_counts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_order_tab_counts ON order_tab_counts;
CREATE POLICY tenant_isolation_order_tab_counts ON order_tab_counts
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

CREATE OR REPLACE FUNCTION koko_orders_tab_counts() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.tenant_id = OLD.tenant_id AND NEW.status_view = OLD.status_view
        AND NEW.waits_for_transfer = OLD.waits_for_transfer
        AND (NEW.needs_action_reason <> '') = (OLD.needs_action_reason <> '') THEN
        RETURN NULL;
    END IF;
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        INSERT INTO order_tab_counts (tenant_id, status_view, waits_for_transfer, needs_action, n)
        VALUES (OLD.tenant_id, OLD.status_view, OLD.waits_for_transfer, OLD.needs_action_reason <> '', -1);
    END IF;
    IF TG_OP IN ('UPDATE', 'INSERT') THEN
        INSERT INTO order_tab_counts (tenant_id, status_view, waits_for_transfer, needs_action, n)
        VALUES (NEW.tenant_id, NEW.status_view, NEW.waits_for_transfer, NEW.needs_action_reason <> '', 1);
    END IF;
    RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_tab_counts ON orders;
CREATE TRIGGER orders_tab_counts AFTER INSERT OR UPDATE OR DELETE ON orders
    FOR EACH ROW EXECUTE FUNCTION koko_orders_tab_counts();

-- Existing orders, store by store (orders keeps forced row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        DELETE FROM order_tab_counts WHERE tenant_id = t.id;
        INSERT INTO order_tab_counts (tenant_id, status_view, waits_for_transfer, needs_action, n)
        SELECT tenant_id, status_view, waits_for_transfer, needs_action_reason <> '', COUNT(*)
          FROM orders WHERE tenant_id = t.id GROUP BY 1, 2, 3, 4;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;

-- 6. The holder filter of the collections page (its distinct holders) from an index, not the table.
CREATE INDEX IF NOT EXISTS idx_collections_holder ON collections(tenant_id, holder) WHERE holder <> '';
