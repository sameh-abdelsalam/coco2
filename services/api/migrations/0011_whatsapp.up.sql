-- WhatsApp link state per store (from Koko Done events) and the outbox of messages to send.
-- Messages are written in the same transaction as the order change and sent by koko-worker, so
-- no order step ever waits on WhatsApp, and a message is never lost or sent twice.
CREATE TABLE IF NOT EXISTS whatsapp_links (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    state TEXT NOT NULL DEFAULT 'disconnected', -- connected | disconnected | logged_out | banned
    detail TEXT NOT NULL DEFAULT '',
    connected_since TIMESTAMPTZ, -- first link of the number: a new number warms up over a week
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS whatsapp_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    kind TEXT NOT NULL,          -- confirmation | transfer_reminder
    phone TEXT NOT NULL,         -- international digits (2010...)
    text TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'handed', 'sent', 'failed')),
    attempts INT NOT NULL DEFAULT 0,
    error TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    handed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_outbox_queued ON whatsapp_outbox(tenant_id, created_at) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS idx_outbox_handed ON whatsapp_outbox(tenant_id, handed_at);

ALTER TABLE whatsapp_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_whatsapp_links ON whatsapp_links;
CREATE POLICY tenant_isolation_whatsapp_links ON whatsapp_links
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE whatsapp_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_outbox FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_whatsapp_outbox ON whatsapp_outbox;
CREATE POLICY tenant_isolation_whatsapp_outbox ON whatsapp_outbox
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
