-- Subscription amounts in whole piasters like every other amount (adr 009).
ALTER TABLE subscription_payments ALTER COLUMN amount TYPE BIGINT USING round(amount * 100)::bigint;
ALTER TABLE subscription_payments RENAME COLUMN amount TO amount_piasters;
