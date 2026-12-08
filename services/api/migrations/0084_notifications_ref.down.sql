DROP INDEX IF EXISTS uq_notifications_ref;
ALTER TABLE notifications DROP COLUMN IF EXISTS ref;
