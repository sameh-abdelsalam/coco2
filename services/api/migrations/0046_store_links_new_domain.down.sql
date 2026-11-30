DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id, slug FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE store_settings
           SET store = jsonb_set(store, '{link}', to_jsonb('kokoorders.online/store/' || t.slug::text))
         WHERE tenant_id = t.id AND store->>'link' = 'cocoorders.com/store/' || t.slug::text;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
