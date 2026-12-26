-- The unique key again: a store listed twice keeps one row.
DELETE FROM webhooks_due a USING webhooks_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_webhooks_due_tenant;
ALTER TABLE webhooks_due ADD PRIMARY KEY (tenant_id);
