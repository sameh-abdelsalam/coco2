-- Each member reads the notifications for themself (owner, 2026-12-14): one member opening the
-- bell no longer clears it for the rest of the team. A row says this user read this notification;
-- the rows go with their notification. No old data to keep (development only).
CREATE TABLE IF NOT EXISTS notification_reads (
    notification_id BIGINT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (notification_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_notification_reads_tenant ON notification_reads (tenant_id);
ALTER TABLE notification_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_reads FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_notification_reads ON notification_reads;
CREATE POLICY tenant_isolation_notification_reads ON notification_reads
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
-- The list reads newest first by id, with ?before=<id> for the older ones.
CREATE INDEX IF NOT EXISTS idx_notifications_tenant_id ON notifications (tenant_id, id DESC);
ALTER TABLE notifications DROP COLUMN IF EXISTS read_at;
