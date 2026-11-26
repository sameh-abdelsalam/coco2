-- The mobile number a wallet receipt says the money came from (owner, 2026-11-26). When it is the
-- customer's number on a waiting order and the amount is exact, the transfer matches without the
-- customer typing the transaction number. Stored as 01xxxxxxxxx.
ALTER TABLE incoming_transfers ADD COLUMN IF NOT EXISTS sender_phone TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_incoming_sender_phone ON incoming_transfers(tenant_id, sender_phone) WHERE order_id IS NULL;
