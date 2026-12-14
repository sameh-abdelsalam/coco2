-- Indexes for the foreign keys that had none. Deleting a customer, a product
-- variant, an order, a return case, a team member, a webhook endpoint or a
-- user makes PostgreSQL look for the rows that name it; without an index
-- starting at that column each delete reads the whole referencing table, and
-- orders and order_items are the largest tables a store has. Partial where
-- the column is usually NULL, so the index stays small.
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders (tenant_id, customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_variant ON order_items (variant_id) WHERE variant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_incoming_transfers_order ON incoming_transfers (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_return_cases_exchange_order ON return_cases (exchange_order_id) WHERE exchange_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_damaged_items_return ON damaged_items (return_id) WHERE return_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pay_devices_user ON pay_devices (tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_endpoint ON webhook_deliveries (endpoint_id);
CREATE INDEX IF NOT EXISTS idx_notification_reads_user ON notification_reads (user_id);
