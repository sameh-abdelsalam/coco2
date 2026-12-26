-- The unique key again: a store listed twice keeps one row.
DELETE FROM wa_outbox_due a USING wa_outbox_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_wa_outbox_due_tenant;
ALTER TABLE wa_outbox_due ADD PRIMARY KEY (tenant_id);
DELETE FROM orders_sweep_due a USING orders_sweep_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_orders_sweep_due_tenant;
ALTER TABLE orders_sweep_due ADD PRIMARY KEY (tenant_id);
DELETE FROM webhooks_due a USING webhooks_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_webhooks_due_tenant;
ALTER TABLE webhooks_due ADD PRIMARY KEY (tenant_id);
DELETE FROM ads_due a USING ads_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_ads_due_tenant;
ALTER TABLE ads_due ADD PRIMARY KEY (tenant_id);
