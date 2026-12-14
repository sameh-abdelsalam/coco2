ALTER TABLE ai_tool_tokens DROP COLUMN IF EXISTS can_publish;
ALTER TABLE subscription_payments DROP COLUMN IF EXISTS period_to, DROP COLUMN IF EXISTS period_from;
