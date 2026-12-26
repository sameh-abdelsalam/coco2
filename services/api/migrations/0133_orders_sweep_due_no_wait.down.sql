-- The unique key again: a store listed twice keeps one row.
DELETE FROM orders_sweep_due a USING orders_sweep_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_orders_sweep_due_tenant;
ALTER TABLE orders_sweep_due ADD PRIMARY KEY (tenant_id);
