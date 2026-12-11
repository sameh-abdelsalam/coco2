-- Refunds of subscription payments (owner 2026-12-11): the amount sent back through EasyKash; a full
-- refund also takes the plan's months off the subscription.
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS refunded_piasters BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;
-- Services the platform turned off for one store (owner 2026-12-11): whatsapp, payments (online
-- payment for customers), ai, shipping. A platform table: no row means the service is on.
CREATE TABLE IF NOT EXISTS store_services_off (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    service   TEXT NOT NULL CHECK (service IN ('whatsapp', 'payments', 'ai', 'shipping')),
    off_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, service)
);
