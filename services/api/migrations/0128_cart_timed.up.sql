-- Whether the time from the cart to the order says anything about the buyer (orders/signals.go):
-- not on a merchant's own site, whose one form may make the cart at the moment it orders.
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS timed BOOLEAN NOT NULL DEFAULT true;
