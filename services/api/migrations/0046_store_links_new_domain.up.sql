-- koko moves to cocoorders.com (owner, 2026-11-30; the old domain is dropped): the store link
-- saved at sign-up names the new domain.
-- Updated store by store (store_settings keeps forced row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id, slug FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE store_settings
           SET store = jsonb_set(store, '{link}', to_jsonb('cocoorders.com/store/' || t.slug::text))
         WHERE tenant_id = t.id AND store->>'link' = 'kokoorders.online/store/' || t.slug::text;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
