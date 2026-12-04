-- A receipt the phone could not trust: an SMS through another network message center than the
-- template's sample (owner, 2026-12-04: may be forged). Saved and listed, never matched automatically;
-- the merchant reviews it and confirms the order by hand.
ALTER TABLE incoming_transfers ADD COLUMN IF NOT EXISTS suspect BOOLEAN NOT NULL DEFAULT FALSE;
