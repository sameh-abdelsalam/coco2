-- The profit and insights reports of a big store (measured on the real server, 2027-01-02, docs/17).

-- A phone as one buyer: the same number as +20..., 0020... and 01... is one.
CREATE OR REPLACE FUNCTION coco_buyer_phone(p TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE
        WHEN d LIKE '0020%' AND length(d) = 14 THEN '0' || substr(d, 5)
        WHEN d LIKE '20%' AND length(d) = 12 THEN '0' || substr(d, 3)
        WHEN d ~ '^1[0125][0-9]{8}$' THEN '0' || d
        ELSE d END
    FROM (SELECT regexp_replace(COALESCE(p, ''), '[^0-9]', '', 'g') AS d) x
$$;

-- Kept beside the order, so the reports read no JSON and no phone rule for every order.
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS buyer_phone TEXT GENERATED ALWAYS AS (coco_buyer_phone(customer_phone)) STORED,
    ADD COLUMN IF NOT EXISTS campaign TEXT GENERATED ALWAYS AS (left(COALESCE(attribution->>'campaign', ''), 200)) STORED;

-- The orders of a period for the reports, answered from the index itself: every order column a report
-- sums for a whole period goes in here.
DROP INDEX IF EXISTS idx_orders_period;
CREATE INDEX idx_orders_period ON orders (tenant_id, created_at) INCLUDE (id, uncounted, delivery_status,
    total_piasters, carrier, carrier_label, source, campaign, payment_plan, payment_method, buyer_phone,
    customer_governorate, shipping_cost_piasters, shipping_billing, discount_code, code_discount_piasters);

-- The first counted order of each buyer: "new or returning" read every order the store ever had.
CREATE TABLE IF NOT EXISTS store_buyers (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    phone     TEXT NOT NULL,
    first_at  TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (tenant_id, phone)
);
CREATE INDEX IF NOT EXISTS idx_store_buyers_first ON store_buyers (tenant_id, first_at);
ALTER TABLE store_buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_buyers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_store_buyers ON store_buyers;
CREATE POLICY tenant_isolation_store_buyers ON store_buyers
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

-- Counts one buyer again from the orders (an order left the count, or changed its phone or date).
CREATE OR REPLACE FUNCTION coco_recount_buyer(p_tenant UUID, p_phone TEXT) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    v_first TIMESTAMPTZ;
BEGIN
    IF p_phone = '' THEN RETURN; END IF;
    SELECT MIN(created_at) INTO v_first FROM orders
     WHERE tenant_id = p_tenant AND customer_phone_digits IN (p_phone, '2' || p_phone, '002' || p_phone, substr(p_phone, 2))
       AND buyer_phone = p_phone AND NOT uncounted;
    IF v_first IS NULL THEN
        DELETE FROM store_buyers WHERE tenant_id = p_tenant AND phone = p_phone;
    ELSE
        INSERT INTO store_buyers (tenant_id, phone, first_at) VALUES (p_tenant, p_phone, v_first)
        ON CONFLICT (tenant_id, phone) DO UPDATE SET first_at = EXCLUDED.first_at WHERE store_buyers.first_at <> EXCLUDED.first_at;
    END IF;
END $$;

CREATE OR REPLACE FUNCTION coco_orders_buyer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- A buyer who ordered before changes nothing, so two orders of one buyer never wait for each other.
        IF NOT EXISTS (SELECT 1 FROM store_buyers WHERE tenant_id = NEW.tenant_id AND phone = NEW.buyer_phone AND first_at <= NEW.created_at) THEN
            INSERT INTO store_buyers (tenant_id, phone, first_at) VALUES (NEW.tenant_id, NEW.buyer_phone, NEW.created_at)
            ON CONFLICT (tenant_id, phone) DO UPDATE SET first_at = LEAST(store_buyers.first_at, EXCLUDED.first_at);
        END IF;
        RETURN NULL;
    END IF;
    PERFORM coco_recount_buyer(OLD.tenant_id, OLD.buyer_phone);
    IF TG_OP = 'UPDATE' AND NEW.buyer_phone <> OLD.buyer_phone THEN
        PERFORM coco_recount_buyer(NEW.tenant_id, NEW.buyer_phone);
    END IF;
    RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS orders_buyer_insert ON orders;
CREATE TRIGGER orders_buyer_insert AFTER INSERT ON orders
    FOR EACH ROW WHEN (NOT NEW.uncounted AND NEW.buyer_phone <> '') EXECUTE FUNCTION coco_orders_buyer();
DROP TRIGGER IF EXISTS orders_buyer_update ON orders;
CREATE TRIGGER orders_buyer_update AFTER UPDATE ON orders
    FOR EACH ROW WHEN (OLD.buyer_phone <> NEW.buyer_phone OR OLD.created_at <> NEW.created_at OR OLD.uncounted <> NEW.uncounted)
    EXECUTE FUNCTION coco_orders_buyer();
DROP TRIGGER IF EXISTS orders_buyer_delete ON orders;
CREATE TRIGGER orders_buyer_delete AFTER DELETE ON orders
    FOR EACH ROW WHEN (NOT OLD.uncounted AND OLD.buyer_phone <> '') EXECUTE FUNCTION coco_orders_buyer();

-- Existing orders, store by store (orders keeps forced row security).
DO $$
DECLARE
    t RECORD;
BEGIN
    FOR t IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.current_tenant_id', t.id::text, true);
        INSERT INTO store_buyers (tenant_id, phone, first_at)
        SELECT tenant_id, buyer_phone, MIN(created_at) FROM orders
         WHERE tenant_id = t.id AND NOT uncounted AND buyer_phone <> '' GROUP BY 1, 2
        ON CONFLICT DO NOTHING;
    END LOOP;
    PERFORM set_config('app.current_tenant_id', '', true);
END $$;

-- Every save of these settings rated every customer of the store again (3 to 5 s for 100,000 orders):
-- only the settings customer_rating reads do now.
DROP TRIGGER IF EXISTS store_settings_customer_tiers ON store_settings;
CREATE TRIGGER store_settings_customer_tiers AFTER UPDATE OF order_flow, confirmation ON store_settings
    FOR EACH ROW WHEN (
        (OLD.confirmation->'trustedRate', OLD.order_flow->'goodRate', OLD.order_flow->'autoBlockRefusals', OLD.order_flow->'minDeliveredForTrusted', OLD.order_flow->'criticalRefusals30d', OLD.order_flow->'rateWindowOrders', OLD.order_flow->'rateWindowMonths')
        IS DISTINCT FROM
        (NEW.confirmation->'trustedRate', NEW.order_flow->'goodRate', NEW.order_flow->'autoBlockRefusals', NEW.order_flow->'minDeliveredForTrusted', NEW.order_flow->'criticalRefusals30d', NEW.order_flow->'rateWindowOrders', NEW.order_flow->'rateWindowMonths'))
    EXECUTE FUNCTION coco_settings_customer_tiers();
