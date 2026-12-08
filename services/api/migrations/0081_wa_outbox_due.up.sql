-- Stores with WhatsApp messages to send (plan PLAN_wa_messages, owner 2026-12-08: hundreds of
-- thousands of stores). The worker reads only these stores each pass instead of every store; a
-- new outbox row adds its store (trigger), and the worker removes it once nothing is left. No
-- merchant data here, so no row security (the outbox itself keeps it).
CREATE TABLE IF NOT EXISTS wa_outbox_due (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    since TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION wa_outbox_mark_due() RETURNS trigger AS $$
BEGIN
    -- DO UPDATE (not NOTHING) locks the row until this transaction ends, so the worker's removal
    -- waits for it and then sees the new message (no wake-up is lost).
    INSERT INTO wa_outbox_due (tenant_id) VALUES (NEW.tenant_id)
        ON CONFLICT (tenant_id) DO UPDATE SET since = wa_outbox_due.since;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS wa_outbox_due_on_insert ON whatsapp_outbox;
CREATE TRIGGER wa_outbox_due_on_insert AFTER INSERT ON whatsapp_outbox
    FOR EACH ROW EXECUTE FUNCTION wa_outbox_mark_due();

-- Messages already waiting when this runs (store by store: the outbox has row security).
DO $$
DECLARE t UUID;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t::text, true);
        INSERT INTO wa_outbox_due (tenant_id)
            SELECT t WHERE EXISTS (SELECT 1 FROM whatsapp_outbox WHERE tenant_id = t AND status IN ('queued', 'handed'))
            ON CONFLICT DO NOTHING;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
