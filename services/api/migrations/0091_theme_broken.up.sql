-- A full theme that failed to render at run time (docs/plan AI full theme): the whole store shows its
-- built-in design until the next change of the live design (updated_at newer than broken_at).
ALTER TABLE store_themes ADD COLUMN IF NOT EXISTS broken_at TIMESTAMPTZ;
