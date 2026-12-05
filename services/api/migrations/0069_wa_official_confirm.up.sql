-- Order confirmation through the official WhatsApp connect (plan W1/W2, owner 2026-12-06): the
-- store picks one of its officially connected numbers for confirmations; the request goes as the
-- approved template "coco_order_confirm" with three quick-reply buttons. One way at a time: the
-- quick link (Koko Done) is removed before the official one is used, and the reverse.
ALTER TABLE meta_channels
    ADD COLUMN IF NOT EXISTS confirmations BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS template_status TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS template_reason TEXT NOT NULL DEFAULT '',
    -- Each feature is turned on where it is used (owner 2026-12-06): a number connected from the
    -- confirmation page sends confirmations only and joins the inbox only when connected there too.
    ADD COLUMN IF NOT EXISTS inbox BOOLEAN NOT NULL DEFAULT true;
CREATE UNIQUE INDEX IF NOT EXISTS idx_meta_channels_confirmations ON meta_channels (tenant_id) WHERE confirmations;
