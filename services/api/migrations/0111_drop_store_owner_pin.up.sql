-- Drops store_settings.owner_pin_hash, the owner PIN hash left from 0001.
-- 0073 meant to drop it but named tenants, which never had the column, so the
-- drop was a no-op and the hash column stayed. Nothing in the code reads or
-- writes it (the owner PIN was removed before 0073).
ALTER TABLE store_settings DROP COLUMN IF EXISTS owner_pin_hash;
