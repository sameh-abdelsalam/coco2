-- Indexes of a big store, measured on the real server with 200,000 orders (2027-01-02, docs/17).

-- A tab of the order list in its own order: a far page read every order before it (320 ms, now 15).
-- Replaces the index of the tab alone; waits_for_transfer is carried, so the filter reads no order.
CREATE INDEX IF NOT EXISTS idx_orders_tab_page ON orders (tenant_id, status_view, created_at DESC, id) INCLUDE (waits_for_transfer);
DROP INDEX IF EXISTS idx_orders_tenant_view;

-- The orders of a period for the reports, answered from the index itself. Replaces idx_orders_report,
-- which stopped covering them when the reports began to leave out the uncounted orders (0125). A new
-- order column that a report sums for a whole period goes in here too.
CREATE INDEX IF NOT EXISTS idx_orders_period ON orders (tenant_id, created_at) INCLUDE (id, uncounted, delivery_status,
    total_piasters, carrier, carrier_label, source, payment_plan, payment_method, customer_phone_digits,
    customer_governorate, shipping_cost_piasters, shipping_billing);
DROP INDEX IF EXISTS idx_orders_report;

-- The money of a period, without reading the ledger rows. Replaces idx_ledger_tenant_at.
CREATE INDEX IF NOT EXISTS idx_ledger_period ON order_money_ledger (tenant_id, at) INCLUDE (order_id, kind, amount_piasters);
DROP INDEX IF EXISTS idx_ledger_tenant_at;

-- "Did CoCo Pay confirm a transfer by itself yet?" (the phones page) read every transfer of the store.
CREATE INDEX IF NOT EXISTS idx_ledger_auto ON order_money_ledger (tenant_id) WHERE kind = 'transfer' AND actor_by = 'auto';

-- An index answers alone only for rows a vacuum has seen. PostgreSQL waits for a fifth of the table to
-- change, which on these means the newest orders, the ones the reports read, are never covered.
ALTER TABLE orders SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_insert_scale_factor = 0.02);
ALTER TABLE order_items SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_insert_scale_factor = 0.02);
ALTER TABLE order_money_ledger SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_vacuum_insert_scale_factor = 0.02);
