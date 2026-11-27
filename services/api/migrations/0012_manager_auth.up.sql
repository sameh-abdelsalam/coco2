-- Manager approval by authenticator codes (TOTP, RFC 6238). Each manager links an authenticator
-- app; an employee's sensitive action runs only with a valid code from any active manager.
-- The secret is encrypted with the application key (AES-256-GCM, bound to the row) and is never
-- returned after setup. Wrong tries lock a manager for 10 minutes after 5 (failed_attempts,
-- locked_until); last_step stops one code from approving twice.
CREATE TABLE IF NOT EXISTS manager_totp (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    secret_enc BYTEA NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active')),
    last_step BIGINT NOT NULL DEFAULT 0,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    activated_at TIMESTAMPTZ,
    PRIMARY KEY (tenant_id, user_id)
);

-- One line per approval attempt (and per link or unlink by the owner). Never the secret or the code.
CREATE TABLE IF NOT EXISTS manager_auth_audit (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    actor_user_id UUID,
    actor_name TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL DEFAULT '',
    entity_id TEXT NOT NULL DEFAULT '',
    result TEXT NOT NULL CHECK (result IN ('accepted', 'rejected', 'locked')),
    reason TEXT NOT NULL DEFAULT '',
    manager_user_id UUID,
    manager_name TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_manager_auth_audit_tenant ON manager_auth_audit(tenant_id, created_at DESC, id DESC);

ALTER TABLE manager_totp ENABLE ROW LEVEL SECURITY;
ALTER TABLE manager_totp FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_manager_totp ON manager_totp;
CREATE POLICY tenant_isolation_manager_totp ON manager_totp
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE manager_auth_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE manager_auth_audit FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_manager_auth_audit ON manager_auth_audit;
CREATE POLICY tenant_isolation_manager_auth_audit ON manager_auth_audit
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
