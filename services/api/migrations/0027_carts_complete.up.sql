-- Abandoned carts, complete (plan PLAN_carts_ads_2026-11-28, C1).
-- A store cart keeps the visit's source, the furthest checkout step the customer reached and a
-- private token for the recovery link that reopens the same cart. An abandoned cart keeps its
-- value, step, source, score (who to follow up first), a third message and the recovered amount.
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS attribution JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS step TEXT NOT NULL DEFAULT 'cart';
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS recovery_token TEXT NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '');
ALTER TABLE storefront_carts ADD COLUMN IF NOT EXISTS visits INT NOT NULL DEFAULT 1;
CREATE UNIQUE INDEX IF NOT EXISTS uq_storefront_carts_token ON storefront_carts(recovery_token);

ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS value BIGINT NOT NULL DEFAULT 0;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS step TEXT NOT NULL DEFAULT 'cart';
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS attribution JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS governorate TEXT NOT NULL DEFAULT '';
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS score INT NOT NULL DEFAULT 0;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS third_sent_at TIMESTAMPTZ;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS messages_sent INT NOT NULL DEFAULT 0;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS recovered_total BIGINT NOT NULL DEFAULT 0;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS recovered_at TIMESTAMPTZ;
ALTER TABLE abandoned_carts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
