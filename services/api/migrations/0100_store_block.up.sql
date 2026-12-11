-- Permanent block (owner 2026-12-11): a blocked store is closed with no payment and deleted 30 days
-- after blocked_at; its owner's phone and email and the devices that signed in to it cannot open a new
-- store. platform_bans keeps no link to the store, so it outlives the deletion; unblocking removes it.
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_status_check CHECK (status IN ('active', 'maintenance', 'suspended', 'blocked'));
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;

-- The dashboard's browser id (X-Device header), saved at sign-up and sign-in. Platform table: only
-- the API and the platform panel read it.
CREATE TABLE IF NOT EXISTS tenant_devices (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, device_id)
);

CREATE TABLE IF NOT EXISTS platform_bans (
    kind       TEXT NOT NULL CHECK (kind IN ('phone', 'email', 'device')),
    value      TEXT NOT NULL,
    tenant_id  UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (kind, value)
);
CREATE INDEX IF NOT EXISTS idx_platform_bans_tenant ON platform_bans (tenant_id);

-- One device per account (owner 2026-12-11): a new sign-in ends every older one (auth.staleSession).
ALTER TABLE users ADD COLUMN IF NOT EXISTS signed_in_at TIMESTAMPTZ;
