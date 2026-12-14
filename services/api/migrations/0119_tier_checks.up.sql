-- The customer tiers the rating functions return (customer_rating in 0089:
-- blocked, new, critical, trusted, good, risky; platform_rating: new, watch,
-- good, trusted, risky), as the database's last word. customers.tier and the
-- two tier columns kept on each order had no CHECK, so any other string
-- could be stored and would fall out of the tier tabs and filters. The order
-- columns keep '' for an order whose confirmation never started. NOT VALID:
-- rows already there are not scanned, new and changed rows are checked.
ALTER TABLE customers
    ADD CONSTRAINT customers_tier_known CHECK (tier IN
        ('blocked', 'new', 'critical', 'trusted', 'good', 'risky')) NOT VALID;
ALTER TABLE orders
    ADD CONSTRAINT orders_customer_tier_known CHECK (customer_tier IN
        ('', 'blocked', 'new', 'critical', 'trusted', 'good', 'risky')) NOT VALID,
    ADD CONSTRAINT orders_customer_platform_tier_known CHECK (customer_platform_tier IN
        ('', 'new', 'watch', 'good', 'trusted', 'risky')) NOT VALID;
