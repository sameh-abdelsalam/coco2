ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
DROP INDEX IF EXISTS idx_notifications_tenant_id;
DROP TABLE IF EXISTS notification_reads;
