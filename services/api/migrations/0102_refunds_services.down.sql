DROP TABLE IF EXISTS store_services_off;
ALTER TABLE subscription_payments DROP COLUMN IF EXISTS refunded_at, DROP COLUMN IF EXISTS refunded_piasters;
