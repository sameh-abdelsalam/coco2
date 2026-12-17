-- One shown status for every order that waits on the merchant (owner 2026-12-17): «يحتاج إجراء»
-- (action_needed) replaces confirmation_failed and payment_failed, and a new order a store
-- confirms by hand is no longer a problem (its reason "بانتظار تأكيدك" goes).
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_view_known;

-- Orders are behind tenant row security, so they change store by store (as in 0018).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE orders SET needs_action_reason = '' WHERE needs_action_reason = 'بانتظار تأكيدك';
        UPDATE orders SET status_view = 'new' WHERE status_view IN ('confirmation_failed', 'payment_failed') AND needs_action_reason = '';
        UPDATE orders SET status_view = 'action_needed' WHERE needs_action_reason <> '';
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;

ALTER TABLE orders
    ADD CONSTRAINT orders_status_view_known CHECK (status_view IN
        ('new', 'awaiting_confirmation', 'action_needed',
         'confirmed_manual', 'confirmed_auto', 'cancelled_manual', 'cancelled_auto',
         'processing', 'shipped', 'delivered', 'delivery_refused',
         'full_return', 'partial_return', 'exchanged', 'lost')) NOT VALID;

-- Meta's id of a message sent through the official number, so a later "failed" webhook (no payment
-- method, a number not on WhatsApp, ...) finds the order message it belongs to.
ALTER TABLE whatsapp_outbox ADD COLUMN IF NOT EXISTS wamid TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_outbox_wamid ON whatsapp_outbox(tenant_id, wamid) WHERE wamid <> '';
