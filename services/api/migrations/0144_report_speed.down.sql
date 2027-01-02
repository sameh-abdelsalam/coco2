DROP TRIGGER IF EXISTS store_settings_customer_tiers ON store_settings;
CREATE TRIGGER store_settings_customer_tiers AFTER UPDATE OF order_flow, confirmation ON store_settings
    FOR EACH ROW WHEN (OLD.order_flow IS DISTINCT FROM NEW.order_flow OR OLD.confirmation IS DISTINCT FROM NEW.confirmation)
    EXECUTE FUNCTION coco_settings_customer_tiers();
DROP TRIGGER IF EXISTS orders_buyer_insert ON orders;
DROP TRIGGER IF EXISTS orders_buyer_update ON orders;
DROP TRIGGER IF EXISTS orders_buyer_delete ON orders;
DROP FUNCTION IF EXISTS coco_orders_buyer();
DROP FUNCTION IF EXISTS coco_recount_buyer(UUID, TEXT);
DROP TABLE IF EXISTS store_buyers;
DROP INDEX IF EXISTS idx_orders_period;
ALTER TABLE orders DROP COLUMN IF EXISTS campaign, DROP COLUMN IF EXISTS buyer_phone;
DROP FUNCTION IF EXISTS coco_buyer_phone(TEXT);
CREATE INDEX IF NOT EXISTS idx_orders_period ON orders (tenant_id, created_at) INCLUDE (id, uncounted, delivery_status,
    total_piasters, carrier, carrier_label, source, payment_plan, payment_method, customer_phone_digits,
    customer_governorate, shipping_cost_piasters, shipping_billing);
