-- A message can carry a WhatsApp poll sent right after its text (the confirmation request's
-- answers: confirm, change, cancel). Answers sent after a reply use kind 'reply'.
ALTER TABLE whatsapp_outbox ADD COLUMN IF NOT EXISTS poll JSONB;
