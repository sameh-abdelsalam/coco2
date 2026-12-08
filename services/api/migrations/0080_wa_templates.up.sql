-- Official WhatsApp messages for every order step (plan PLAN_wa_messages, owner 2026-12-08).
-- whatsapp_outbox.data: what the template needs, written when the message is queued
-- ({"key": "order_confirm", "lines": 3, "values": {"name": ...}}), so sending reads nothing else.
-- wa_templates: Meta's review of each fixed template on the store's WhatsApp account, refreshed
-- from Meta when a template is not approved yet (no polling while all are approved).
-- store_settings.wa_messages: the merchant's choices for every message (settings page).
ALTER TABLE whatsapp_outbox ADD COLUMN IF NOT EXISTS data JSONB;
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS wa_messages JSONB NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS wa_templates (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    waba_id TEXT NOT NULL,
    name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT '',
    reason TEXT NOT NULL DEFAULT '',
    checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, waba_id, name)
);
ALTER TABLE wa_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE wa_templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_wa_templates ON wa_templates;
CREATE POLICY tenant_isolation_wa_templates ON wa_templates
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
-- The single confirmation template's review moved to wa_templates.
ALTER TABLE meta_channels DROP COLUMN IF EXISTS template_status, DROP COLUMN IF EXISTS template_reason;
