-- Repairs two backfills that never touched a row. 0045 (order_items.variant_id) and 0089
-- (phone_outcomes, phone_blocks) read and wrote tables under forced row security without
-- setting app.current_tenant_id, so every row was invisible to them: order lines saved before
-- 0045 still move stock by product name, and orders finished before 0089 (and customers
-- blocked before it) are missing from the platform rating. The same work, store by store.
-- Idempotent: a row the triggers already keep is left as it is, apart from a drifted
-- phone_outcomes line, which is put back in step with its order.
DO $$
DECLARE t UUID;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t::text, true);

        UPDATE order_items i SET variant_id = (
            SELECT v.id FROM product_variants v JOIN products p ON p.id = v.product_id
            WHERE p.tenant_id = i.tenant_id AND v.tenant_id = i.tenant_id AND p.name = i.name
            ORDER BY (v.name = i.variant) DESC, v.position, v.id LIMIT 1)
        WHERE i.tenant_id = t AND i.variant_id IS NULL;

        INSERT INTO phone_outcomes (order_id, tenant_id, phone, outcome, at, disputed)
        SELECT id, tenant_id, coco_phone_key(customer_phone), coco_order_outcome(delivery_status),
               updated_at, refusal_disputed
        FROM orders
        WHERE tenant_id = t AND coco_order_outcome(delivery_status) IS NOT NULL
          AND coco_phone_key(customer_phone) <> ''
        ON CONFLICT (order_id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, phone = EXCLUDED.phone,
            outcome = EXCLUDED.outcome, disputed = EXCLUDED.disputed,
            at = CASE WHEN phone_outcomes.outcome = EXCLUDED.outcome THEN phone_outcomes.at
                      ELSE EXCLUDED.at END;

        INSERT INTO phone_blocks (tenant_id, phone, at)
        SELECT tenant_id, coco_phone_key(phone), created_at FROM customers
        WHERE tenant_id = t AND blocked AND coco_phone_key(phone) <> ''
        ON CONFLICT (phone, tenant_id) DO NOTHING;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;
