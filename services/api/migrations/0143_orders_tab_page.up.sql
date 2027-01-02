-- A tab of the order list in its own order (measured on the real server, 2027-01-02: a far page of a
-- store with 200,000 orders read every order before it, 320 ms; now 15 ms). Replaces the index of
-- the tab alone. waits_for_transfer is carried, so the filter needs no order read.
CREATE INDEX IF NOT EXISTS idx_orders_tab_page ON orders (tenant_id, status_view, created_at DESC, id) INCLUDE (waits_for_transfer);
DROP INDEX IF EXISTS idx_orders_tenant_view;
