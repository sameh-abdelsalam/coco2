-- WhatsApp order events (plan P4b, whatsapp_business_manage_events): a chat opened from a
-- click-to-WhatsApp ad keeps the ad's click id (ctwa_clid); an order of that customer within 7 days
-- is reported to Meta as a Purchase through the WhatsApp account's dataset, so the ad's results count it.
ALTER TABLE meta_channels
    ADD COLUMN IF NOT EXISTS waba_id TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS dataset_id TEXT NOT NULL DEFAULT '';
ALTER TABLE conversations
    ADD COLUMN IF NOT EXISTS ctwa_clid TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS ctwa_at TIMESTAMPTZ;

-- One row per order reported (or refused), so an order is sent once.
CREATE TABLE IF NOT EXISTS meta_wa_order_events (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    error TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (tenant_id, order_id)
);
ALTER TABLE meta_wa_order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE meta_wa_order_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_meta_wa_order_events ON meta_wa_order_events;
CREATE POLICY tenant_isolation_meta_wa_order_events ON meta_wa_order_events
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
