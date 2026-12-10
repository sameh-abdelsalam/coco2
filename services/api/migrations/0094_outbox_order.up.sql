-- The customer's reply is matched to the order's confirmation messages by order (reply time,
-- PROJECT_MAP orders trap): every message of the store was read for it (C3, 2026-12-10).
CREATE INDEX IF NOT EXISTS idx_outbox_tenant_order ON whatsapp_outbox (tenant_id, order_id);
