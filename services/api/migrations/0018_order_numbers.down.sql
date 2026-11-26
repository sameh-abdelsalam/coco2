DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        UPDATE orders SET order_number = '#ORD-' || substring(order_number FROM '^OR-(.*)$') WHERE order_number LIKE 'OR-%';
        UPDATE collections SET order_number = '#ORD-' || substring(order_number FROM '^OR-(.*)$') WHERE order_number LIKE 'OR-%';
        UPDATE return_cases SET order_number = '#ORD-' || substring(order_number FROM '^OR-(.*)$') WHERE order_number LIKE 'OR-%';
        UPDATE return_cases SET exchange_order_number = '#ORD-' || substring(exchange_order_number FROM '^OR-(.*)$') WHERE exchange_order_number LIKE 'OR-%';
        UPDATE damaged_items SET order_number = '#ORD-' || substring(order_number FROM '^OR-(.*)$') WHERE order_number LIKE 'OR-%';
        UPDATE abandoned_carts SET order_number = '#ORD-' || substring(order_number FROM '^OR-(.*)$') WHERE order_number LIKE 'OR-%';
        UPDATE tracking_events SET order_number = '#ORD-' || substring(order_number FROM '^OR-(.*)$') WHERE order_number LIKE 'OR-%';
        UPDATE order_history SET text = replace(text, 'OR-', '#ORD-') WHERE text LIKE '%OR-%';
    END LOOP;
END $$;
