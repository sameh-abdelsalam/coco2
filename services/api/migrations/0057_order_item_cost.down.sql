ALTER TABLE order_items DROP COLUMN IF EXISTS unit_cost_piasters;
ALTER TABLE orders DROP COLUMN IF EXISTS shipping_billing;
ALTER TABLE orders DROP COLUMN IF EXISTS shipping_cost_piasters;
