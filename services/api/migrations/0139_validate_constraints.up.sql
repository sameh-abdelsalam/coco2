-- The checks and references added as NOT VALID (0045 to 0119) guarded new and changed rows only. Every old row
-- was tried against them on the live database on 2026-12-30 and passed, so each now covers the whole table.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
           WHERE NOT convalidated AND connamespace = current_schema()::regnamespace
           ORDER BY conrelid::regclass::text, conname LOOP
    EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
END $$;
