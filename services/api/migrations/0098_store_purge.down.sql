DELETE FROM subscription_notices WHERE kind IN ('closing', 'deleting');
ALTER TABLE subscription_notices DROP CONSTRAINT IF EXISTS subscription_notices_kind_check;
ALTER TABLE subscription_notices ADD CONSTRAINT subscription_notices_kind_check
    CHECK (kind IN ('pay', 'ending7', 'ending1', 'ended'));
