-- The product's cost at the time of sale (owner, 2026-12-04: profit reports). NULL for lines made
-- before this migration or for a product without a cost; the profit report then uses the
-- variant's current cost and marks the result as estimated.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_cost_piasters BIGINT;

-- The shipment's cost when the order was handed to the carrier, and how that company is paid
-- ('deduct' = taken from the cash it collects, so it also shows inside the remittance fees).
-- NULL for orders shipped before this migration or to an address without a price.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_cost_piasters BIGINT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_billing TEXT NOT NULL DEFAULT '';
