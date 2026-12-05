-- The store's official Meta ads connect (plans/handoffs/PLAN_meta_platform.md A1): one per store.
-- The token is the merchant's business system-user token from Facebook Login for Business (never
-- expires), sealed like the channel tokens. The chosen pixel also fills store_settings.tracking.meta.
CREATE TABLE IF NOT EXISTS meta_ad_links (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    sealed_token BYTEA NOT NULL,
    ad_account_id TEXT NOT NULL DEFAULT '',
    ad_account_name TEXT NOT NULL DEFAULT '',
    pixel_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'needs_reconnect')),
    connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE meta_ad_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE meta_ad_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_meta_ad_links ON meta_ad_links;
CREATE POLICY tenant_isolation_meta_ad_links ON meta_ad_links
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
