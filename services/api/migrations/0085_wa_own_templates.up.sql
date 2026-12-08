-- The merchant's own wording of a WhatsApp message (owner 2026-12-08): one per message key, sent to
-- Meta as coco_m_<key>_v<version>[_<lines>]; a new wording is a new version (Meta cannot rename).
-- It replaces the fixed text only once Meta approves it and the merchant chose it (wa_messages.own).
CREATE TABLE IF NOT EXISTS wa_own_templates (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    body TEXT NOT NULL,
    version INT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, key)
);
ALTER TABLE wa_own_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE wa_own_templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_wa_own_templates ON wa_own_templates;
CREATE POLICY tenant_isolation_wa_own_templates ON wa_own_templates
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
