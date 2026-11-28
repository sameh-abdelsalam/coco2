-- Custom domains (owner, 2026-11-28): a merchant points a domain at koko and the store opens there.
-- Platform tables like tenants (no row security): a domain is looked up before its store is known.
-- The certificate and its key are kept here (the key sealed with APP_SECRET), so every server
-- writes the same files for nginx; one domain per store for now.
CREATE TABLE IF NOT EXISTS store_domains (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    domain CITEXT NOT NULL UNIQUE,
    -- pending: waiting for the DNS record; issuing: DNS is right, the certificate is being made;
    -- active: the store opens on the domain; failed: the last try failed (message says why).
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'issuing', 'active', 'failed')),
    message TEXT NOT NULL DEFAULT '',
    with_www BOOLEAN NOT NULL DEFAULT false,
    attempts INT NOT NULL DEFAULT 0,
    next_check_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    checked_at TIMESTAMPTZ,
    cert_pem TEXT NOT NULL DEFAULT '',
    key_sealed BYTEA,
    cert_expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS store_domains_due ON store_domains (next_check_at);

-- Answers to Let's Encrypt's HTTP check, served by any API server at /.well-known/acme-challenge/.
CREATE TABLE IF NOT EXISTS acme_challenges (
    token TEXT PRIMARY KEY,
    key_auth TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL
);

-- The platform's one Let's Encrypt account (its key sealed with APP_SECRET).
CREATE TABLE IF NOT EXISTS acme_account (
    id INT PRIMARY KEY CHECK (id = 1),
    key_sealed BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
