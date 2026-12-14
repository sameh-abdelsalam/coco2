ALTER TABLE orders
    DROP CONSTRAINT IF EXISTS orders_payment_status_known,
    DROP CONSTRAINT IF EXISTS orders_status_view_known,
    DROP CONSTRAINT IF EXISTS orders_delivery_status_known;
