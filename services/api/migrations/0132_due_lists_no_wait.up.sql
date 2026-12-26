-- Two orders of one store stood in each other's way (crowd test 2026-12-26): saving an order can add
-- its store to several of these lists, and adding a store another open transaction is adding waits for
-- that transaction. In opposite orders both waited, and one failed. Without the unique key nothing
-- waits: a store may be listed twice for a moment; the worker reads it once and removes every row
-- (db.DueList).
ALTER TABLE wa_outbox_due DROP CONSTRAINT IF EXISTS wa_outbox_due_pkey;
CREATE INDEX IF NOT EXISTS idx_wa_outbox_due_tenant ON wa_outbox_due (tenant_id);
ALTER TABLE orders_sweep_due DROP CONSTRAINT IF EXISTS orders_sweep_due_pkey;
CREATE INDEX IF NOT EXISTS idx_orders_sweep_due_tenant ON orders_sweep_due (tenant_id);
ALTER TABLE webhooks_due DROP CONSTRAINT IF EXISTS webhooks_due_pkey;
CREATE INDEX IF NOT EXISTS idx_webhooks_due_tenant ON webhooks_due (tenant_id);
ALTER TABLE ads_due DROP CONSTRAINT IF EXISTS ads_due_pkey;
CREATE INDEX IF NOT EXISTS idx_ads_due_tenant ON ads_due (tenant_id);
