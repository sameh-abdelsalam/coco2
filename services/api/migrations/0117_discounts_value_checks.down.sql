ALTER TABLE discounts
    DROP CONSTRAINT IF EXISTS discounts_window_ordered,
    DROP CONSTRAINT IF EXISTS discounts_used_not_negative,
    DROP CONSTRAINT IF EXISTS discounts_max_uses_positive,
    DROP CONSTRAINT IF EXISTS discounts_min_subtotal_not_negative,
    DROP CONSTRAINT IF EXISTS discounts_percent_within_100,
    DROP CONSTRAINT IF EXISTS discounts_value_positive;
