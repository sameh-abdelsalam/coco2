-- The store's theme (plan PLAN_carts_ads_2026-11-28, phase T): the home section templates
-- (Liquid, checked before saving), the merchant's theme settings and the theme's CSS. The server
-- renders the home page from it with the store's live data (GET /storefront/home).
CREATE TABLE IF NOT EXISTS store_themes (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    slug TEXT NOT NULL DEFAULT '',
    sections JSONB NOT NULL DEFAULT '{}'::jsonb,
    theme_data JSONB NOT NULL DEFAULT '{}'::jsonb,
    style TEXT NOT NULL DEFAULT '',
    trusted BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE store_themes ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_themes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_themes ON store_themes;
CREATE POLICY tenant_isolation_store_themes ON store_themes
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
