-- As 0132.
ALTER TABLE orders_sweep_due DROP CONSTRAINT IF EXISTS orders_sweep_due_pkey;
CREATE INDEX IF NOT EXISTS idx_orders_sweep_due_tenant ON orders_sweep_due (tenant_id);
