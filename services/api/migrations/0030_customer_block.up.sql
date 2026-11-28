-- Blocked numbers (owner, 2026-11-28): the merchant blocks a customer's number by hand, and the store
-- refuses new orders from it. Numbers with many refusals are blocked by the orderFlow setting
-- autoBlockRefusals (checked from refused_orders, nothing stored).
ALTER TABLE customers
    ADD COLUMN IF NOT EXISTS blocked BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS blocked_reason TEXT NOT NULL DEFAULT '';
