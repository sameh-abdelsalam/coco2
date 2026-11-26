-- Tenant isolation that PostgreSQL enforces even for the table owner.
-- The app connects as the role that owns the tables; without FORCE, PostgreSQL skips row-level
-- security for the owner, so one merchant's query could see another's rows if a tenant filter
-- were ever missing.
DO $$
DECLARE t record;
BEGIN
    FOR t IN SELECT c.relname FROM pg_class c
             WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relrowsecurity
    LOOP
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t.relname);
    END LOOP;
END $$;

-- Login is the one query that runs before the tenant is known: it finds the user by email.
-- It sets app.login_lookup inside its own transaction; nothing else ever sets it.
DROP POLICY IF EXISTS login_lookup_users ON users;
CREATE POLICY login_lookup_users ON users FOR SELECT
    USING (current_setting('app.login_lookup', true) = 'on');
