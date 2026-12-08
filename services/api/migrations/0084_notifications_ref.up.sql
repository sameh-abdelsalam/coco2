-- One event, one notification (2026-12-08): ref names the event (for example order:<id>:delivered);
-- a repeated event with the same ref (a carrier sending the same status twice) adds nothing.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS ref TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_ref ON notifications (tenant_id, ref) WHERE ref <> '';
