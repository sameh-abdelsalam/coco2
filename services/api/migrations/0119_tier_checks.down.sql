ALTER TABLE orders
    DROP CONSTRAINT IF EXISTS orders_customer_platform_tier_known,
    DROP CONSTRAINT IF EXISTS orders_customer_tier_known;
ALTER TABLE customers DROP CONSTRAINT IF EXISTS customers_tier_known;
