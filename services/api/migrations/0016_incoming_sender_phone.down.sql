DROP INDEX IF EXISTS idx_incoming_sender_phone;
ALTER TABLE incoming_transfers DROP COLUMN IF EXISTS sender_phone;
