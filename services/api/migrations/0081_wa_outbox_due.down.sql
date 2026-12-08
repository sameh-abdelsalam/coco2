DROP TRIGGER IF EXISTS wa_outbox_due_on_insert ON whatsapp_outbox;
DROP FUNCTION IF EXISTS wa_outbox_mark_due();
DROP TABLE IF EXISTS wa_outbox_due;
