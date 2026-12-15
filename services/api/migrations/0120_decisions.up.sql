-- The stretch of time each subscription payment bought, so a full refund takes back only what is
-- left of its own stretch and never cuts a later plan. Rows from before stay NULL (the old rule).
ALTER TABLE subscription_payments
    ADD COLUMN IF NOT EXISTS period_from TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS period_to TIMESTAMPTZ;
-- Whether a connected AI tool may publish by itself, or only prepares drafts the merchant publishes.
ALTER TABLE ai_tool_tokens ADD COLUMN IF NOT EXISTS can_publish BOOLEAN NOT NULL DEFAULT TRUE;
