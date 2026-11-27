-- One numbering system for every operation (owner, 2026-11-26): no "#", two letters per kind and
-- a running number per store. Orders become OR-10401 (they were #ORD-10401); the numbers themselves
-- do not change. Every table is behind tenant row security, so the rows are changed store by store.
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE orders SET order_number = 'OR-' || substring(order_number FROM '^#ORD-(.*)$') WHERE order_number LIKE '#ORD-%';
        UPDATE collections SET order_number = 'OR-' || substring(order_number FROM '^#ORD-(.*)$') WHERE order_number LIKE '#ORD-%';
        UPDATE return_cases SET order_number = 'OR-' || substring(order_number FROM '^#ORD-(.*)$') WHERE order_number LIKE '#ORD-%';
        UPDATE return_cases SET exchange_order_number = 'OR-' || substring(exchange_order_number FROM '^#ORD-(.*)$') WHERE exchange_order_number LIKE '#ORD-%';
        UPDATE damaged_items SET order_number = 'OR-' || substring(order_number FROM '^#ORD-(.*)$') WHERE order_number LIKE '#ORD-%';
        UPDATE abandoned_carts SET order_number = 'OR-' || substring(order_number FROM '^#ORD-(.*)$') WHERE order_number LIKE '#ORD-%';
        UPDATE tracking_events SET order_number = 'OR-' || substring(order_number FROM '^#ORD-(.*)$') WHERE order_number LIKE '#ORD-%';
        UPDATE order_history SET text = replace(text, '#ORD-', 'OR-') WHERE text LIKE '%#ORD-%';
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
