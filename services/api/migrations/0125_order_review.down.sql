CREATE OR REPLACE FUNCTION coco_track_outcome() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_outcome TEXT := coco_order_outcome(NEW.delivery_status);
    v_phone   TEXT := coco_phone_key(NEW.customer_phone);
BEGIN
    IF v_outcome IS NULL OR v_phone = '' THEN
        DELETE FROM phone_outcomes WHERE order_id = NEW.id;
    ELSE
        INSERT INTO phone_outcomes (order_id, tenant_id, phone, outcome, at, disputed)
        VALUES (NEW.id, NEW.tenant_id, v_phone, v_outcome, CASE WHEN TG_OP = 'INSERT' THEN NEW.created_at ELSE NOW() END, NEW.refusal_disputed)
        ON CONFLICT (order_id) DO UPDATE SET phone = EXCLUDED.phone, outcome = EXCLUDED.outcome, disputed = EXCLUDED.disputed,
            at = CASE WHEN phone_outcomes.outcome = EXCLUDED.outcome THEN phone_outcomes.at ELSE EXCLUDED.at END;
    END IF;
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS orders_sweep_due_mark ON orders;
DROP INDEX IF EXISTS idx_orders_sweep_due;
ALTER TABLE orders DROP COLUMN IF EXISTS sweep_due;
ALTER TABLE orders ADD COLUMN sweep_due BOOLEAN
    GENERATED ALWAYS AS (COALESCE(transfer->>'state' IN ('awaiting', 'checking', 'failed'), false)
        OR (delivery_status = 'new' AND COALESCE(confirmation->>'sentAt', '') <> '')) STORED;
CREATE INDEX IF NOT EXISTS idx_orders_sweep_due ON orders (tenant_id) WHERE sweep_due;
CREATE TRIGGER orders_sweep_due_mark AFTER INSERT OR UPDATE ON orders
    FOR EACH ROW WHEN (NEW.sweep_due) EXECUTE FUNCTION orders_mark_sweep_due();

DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE orders SET status_view = 'new' WHERE status_view = 'under_review';
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_view_known;
ALTER TABLE orders
    ADD CONSTRAINT orders_status_view_known CHECK (status_view IN
        ('new', 'awaiting_confirmation', 'action_needed',
         'confirmed_manual', 'confirmed_auto', 'cancelled_manual', 'cancelled_auto',
         'processing', 'shipped', 'delivered', 'delivery_refused',
         'full_return', 'partial_return', 'exchanged', 'lost')) NOT VALID;

DROP INDEX IF EXISTS idx_orders_review;
ALTER TABLE orders DROP COLUMN IF EXISTS uncounted;
ALTER TABLE orders DROP COLUMN IF EXISTS review;
