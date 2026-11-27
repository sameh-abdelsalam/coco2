-- Store connection (storefront plan S1, 2026-11-26). Any store, in any language, talks to the
-- storefront API with a key. The public key (pk_live_...) is safe in a browser and is kept as is so
-- the dashboard can show it again; a secret key (sk_live_...) is for a store's own server, shown
-- once, and only its SHA-256 is kept. Both carry the tenant id, because every table is behind
-- tenant row security and the lookup must know the store first. A store has one public key at a
-- time (rotating revokes the old one) and any number of secret keys.
CREATE TABLE IF NOT EXISTS store_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('public', 'secret')),
    name TEXT NOT NULL DEFAULT '',
    -- The whole key for a public key; the start of the key (to recognize it) for a secret one.
    display TEXT NOT NULL,
    secret_hash BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_store_keys_tenant ON store_keys(tenant_id, kind, created_at DESC);
-- At most one live public key per store.
CREATE UNIQUE INDEX IF NOT EXISTS uq_store_keys_live_public ON store_keys(tenant_id) WHERE kind = 'public' AND revoked_at IS NULL;

ALTER TABLE store_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_keys ON store_keys;
CREATE POLICY tenant_isolation_store_keys ON store_keys
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- The web addresses allowed to use the public key from a browser (CORS), as host or host:port,
-- for example mystore.com or localhost:3000. A browser request from any other address is refused.
CREATE TABLE IF NOT EXISTS store_origins (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    host CITEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, host)
);

ALTER TABLE store_origins ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_origins FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_origins ON store_origins;
CREATE POLICY tenant_isolation_store_origins ON store_origins
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
