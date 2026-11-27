-- Store links move under /store/ (owner, 2026-11-27): every store is served by the one platform
-- store at kokoorders.online/store/<slug>; kokoorders.online itself is koko's own page. The link
-- saved at sign-up is updated store by store (store_settings keeps forced row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id, slug FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE store_settings
           SET store = jsonb_set(store, '{link}', to_jsonb('kokoorders.online/store/' || t.slug::text))
         WHERE tenant_id = t.id
           AND (store->>'link' IS NULL OR store->>'link' = 'kokoorders.online/' || t.slug::text);
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
