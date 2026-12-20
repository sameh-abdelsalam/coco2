-- The deleted keys are not restored; only the column comes back, empty.
ALTER TABLE store_settings ADD COLUMN IF NOT EXISTS style JSONB NOT NULL DEFAULT '{}'::jsonb;
