-- The guided setup of a new store: the steps its owner went through, and whether it opens by itself (owner, 2026-12-25).
ALTER TABLE store_settings ADD COLUMN setup JSONB NOT NULL DEFAULT '{}';
