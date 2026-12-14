-- The per-store service switches are gone (owner, 2026-12-14): a store either works or is stopped.
DROP TABLE IF EXISTS store_services_off;

-- What the store's current period is (owner, 2026-12-14): trial (sign-up, or a trial the platform
-- gave), paid (paid through EasyKash) or manual (a plan the platform turned on by hand). Each
-- writer of tenants.paid_until sets it, so every screen reads one answer instead of guessing.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS period_kind TEXT NOT NULL DEFAULT 'trial'
    CHECK (period_kind IN ('trial', 'paid', 'manual'));
UPDATE tenants t SET period_kind = CASE
    (SELECT p.method FROM subscription_payments p WHERE p.tenant_id = t.id AND p.status = 'paid' ORDER BY p.paid_at DESC LIMIT 1)
    WHEN 'platform' THEN 'manual' ELSE 'paid' END
WHERE EXISTS (SELECT 1 FROM subscription_payments p WHERE p.tenant_id = t.id AND p.status = 'paid');
