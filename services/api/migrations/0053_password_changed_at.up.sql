-- When a user's password last changed (owner, 2026-12-03): a sign-in token issued before it no
-- longer works, so a new password signs out every other browser. CoCo Pay phone keys are separate
-- and keep working.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
