-- Moving a store in (owner, 2026-12-13): addresses of the store's previous website and the page each
-- one opens now, so search results, ads and shared links keep working (permanent redirect).
CREATE TABLE IF NOT EXISTS store_old_links (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    id UUID NOT NULL DEFAULT gen_random_uuid(),
    -- The old address without its host, as internal/oldlinks Key writes it.
    path TEXT NOT NULL CHECK (path LIKE '/%' AND octet_length(path) <= 1000),
    -- A page of the store itself: one slash first, never a host.
    target TEXT NOT NULL CHECK (target ~ '^/([^/\\]|$)'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id),
    UNIQUE (tenant_id, path)
);
ALTER TABLE store_old_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_old_links FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_old_links ON store_old_links;
CREATE POLICY tenant_isolation_store_old_links ON store_old_links
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- ready: the certificate was made by a TXT record while the previous website still works.
ALTER TABLE store_domains DROP CONSTRAINT IF EXISTS store_domains_status_check;
ALTER TABLE store_domains ADD CONSTRAINT store_domains_status_check
    CHECK (status IN ('pending', 'issuing', 'ready', 'active', 'failed'));
-- The open certificate order waiting for its TXT records (domains.PendingOrder).
ALTER TABLE store_domains ADD COLUMN IF NOT EXISTS dns_order JSONB;
-- An active domain whose record stopped pointing here: the platform address stops redirecting to it.
ALTER TABLE store_domains ADD COLUMN IF NOT EXISTS away BOOLEAN NOT NULL DEFAULT false;
