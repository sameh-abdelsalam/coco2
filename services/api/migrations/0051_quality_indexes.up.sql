-- What the real queries need (owner, 2026-12-02, quality pass D06a), read from the code that runs
-- them: one constraint the checks could not guarantee, and the indexes of the lists and reports that
-- had none. Never an edit to an older migration.

-- One hand-typed transfer reference confirms one order of a store, whoever types it and however
-- close together two callers run. The checks in orders (create, manual confirm, the automatic
-- match) are check-then-act: two callers passing them at the same moment confirmed two orders with
-- one receipt (audit A19's residue, batch B02a). The database is the last word; the violation is
-- answered with the refusal the checks already give. Only transfer lines with a number are held
-- to it (a refund may carry the same number).
CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_transfer_reference
    ON order_money_ledger (tenant_id, reference) WHERE kind = 'transfer' AND reference <> '';

-- The money report reads a period of a store's ledger by the time the money moved, not by order
-- (internal/reports/money.go: lines, entries, the CSV): every line of the store was read for it.
CREATE INDEX IF NOT EXISTS idx_ledger_tenant_at ON order_money_ledger (tenant_id, at);

-- The home page counts today's shipped orders from the delivery lines of the activity log,
-- store-wide by kind and time (internal/reports/overview.go): the store's whole history was read.
CREATE INDEX IF NOT EXISTS idx_history_tenant_kind_at ON order_history (tenant_id, kind, at);

-- The phone's list of read transfers is newest first (orders/transfers.go ListIncomingTransfers):
-- every receipt of the store was read and sorted to show 500.
CREATE INDEX IF NOT EXISTS idx_incoming_tenant_received ON incoming_transfers (tenant_id, received_at DESC);

-- A remittance import reads the store's open cash-on-delivery receivables of one company
-- (carriers/handler.go openReceivables): the table had only the shipment key, so every row of the
-- store was read to find the open ones.
CREATE INDEX IF NOT EXISTS idx_cod_receivables_tenant_status ON cod_receivables (tenant_id, status);

-- Cart recovery checks, for every cart that just became an order, whether its recovery message
-- really reached WhatsApp (storefront/recovery.go): the store's whole outbox was read for each
-- cart, and the outbox keeps every message ever sent.
CREATE INDEX IF NOT EXISTS idx_outbox_recovery_check
    ON whatsapp_outbox (tenant_id, phone, created_at) WHERE kind = 'cart_recovery' AND status = 'sent';
