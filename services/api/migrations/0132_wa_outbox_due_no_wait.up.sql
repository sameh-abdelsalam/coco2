-- Two orders of one store stood in each other's way (crowd test 2026-12-26): saving an order can add
-- its store to several of the worker's lists, and adding a store another open transaction is adding
-- waits for that transaction. In opposite orders both waited, and one failed. Without the unique key
-- nothing waits: a store may be listed twice for a moment; the worker reads it once and removes every
-- row (db.DueList). One list in each of 0132 to 0135: a migration that held one list while asking for
-- the next would itself stand in the way of an order.
ALTER TABLE wa_outbox_due DROP CONSTRAINT IF EXISTS wa_outbox_due_pkey;
CREATE INDEX IF NOT EXISTS idx_wa_outbox_due_tenant ON wa_outbox_due (tenant_id);
