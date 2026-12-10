-- The store's newsletter (owner 2026-12-10): visitors leave an email (and a phone if they want)
-- through the theme's data-coco-newsletter block; the merchant sees and exports them under
-- Customers > النشرة البريدية. One row per email per store.
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    email CITEXT NOT NULL CHECK (length(email) <= 254),
    phone TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id),
    UNIQUE (tenant_id, email)
);
CREATE INDEX IF NOT EXISTS idx_newsletter_tenant_created ON newsletter_subscribers (tenant_id, created_at DESC);
ALTER TABLE newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE newsletter_subscribers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_newsletter_subscribers ON newsletter_subscribers;
CREATE POLICY tenant_isolation_newsletter_subscribers ON newsletter_subscribers
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
