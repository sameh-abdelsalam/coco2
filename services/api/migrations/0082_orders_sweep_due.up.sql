-- Stores whose orders have timed work (owner 2026-12-08: hundreds of thousands of stores). The
-- worker's sweep reads only these stores every 15 seconds instead of opening every store; an order
-- that becomes due (orders.sweep_due, 0054) adds its store, and the sweep removes a store once none
-- of its orders is due. Each sweep also opens the next 2000 stores after a cursor, which catches a
-- store whose mark was missed (orders/sweep.go). No merchant data here, so no row security.
CREATE TABLE IF NOT EXISTS orders_sweep_due (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    since TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lock-free: when the store is already listed nothing is written, so order writes of one store
-- never wait on each other here.
CREATE OR REPLACE FUNCTION orders_mark_sweep_due() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM orders_sweep_due WHERE tenant_id = NEW.tenant_id) THEN
        INSERT INTO orders_sweep_due (tenant_id) VALUES (NEW.tenant_id) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS orders_sweep_due_mark ON orders;
CREATE TRIGGER orders_sweep_due_mark AFTER INSERT OR UPDATE ON orders
    FOR EACH ROW WHEN (NEW.sweep_due) EXECUTE FUNCTION orders_mark_sweep_due();
-- The outbox mark (0081) becomes lock-free the same way; its worker also re-checks the next 2000
-- stores each pass (whatsapp/worker.go).
-- every 10 minutes (whatsapp/worker.go).
CREATE OR REPLACE FUNCTION wa_outbox_mark_due() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM wa_outbox_due WHERE tenant_id = NEW.tenant_id) THEN
        INSERT INTO wa_outbox_due (tenant_id) VALUES (NEW.tenant_id) ON CONFLICT DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Stores with due orders when this runs (store by store: orders have row security).
DO $$
DECLARE t UUID;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t::text, true);
        INSERT INTO orders_sweep_due (tenant_id)
            SELECT t WHERE EXISTS (SELECT 1 FROM orders WHERE tenant_id = t AND sweep_due)
            ON CONFLICT DO NOTHING;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
