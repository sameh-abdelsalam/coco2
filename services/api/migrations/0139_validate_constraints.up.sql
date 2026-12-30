-- The checks and references added as NOT VALID (0045 to 0119) guarded new and changed rows only. Every old row
-- was tried against them on the live database on 2026-12-30 and passed, so each now covers the whole table.
-- Checking a reference reads both tables as their owner, and forced row security with no store set hides every
-- row from it: good rows look like orphans, bad ones pass unseen (the trap of 0103 and 0110). So it is not
-- forced while the check runs; the tables stay locked until it is back.
DO $$
DECLARE
  c RECORD;
  forced regclass[];
  t regclass;
BEGIN
  SELECT COALESCE(array_agg(DISTINCT r.oid::regclass), '{}') INTO forced
    FROM pg_constraint k JOIN pg_class r ON r.oid IN (k.conrelid, k.confrelid)
    WHERE NOT k.convalidated AND k.contype = 'f' AND k.connamespace = current_schema()::regnamespace
      AND r.relforcerowsecurity;
  FOREACH t IN ARRAY forced LOOP
    EXECUTE format('ALTER TABLE %s NO FORCE ROW LEVEL SECURITY', t);
  END LOOP;
  FOR c IN SELECT conrelid::regclass AS tbl, conname FROM pg_constraint
           WHERE NOT convalidated AND connamespace = current_schema()::regnamespace
           ORDER BY conrelid::regclass::text, conname LOOP
    EXECUTE format('ALTER TABLE %s VALIDATE CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;
  FOREACH t IN ARRAY forced LOOP
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
