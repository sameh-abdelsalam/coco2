-- The platform's own database functions are named coco_* (owner, 2026-12-09: no koko anywhere).
-- Renaming keeps triggers, indexes and generated columns working (they point at the function, not
-- its name); bodies that call another of these functions by name are rewritten to the new names.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'koko\_%' LOOP
    EXECUTE format('ALTER FUNCTION %s RENAME TO %I', r.oid::regprocedure, 'coco_' || substr(r.proname, 6));
  END LOOP;
  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'coco\_%' AND p.prosrc LIKE '%koko\_%' LOOP
    EXECUTE replace(pg_get_functiondef(r.oid), 'koko_', 'coco_');
  END LOOP;
END $$;
