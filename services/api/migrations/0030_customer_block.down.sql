ALTER TABLE customers
    DROP COLUMN IF EXISTS blocked_reason,
    DROP COLUMN IF EXISTS blocked;
