-- Design history (owner 2026-12-08): every design the store showed, with its date. The merchant
-- previews any entry through its own secret link and restores it. The design the store showed before
-- its first change is kept as the first entry; 30 entries a store.
CREATE TABLE IF NOT EXISTS store_theme_history (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    label TEXT NOT NULL,
    slug TEXT NOT NULL DEFAULT '',
    sections JSONB NOT NULL DEFAULT '{}',
    theme_data JSONB NOT NULL DEFAULT '{}',
    style TEXT NOT NULL DEFAULT '',
    trusted BOOLEAN NOT NULL DEFAULT false,
    preview_token TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_store_theme_history_at ON store_theme_history (tenant_id, created_at DESC);
ALTER TABLE store_theme_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_theme_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_theme_history ON store_theme_history;
CREATE POLICY tenant_isolation_store_theme_history ON store_theme_history
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
