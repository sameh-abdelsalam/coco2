-- A discount code the merchant chooses to show in the store (owner 2026-12-10): themes list it
-- as an offer (`offers` in the theme contract); every other code stays private to whoever has it.
ALTER TABLE discounts ADD COLUMN IF NOT EXISTS show_in_store BOOLEAN NOT NULL DEFAULT false;
