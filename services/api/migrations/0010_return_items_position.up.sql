-- Keeps the pieces of a return case in the order they were chosen.
ALTER TABLE return_items ADD COLUMN IF NOT EXISTS position INT NOT NULL DEFAULT 0;
