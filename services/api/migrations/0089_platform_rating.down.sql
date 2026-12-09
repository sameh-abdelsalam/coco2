DROP TRIGGER IF EXISTS trg_track_outcome ON orders;
DROP TRIGGER IF EXISTS trg_untrack_outcome ON orders;
DROP TRIGGER IF EXISTS trg_track_block ON customers;
DROP FUNCTION IF EXISTS platform_rating(TEXT);
DROP FUNCTION IF EXISTS koko_track_outcome();
DROP FUNCTION IF EXISTS koko_untrack_outcome();
DROP FUNCTION IF EXISTS koko_track_block();
DROP FUNCTION IF EXISTS koko_order_outcome(TEXT);
DROP TABLE IF EXISTS phone_outcomes;
DROP TABLE IF EXISTS phone_blocks;
ALTER TABLE orders DROP COLUMN IF EXISTS refusal_disputed;
ALTER TABLE orders DROP COLUMN IF EXISTS customer_platform_tier;
DROP FUNCTION IF EXISTS koko_phone_key(TEXT);
-- customer_rating keeps its 0089 body (the defaults 85 and 70 are only defaults).
