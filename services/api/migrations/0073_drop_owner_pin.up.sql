-- Drops tenants.owner_pin_hash, left unused since the owner PIN was removed.
ALTER TABLE tenants DROP COLUMN IF EXISTS owner_pin_hash;
