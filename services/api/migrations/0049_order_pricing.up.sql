-- Every order keeps how its total was made (owner, 2026-12-01: the order page shows every amount).
-- Before, only the total, the shipping fee, the code discount and the carried amount were kept,
-- so the cash on delivery fee, the payment method's fee and the transfer discount were lost.
-- NULL on orders saved before this migration.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pricing JSONB;
