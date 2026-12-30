-- When the merchant deleted the abandoned cart of this store cart (owner's launch check, 2026-12-30):
-- without it the next pass listed the same cart again a minute later.
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS dropped_at TIMESTAMPTZ;
