-- A hand-typed transfer reference is checked against every order of the store (audit A19).
CREATE INDEX IF NOT EXISTS ledger_reference ON order_money_ledger (tenant_id, reference) WHERE reference <> '';
-- The sweep first asks whether any receipt is still unused (audit A23).
CREATE INDEX IF NOT EXISTS incoming_unused ON incoming_transfers (tenant_id) WHERE order_id IS NULL;
