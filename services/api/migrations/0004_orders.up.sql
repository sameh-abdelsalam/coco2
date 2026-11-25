CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_number TEXT NOT NULL,
    order_date TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'store' CHECK (channel IN ('store', 'manual')),
    source TEXT NOT NULL DEFAULT 'direct',
    source_label TEXT NOT NULL DEFAULT 'بدون إعلان',
    source_color TEXT NOT NULL DEFAULT '',
    customer_id UUID REFERENCES customers(id),
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_alt_phone TEXT NOT NULL DEFAULT '',
    customer_city TEXT NOT NULL DEFAULT '',
    customer_governorate TEXT NOT NULL DEFAULT '',
    customer_area TEXT NOT NULL DEFAULT '',
    customer_address TEXT NOT NULL DEFAULT '',
    customer_has_whatsapp BOOLEAN NOT NULL DEFAULT true,
    delivery_success_rate INT NOT NULL DEFAULT 100,
    items_count INT NOT NULL DEFAULT 0,
    items_summary TEXT NOT NULL DEFAULT '',
    total_piasters BIGINT NOT NULL DEFAULT 0,
    shipping_fee_piasters BIGINT NOT NULL DEFAULT 0,
    previous_due_piasters BIGINT NOT NULL DEFAULT 0,
    discount_code TEXT NOT NULL DEFAULT '',
    code_discount_piasters BIGINT NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'ج.م',
    payment_method TEXT NOT NULL DEFAULT 'cod' CHECK (payment_method IN ('online', 'cod')),
    payment_plan TEXT NOT NULL DEFAULT 'cod' CHECK (payment_plan IN ('cod', 'wallet', 'deposit')),
    payment_channel TEXT NOT NULL DEFAULT '',
    deposit_amount_piasters BIGINT NOT NULL DEFAULT 0,
    delivery_status TEXT NOT NULL DEFAULT 'new',
    confirmed_by TEXT CHECK (confirmed_by IN ('manual', 'auto')),
    cancelled_by TEXT CHECK (cancelled_by IN ('manual', 'auto')),
    stock_held BOOLEAN NOT NULL DEFAULT false,
    carrier TEXT NOT NULL DEFAULT '',
    carrier_label TEXT NOT NULL DEFAULT '',
    tracking_number TEXT NOT NULL DEFAULT '',
    transfer JSONB,
    confirmation JSONB,
    lost JSONB,
    attribution JSONB,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, order_number)
);

CREATE TABLE IF NOT EXISTS order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    variant TEXT NOT NULL DEFAULT '',
    quantity INT NOT NULL,
    unit_price_piasters BIGINT NOT NULL,
    image TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_money_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    kind TEXT NOT NULL CHECK (kind IN ('transfer', 'credit', 'cod_collected', 'refund', 'remittance', 'compensation', 'charge')),
    amount_piasters BIGINT NOT NULL,
    fee_piasters BIGINT NOT NULL DEFAULT 0,
    channel TEXT NOT NULL DEFAULT '',
    reference TEXT NOT NULL DEFAULT '',
    actor_by TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    kind TEXT NOT NULL,
    text TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_status ON orders(tenant_id, delivery_status);
CREATE INDEX IF NOT EXISTS idx_ledger_order ON order_money_ledger(order_id);
CREATE INDEX IF NOT EXISTS idx_history_order ON order_history(order_id);

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_orders ON orders;
CREATE POLICY tenant_isolation_orders ON orders
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_order_items ON order_items;
CREATE POLICY tenant_isolation_order_items ON order_items
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE order_money_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_ledger ON order_money_ledger;
CREATE POLICY tenant_isolation_ledger ON order_money_ledger
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

ALTER TABLE order_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_history ON order_history;
CREATE POLICY tenant_isolation_history ON order_history
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
