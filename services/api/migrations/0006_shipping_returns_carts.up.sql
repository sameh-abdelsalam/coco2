CREATE TABLE IF NOT EXISTS integrations (
    id TEXT NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('payment', 'shipping')),
    name TEXT NOT NULL,
    installed BOOLEAN NOT NULL DEFAULT false,
    enabled BOOLEAN NOT NULL DEFAULT false,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    order_number TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    holder TEXT NOT NULL,
    holder_type TEXT NOT NULL CHECK (holder_type IN ('company', 'courier')),
    amount_piasters BIGINT NOT NULL,
    fees_piasters BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('out_for_delivery', 'held', 'remitted', 'short')),
    collected_at TEXT NOT NULL DEFAULT '',
    remitted_at TEXT NOT NULL DEFAULT '',
    remittance_ref TEXT NOT NULL DEFAULT '',
    short_amount_piasters BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS return_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('refusal', 'return', 'exchange')),
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    order_number TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    governorate TEXT NOT NULL,
    fault_by TEXT NOT NULL CHECK (fault_by IN ('customer', 'store')),
    reason TEXT NOT NULL DEFAULT '',
    shipping_cost_piasters BIGINT NOT NULL DEFAULT 0,
    customer_share_piasters BIGINT NOT NULL DEFAULT 0,
    paid_by_customer_piasters BIGINT NOT NULL DEFAULT 0,
    surcharge_piasters BIGINT NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    money_status TEXT NOT NULL,
    case_date TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    return_tracking TEXT NOT NULL DEFAULT '',
    carried_to_order TEXT NOT NULL DEFAULT '',
    received BOOLEAN NOT NULL DEFAULT false,
    exchange_order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    exchange_order_number TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS return_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    return_case_id UUID NOT NULL REFERENCES return_cases(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    variant TEXT NOT NULL DEFAULT '',
    quantity INT NOT NULL,
    unit_price_piasters BIGINT NOT NULL,
    condition TEXT NOT NULL CHECK (condition IN ('good', 'damaged', 'customer_damaged'))
);

CREATE TABLE IF NOT EXISTS damaged_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    product_name TEXT NOT NULL,
    variant TEXT NOT NULL DEFAULT '',
    quantity INT NOT NULL,
    unit_cost_piasters BIGINT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('return', 'warehouse', 'shipping')),
    order_number TEXT NOT NULL DEFAULT '',
    return_id UUID REFERENCES return_cases(id) ON DELETE SET NULL,
    reason TEXT NOT NULL DEFAULT '',
    item_date TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'written_off', 'repaired', 'to_supplier', 'claimed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS abandoned_carts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    customer_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    source TEXT NOT NULL DEFAULT '',
    last_activity TIMESTAMPTZ NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('abandoned', 'recovered_self', 'recovered_whatsapp')),
    order_number TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS tracking_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('meta', 'tiktok', 'google', 'snapchat')),
    event TEXT NOT NULL,
    order_number TEXT NOT NULL DEFAULT '',
    at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ok BOOLEAN NOT NULL,
    error TEXT NOT NULL DEFAULT ''
);

ALTER TABLE integrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_integrations ON integrations;
CREATE POLICY tenant_isolation_integrations ON integrations
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE collections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_collections ON collections;
CREATE POLICY tenant_isolation_collections ON collections
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE return_cases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_return_cases ON return_cases;
CREATE POLICY tenant_isolation_return_cases ON return_cases
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE return_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_return_items ON return_items;
CREATE POLICY tenant_isolation_return_items ON return_items
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE damaged_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_damaged_items ON damaged_items;
CREATE POLICY tenant_isolation_damaged_items ON damaged_items
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE abandoned_carts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_abandoned_carts ON abandoned_carts;
CREATE POLICY tenant_isolation_abandoned_carts ON abandoned_carts
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE tracking_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_tracking_events ON tracking_events;
CREATE POLICY tenant_isolation_tracking_events ON tracking_events
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
