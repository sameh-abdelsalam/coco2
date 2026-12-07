-- Every uploaded image (owner 2026-12-07, old images deleted by themselves): the daily sweep
-- (internal/uploads/sweep.go) deletes an upload no record ever used; one seen in use is kept.
CREATE TABLE IF NOT EXISTS uploaded_images (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    thumb_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    used_at TIMESTAMPTZ,
    PRIMARY KEY (tenant_id, key)
);
CREATE INDEX IF NOT EXISTS idx_uploaded_images_unused ON uploaded_images (tenant_id, created_at) WHERE used_at IS NULL;
ALTER TABLE uploaded_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE uploaded_images FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_uploaded_images ON uploaded_images;
CREATE POLICY tenant_isolation_uploaded_images ON uploaded_images
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
