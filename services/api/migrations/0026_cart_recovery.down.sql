DROP INDEX IF EXISTS idx_abandoned_carts_status;
DROP INDEX IF EXISTS uq_abandoned_carts_cart;
ALTER TABLE abandoned_carts DROP COLUMN IF EXISTS coupon_code;
ALTER TABLE abandoned_carts DROP COLUMN IF EXISTS second_sent_at;
ALTER TABLE abandoned_carts DROP COLUMN IF EXISTS first_sent_at;
ALTER TABLE abandoned_carts DROP COLUMN IF EXISTS cart_id;
ALTER TABLE store_settings DROP COLUMN IF EXISTS cart_recovery;
