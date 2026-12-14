-- The discount rules the code already keeps (discounts.Validate), as the
-- database's last word. value is in hundredths for both kinds: a percent of
-- 12.5 is 1250 and never passes 10000, a fixed amount is piasters. Without
-- these, a zero or negative value, a percent over 100, or a window that ends
-- before it starts could be stored by any writer that skips Validate.
-- NOT VALID: rows already there are not scanned, new and changed rows are
-- checked at once.
ALTER TABLE discounts
    ADD CONSTRAINT discounts_value_positive CHECK (value > 0) NOT VALID,
    ADD CONSTRAINT discounts_percent_within_100 CHECK (type <> 'percent' OR value <= 10000) NOT VALID,
    ADD CONSTRAINT discounts_min_subtotal_not_negative
        CHECK (min_subtotal_piasters IS NULL OR min_subtotal_piasters >= 0) NOT VALID,
    ADD CONSTRAINT discounts_max_uses_positive CHECK (max_uses IS NULL OR max_uses > 0) NOT VALID,
    ADD CONSTRAINT discounts_used_not_negative CHECK (used >= 0) NOT VALID,
    ADD CONSTRAINT discounts_window_ordered
        CHECK (starts_at IS NULL OR ends_at IS NULL OR ends_at >= starts_at) NOT VALID;
