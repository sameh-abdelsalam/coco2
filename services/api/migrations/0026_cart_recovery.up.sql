-- Abandoned carts and their WhatsApp recovery messages (storefront plan S4).
-- A store cart that has the customer's phone and no order after a while becomes an abandoned cart
-- (cart_id links the two, one abandoned cart per store cart). The worker sends the first and
-- second recovery messages after the delays in store_settings.cart_recovery, and marks the cart
-- recovered when the same cart becomes an order.
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS cart_recovery JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS cart_id UUID;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS first_sent_at TIMESTAMPTZ;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS second_sent_at TIMESTAMPTZ;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS coupon_code TEXT NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS uq_abandoned_carts_cart ON abandoned_carts(tenant_id, cart_id) WHERE cart_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_abandoned_carts_status ON abandoned_carts(tenant_id, status, last_activity);
