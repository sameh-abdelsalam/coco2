DROP INDEX IF EXISTS idx_outbox_wamid;
ALTER TABLE whatsapp_outbox DROP COLUMN IF EXISTS wamid;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_view_known;
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE orders SET status_view = CASE delivery_status WHEN 'confirmed' THEN 'confirmed_manual' WHEN 'cancelled' THEN 'cancelled_manual' ELSE delivery_status END WHERE status_view = 'action_needed';
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
ALTER TABLE orders
    ADD CONSTRAINT orders_status_view_known CHECK (status_view IN
        ('new', 'awaiting_confirmation', 'confirmation_failed', 'payment_failed',
         'confirmed_manual', 'confirmed_auto', 'cancelled_manual', 'cancelled_auto',
         'processing', 'shipped', 'delivered', 'delivery_refused',
         'full_return', 'partial_return', 'exchanged', 'lost')) NOT VALID;
