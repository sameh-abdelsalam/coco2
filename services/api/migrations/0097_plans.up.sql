-- Three subscription plans (owner 2026-12-10): 3, 6 (+1 gift) and 9 (+3 gift) months.
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS price_3m INT, ADD COLUMN IF NOT EXISTS price_6m INT;
ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT '9m',
  ADD COLUMN IF NOT EXISTS months INT NOT NULL DEFAULT 12;
