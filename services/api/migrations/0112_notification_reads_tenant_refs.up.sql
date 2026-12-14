-- notification_reads (0108) was added after 0104 made every tenant-owned
-- reference carry the tenant, and it missed that pass: its notification_id
-- names a notification of any store, and its user_id names no row at all, so
-- a read mark of store A could point at store B's notification or user and
-- deleting B's notification would cascade into A's rows. The same composite
-- references as 0104, NOT VALID for the same reason: new and changed rows are
-- checked at once, rows already there are not scanned.
CREATE UNIQUE INDEX IF NOT EXISTS uq_notifications_tenant_id ON notifications (tenant_id, id);
ALTER TABLE notification_reads ADD CONSTRAINT fk_notification_reads_notification_id_tenant
    FOREIGN KEY (tenant_id, notification_id) REFERENCES notifications (tenant_id, id) ON DELETE CASCADE NOT VALID;
ALTER TABLE notification_reads ADD CONSTRAINT fk_notification_reads_user_id_tenant
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE NOT VALID;
