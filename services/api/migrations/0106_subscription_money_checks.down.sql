ALTER TABLE subscription_payments
    DROP CONSTRAINT IF EXISTS subscription_payments_months_positive,
    DROP CONSTRAINT IF EXISTS subscription_payments_plan_known,
    DROP CONSTRAINT IF EXISTS subscription_payments_refund_within_paid,
    DROP CONSTRAINT IF EXISTS subscription_payments_amount_not_negative;
ALTER TABLE platform_settings
    DROP CONSTRAINT IF EXISTS platform_settings_price_6m_positive,
    DROP CONSTRAINT IF EXISTS platform_settings_price_3m_positive;
