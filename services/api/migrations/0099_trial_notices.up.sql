-- Free-week WhatsApp messages (owner 2026-12-11): trial_started (the day of sign-up) and trial3
-- (3 days before the free week ends); ending1 and ended use the free-week templates for a store that never paid.
ALTER TABLE subscription_notices DROP CONSTRAINT IF EXISTS subscription_notices_kind_check;
ALTER TABLE subscription_notices ADD CONSTRAINT subscription_notices_kind_check
    CHECK (kind IN ('pay', 'ending7', 'ending1', 'ended', 'closing', 'deleting', 'trial_started', 'trial3'));
