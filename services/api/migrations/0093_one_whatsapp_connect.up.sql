-- One WhatsApp connect (owner, 2026-12-10): a number connected through Meta always reaches the inbox,
-- and «تأكيد الطلبات» is only a use of it (confirmations); the confirmations-only connect is gone.
ALTER TABLE meta_channels DROP COLUMN IF EXISTS inbox;
