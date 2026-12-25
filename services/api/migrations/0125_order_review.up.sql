-- Suspect orders (owner 2026-12-25): a store order the check doubts is saved as any other and only
-- held: no confirmation message, no ads purchase, out of the lists and reports, until the merchant
-- decides or its time ends (orders/review.go).
-- review: {state: waiting | released | fake | duplicate, kind, reasons, duplicateOf, releaseAt, flood}.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS review JSONB;

-- Held, fake or a cancelled duplicate: counted in no report, no ads event and no platform rating.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS uncounted BOOLEAN
    GENERATED ALWAYS AS (COALESCE(review->>'state' IN ('waiting', 'fake', 'duplicate'), false)) STORED;

CREATE INDEX IF NOT EXISTS idx_orders_review ON orders (tenant_id, created_at DESC) WHERE review IS NOT NULL;

-- The shown status of a held order.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_view_known;
ALTER TABLE orders
    ADD CONSTRAINT orders_status_view_known CHECK (status_view IN
        ('new', 'under_review', 'awaiting_confirmation', 'action_needed',
         'confirmed_manual', 'confirmed_auto', 'cancelled_manual', 'cancelled_auto',
         'processing', 'shipped', 'delivered', 'delivery_refused',
         'full_return', 'partial_return', 'exchanged', 'lost')) NOT VALID;

-- A held order with a release time is timed work too, so the worker's sweep opens its store.
DROP TRIGGER IF EXISTS orders_sweep_due_mark ON orders;
DROP INDEX IF EXISTS idx_orders_sweep_due;
ALTER TABLE orders DROP COLUMN IF EXISTS sweep_due;
ALTER TABLE orders ADD COLUMN sweep_due BOOLEAN
    GENERATED ALWAYS AS (COALESCE(transfer->>'state' IN ('awaiting', 'checking', 'failed'), false)
        OR (delivery_status = 'new' AND COALESCE(confirmation->>'sentAt', '') <> '')
        OR (delivery_status = 'new' AND COALESCE(review->>'state', '') = 'waiting' AND COALESCE(review->>'releaseAt', '') <> '')) STORED;
CREATE INDEX IF NOT EXISTS idx_orders_sweep_due ON orders (tenant_id) WHERE sweep_due;
CREATE TRIGGER orders_sweep_due_mark AFTER INSERT OR UPDATE ON orders
    FOR EACH ROW WHEN (NEW.sweep_due) EXECUTE FUNCTION orders_mark_sweep_due();

-- One store marking an order fake never touches the number's rating on the platform.
CREATE OR REPLACE FUNCTION coco_track_outcome() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_outcome TEXT := coco_order_outcome(NEW.delivery_status);
    v_phone   TEXT := coco_phone_key(NEW.customer_phone);
BEGIN
    IF v_outcome IS NULL OR v_phone = '' OR NEW.uncounted THEN
        DELETE FROM phone_outcomes WHERE order_id = NEW.id;
    ELSE
        INSERT INTO phone_outcomes (order_id, tenant_id, phone, outcome, at, disputed)
        VALUES (NEW.id, NEW.tenant_id, v_phone, v_outcome, CASE WHEN TG_OP = 'INSERT' THEN NEW.created_at ELSE NOW() END, NEW.refusal_disputed)
        ON CONFLICT (order_id) DO UPDATE SET phone = EXCLUDED.phone, outcome = EXCLUDED.outcome, disputed = EXCLUDED.disputed,
            at = CASE WHEN phone_outcomes.outcome = EXCLUDED.outcome THEN phone_outcomes.at ELSE EXCLUDED.at END;
    END IF;
    RETURN NULL;
END $$;
