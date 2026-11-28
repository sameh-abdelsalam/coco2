-- Ad tracking (plan PLAN_carts_ads_2026-11-28, A1).
-- ad_events: one row per event per ad platform, sent by koko-worker from the server with retries;
--   the same event id is used by the browser pixel, so the platform counts it once.
-- ad_signals: which order signals (placed, confirmed, delivered, ...) were already queued, so each
--   one goes once, whatever path moved the order.
-- ad_links / ad_link_codes: short campaign links with click counts (codes like pay_codes: the
--   code table only says which store a code belongs to).
-- ad_spend: the merchant's ad spend per month, platform and campaign.
CREATE TABLE IF NOT EXISTS ad_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('meta', 'tiktok', 'google', 'snapchat')),
    event_id TEXT NOT NULL,
    name TEXT NOT NULL,
    order_number TEXT NOT NULL DEFAULT '',
    payload JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
    attempts INT NOT NULL DEFAULT 0,
    next_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    error TEXT NOT NULL DEFAULT '',
    test BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    sent_at TIMESTAMPTZ,
    UNIQUE (tenant_id, platform, event_id)
);
CREATE INDEX IF NOT EXISTS idx_ad_events_due ON ad_events(tenant_id, next_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_ad_events_recent ON ad_events(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ad_signals (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL,
    signal TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, order_id, signal)
);

CREATE TABLE IF NOT EXISTS ad_link_codes (
    code TEXT PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS ad_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    platform TEXT NOT NULL DEFAULT '',
    clicks INT NOT NULL DEFAULT 0,
    last_click_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ad_spend (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    month TEXT NOT NULL,
    platform TEXT NOT NULL,
    campaign TEXT NOT NULL DEFAULT '',
    amount BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, month, platform, campaign)
);

ALTER TABLE ad_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_ad_events ON ad_events;
CREATE POLICY tenant_isolation_ad_events ON ad_events
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
ALTER TABLE ad_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_signals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_ad_signals ON ad_signals;
CREATE POLICY tenant_isolation_ad_signals ON ad_signals
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
ALTER TABLE ad_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_ad_links ON ad_links;
CREATE POLICY tenant_isolation_ad_links ON ad_links
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
ALTER TABLE ad_spend ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_spend FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_ad_spend ON ad_spend;
CREATE POLICY tenant_isolation_ad_spend ON ad_spend
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- The browser of the cart's last visit (Meta needs the user agent for website events sent from the server).
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS client_ip TEXT NOT NULL DEFAULT '';
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS user_agent TEXT NOT NULL DEFAULT '';
