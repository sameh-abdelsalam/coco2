-- The suspect order check reads these at every store checkout (orders/signals.go): the orders placed
-- from one address and browser in the last hour, and the orders sent to one exact address in a day.
CREATE INDEX IF NOT EXISTS idx_storefront_carts_visitor ON storefront_carts (tenant_id, client_ip, updated_at)
    WHERE order_id IS NOT NULL AND client_ip <> '';
CREATE INDEX IF NOT EXISTS idx_orders_same_address ON orders (tenant_id, md5(customer_address), created_at)
    WHERE channel = 'store';
