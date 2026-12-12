-- The subscription money rules the code already keeps, as the database's last word.
-- platform_settings.subscription_price (the 9-month price) has had CHECK (> 0) since 0071,
-- but price_3m and price_6m (0097) got none, so a zero or negative 3/6-month price could be
-- stored and a store would be charged it. A payment's amount is never negative (0 is a plan the platform granted, billing/admin.go), its refund never
-- passes what was paid (billing/refund.go), and plan/months are the three plans of
-- billing/plans.go. NOT VALID: old rows are not scanned, new and changed rows are checked.
ALTER TABLE platform_settings
    ADD CONSTRAINT platform_settings_price_3m_positive CHECK (price_3m IS NULL OR price_3m > 0) NOT VALID,
    ADD CONSTRAINT platform_settings_price_6m_positive CHECK (price_6m IS NULL OR price_6m > 0) NOT VALID;
ALTER TABLE subscription_payments
    ADD CONSTRAINT subscription_payments_amount_not_negative CHECK (amount_piasters >= 0) NOT VALID,
    ADD CONSTRAINT subscription_payments_refund_within_paid
        CHECK (refunded_piasters >= 0 AND refunded_piasters <= amount_piasters) NOT VALID,
    ADD CONSTRAINT subscription_payments_plan_known CHECK (plan IN ('3m', '6m', '9m')) NOT VALID,
    ADD CONSTRAINT subscription_payments_months_positive CHECK (months > 0) NOT VALID;
