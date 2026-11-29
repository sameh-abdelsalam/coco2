-- Saved column mappings for imports (flexible import plan, phase 3): a file whose header
-- fingerprint matches is read with the saved mapping, for the whole team.
CREATE TABLE IF NOT EXISTS import_templates (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    target TEXT NOT NULL,
    fingerprint TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    mapping JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, target, fingerprint)
);
ALTER TABLE import_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_import_templates ON import_templates;
CREATE POLICY tenant_isolation_import_templates ON import_templates
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
