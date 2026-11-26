ALTER TABLE order_items DROP COLUMN IF EXISTS position;
DROP INDEX IF EXISTS idx_items_order;
DROP INDEX IF EXISTS idx_orders_tenant_needs_action;
DROP INDEX IF EXISTS idx_orders_tenant_view;
DROP INDEX IF EXISTS idx_orders_tenant_created;
ALTER TABLE orders
    DROP COLUMN IF EXISTS customer_open_orders,
    DROP COLUMN IF EXISTS customer_refused_orders,
    DROP COLUMN IF EXISTS customer_delivered_orders,
    DROP COLUMN IF EXISTS waits_for_transfer,
    DROP COLUMN IF EXISTS needs_action_reason,
    DROP COLUMN IF EXISTS paid_amount_piasters,
    DROP COLUMN IF EXISTS payment_status,
    DROP COLUMN IF EXISTS status_view;
