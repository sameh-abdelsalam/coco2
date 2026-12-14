-- Back as it was in 0001, empty: the hashes it held are gone with the column.
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS owner_pin_hash TEXT NOT NULL DEFAULT '';
