-- Subscription lock (owner 2026-12-11): two email warnings, a day before a stopped store is closed and
-- a week before a closed store is deleted.
ALTER TABLE subscription_notices DROP CONSTRAINT IF EXISTS subscription_notices_kind_check;
ALTER TABLE subscription_notices ADD CONSTRAINT subscription_notices_kind_check
    CHECK (kind IN ('pay', 'ending7', 'ending1', 'ended', 'closing', 'deleting'));
