DROP TRIGGER IF EXISTS orders_sweep_due_mark ON orders;
DROP FUNCTION IF EXISTS orders_mark_sweep_due();
DROP TABLE IF EXISTS orders_sweep_due;

CREATE OR REPLACE FUNCTION wa_outbox_mark_due() RETURNS trigger AS $$
BEGIN
    INSERT INTO wa_outbox_due (tenant_id) VALUES (NEW.tenant_id)
        ON CONFLICT (tenant_id) DO UPDATE SET since = wa_outbox_due.since;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
