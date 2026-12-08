-- Landing pages (owner 2026-12-08): pages a merchant or an AI tool designs, one Liquid template and
-- CSS each, at <store>/p/<slug>. Edits go to draft_body/draft_style, seen through a secret preview link,
-- then published; the replaced live version stays in prev_body/prev_style for one-click rollback.
CREATE TABLE IF NOT EXISTS store_pages (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
    title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    product_id TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    style TEXT NOT NULL DEFAULT '',
    published BOOLEAN NOT NULL DEFAULT false,
    draft_body TEXT,
    draft_style TEXT,
    prev_body TEXT,
    prev_style TEXT,
    preview_token TEXT NOT NULL DEFAULT '',
    preview_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id),
    UNIQUE (tenant_id, slug)
);
ALTER TABLE store_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_pages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_pages ON store_pages;
CREATE POLICY tenant_isolation_store_pages ON store_pages
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
