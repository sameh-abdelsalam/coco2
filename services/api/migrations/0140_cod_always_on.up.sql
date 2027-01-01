-- Cash on delivery is always on in every store (owner, 2027-01-01): a store without it gets it, one that turned it
-- off gets it back with its own fee and limit. New stores get it at sign-up. Store by store (row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        INSERT INTO integrations (id, tenant_id, kind, name, installed, enabled, settings)
        VALUES ('cod', t.id, 'payment', 'الدفع عند الاستلام', true, true, '{}'::jsonb)
        ON CONFLICT (tenant_id, id) DO UPDATE SET installed = true, enabled = true, updated_at = NOW()
          WHERE NOT (integrations.installed AND integrations.enabled);
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
