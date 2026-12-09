DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'coco\_%' AND p.proname <> 'coco_rls_probe' LOOP
    EXECUTE format('ALTER FUNCTION %s RENAME TO %I', r.oid::regprocedure, 'koko_' || substr(r.proname, 6));
  END LOOP;
  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.proname LIKE 'koko\_%' AND p.prosrc LIKE '%coco\_%' LOOP
    EXECUTE replace(pg_get_functiondef(r.oid), 'coco_', 'koko_');
  END LOOP;
END $$;
