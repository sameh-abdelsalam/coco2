-- Platform admin panel (owner 2026-12-07): CoCo's own admins, apart from every store. Who may be an
-- admin is the server setting PLATFORM_ADMIN_EMAILS; this table keeps each admin's password, set
-- by an emailed code. No tenant, no row security: only the platform routes read it.
CREATE TABLE IF NOT EXISTS platform_admins (
    email CITEXT PRIMARY KEY,
    password_hash TEXT NOT NULL,
    password_changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Platform settings set from the panel: one row. A NULL price falls back to SUBSCRIPTION_PRICE_EGP.
CREATE TABLE IF NOT EXISTS platform_settings (
    id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
    subscription_price INT CHECK (subscription_price > 0)
);
INSERT INTO platform_settings (id) VALUES (TRUE) ON CONFLICT DO NOTHING;

-- The panel reads every store's owner and payments in one transaction that sets app.platform_read
-- (billing.platformTx); only the platform routes set it, reading only.
DROP POLICY IF EXISTS platform_read_users ON users;
CREATE POLICY platform_read_users ON users FOR SELECT
    USING (current_setting('app.platform_read', true) = 'on');
DROP POLICY IF EXISTS platform_read_subscription_payments ON subscription_payments;
CREATE POLICY platform_read_subscription_payments ON subscription_payments FOR SELECT
    USING (current_setting('app.platform_read', true) = 'on');

-- The way chosen and the phone sent, so the subscription page explains a payment still awaited.
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS mobile TEXT NOT NULL DEFAULT '';
