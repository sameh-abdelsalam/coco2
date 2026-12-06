ALTER TABLE subscription_payments DROP COLUMN IF EXISTS mobile;
DROP POLICY IF EXISTS platform_read_subscription_payments ON subscription_payments;
DROP POLICY IF EXISTS platform_read_users ON users;
DROP TABLE IF EXISTS platform_settings;
DROP TABLE IF EXISTS platform_admins;
