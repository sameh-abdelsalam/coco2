ALTER TABLE subscription_payments RENAME COLUMN amount_piasters TO amount;
ALTER TABLE subscription_payments ALTER COLUMN amount TYPE NUMERIC(12, 2) USING amount / 100.0;
