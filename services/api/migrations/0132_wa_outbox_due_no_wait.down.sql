-- The unique key again: a store listed twice keeps one row.
DELETE FROM wa_outbox_due a USING wa_outbox_due b WHERE a.tenant_id = b.tenant_id AND a.ctid > b.ctid;
DROP INDEX IF EXISTS idx_wa_outbox_due_tenant;
ALTER TABLE wa_outbox_due ADD PRIMARY KEY (tenant_id);
