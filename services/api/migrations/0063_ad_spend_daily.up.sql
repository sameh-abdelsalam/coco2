-- Spend read from Meta for stores with the official ads connect (plan A3): one row per day and
-- campaign, in the ad account's currency (minor units). The report converts with fx_rate when the
-- account is not in EGP. ads_linked_tenants lets the daily worker find the stores to read without
-- opening every tenant (no merchant data in it, so no RLS, like meta_channel_routes).
CREATE TABLE IF NOT EXISTS ad_spend_daily (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    day DATE NOT NULL,
    campaign_id TEXT NOT NULL,
    campaign_name TEXT NOT NULL DEFAULT '',
    spend_minor BIGINT NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT '',
    impressions BIGINT NOT NULL DEFAULT 0,
    clicks BIGINT NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant_id, day, campaign_id)
);
ALTER TABLE ad_spend_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE ad_spend_daily FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_ad_spend_daily ON ad_spend_daily;
CREATE POLICY tenant_isolation_ad_spend_daily ON ad_spend_daily
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- EGP per one unit of the ad account's currency, typed by the merchant; 0 = not set.
ALTER TABLE meta_ad_links ADD COLUMN IF NOT EXISTS fx_rate NUMERIC(12, 4) NOT NULL DEFAULT 0;
ALTER TABLE meta_ad_links ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT '';
ALTER TABLE meta_ad_links ADD COLUMN IF NOT EXISTS spend_synced_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS ads_linked_tenants (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE
);
