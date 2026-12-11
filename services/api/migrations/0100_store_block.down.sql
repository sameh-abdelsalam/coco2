ALTER TABLE users DROP COLUMN IF EXISTS signed_in_at;
DROP TABLE IF EXISTS platform_bans;
DROP TABLE IF EXISTS tenant_devices;
ALTER TABLE tenants DROP COLUMN IF EXISTS blocked_at;
UPDATE tenants SET status = 'suspended' WHERE status = 'blocked';
ALTER TABLE tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE tenants ADD CONSTRAINT tenants_status_check CHECK (status IN ('active', 'maintenance', 'suspended'));
