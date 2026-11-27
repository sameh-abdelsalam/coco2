-- Store carts (storefront plan S2). The cart lives on the server, so every store, in any
-- language, gets the same totals, and a cart left with a phone number can later become an
-- abandoned cart (S4). The store keeps only the cart id. Items are {productId, variantId,
-- quantity}; prices are always read again from the catalog, never stored from the store.
CREATE TABLE IF NOT EXISTS storefront_carts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    governorate TEXT NOT NULL DEFAULT '',
    area TEXT NOT NULL DEFAULT '',
    payment_method TEXT NOT NULL DEFAULT '',
    plan TEXT NOT NULL DEFAULT '',
    coupon TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL DEFAULT '',
    order_id UUID,
    order_number TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_storefront_carts_tenant ON storefront_carts(tenant_id, updated_at DESC);

ALTER TABLE storefront_carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE storefront_carts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_storefront_carts ON storefront_carts;
CREATE POLICY tenant_isolation_storefront_carts ON storefront_carts
    USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);
