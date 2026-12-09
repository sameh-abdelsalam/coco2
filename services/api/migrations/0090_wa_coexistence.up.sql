-- WhatsApp Business app coexistence (docs/15): Meta's account_update webhook names only the WABA,
-- so the route keeps it to find the store; wa_contacts holds the names the merchant saved on the
-- phone (smb_app_state_sync), used when a chat with that number is created.
ALTER TABLE meta_channel_routes ADD COLUMN IF NOT EXISTS waba_id TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_meta_channel_routes_waba ON meta_channel_routes(waba_id) WHERE waba_id <> '';

CREATE TABLE IF NOT EXISTS wa_contacts (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    channel_id UUID NOT NULL REFERENCES meta_channels(id) ON DELETE CASCADE,
    phone TEXT NOT NULL,
    name TEXT NOT NULL,
    PRIMARY KEY (channel_id, phone)
);
ALTER TABLE wa_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE wa_contacts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_wa_contacts ON wa_contacts;
CREATE POLICY tenant_isolation_wa_contacts ON wa_contacts USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
