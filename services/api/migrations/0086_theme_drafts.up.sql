-- Design drafts and the previous design (owner 2026-12-08): an AI tool saves a draft the merchant
-- previews through a secret link (preview_token, until preview_until) and publishes; publishing keeps
-- the replaced live design as 'previous' for one-click rollback. kind: 'draft' | 'previous'.
CREATE TABLE IF NOT EXISTS store_theme_versions (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('draft', 'previous')),
    slug TEXT NOT NULL DEFAULT '',
    sections JSONB NOT NULL DEFAULT '{}',
    theme_data JSONB NOT NULL DEFAULT '{}',
    style TEXT NOT NULL DEFAULT '',
    trusted BOOLEAN NOT NULL DEFAULT false,
    preview_token TEXT NOT NULL DEFAULT '',
    preview_until TIMESTAMPTZ,
    saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, kind)
);
ALTER TABLE store_theme_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_theme_versions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_theme_versions ON store_theme_versions;
CREATE POLICY tenant_isolation_store_theme_versions ON store_theme_versions
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
