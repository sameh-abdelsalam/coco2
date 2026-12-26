DROP TABLE IF EXISTS chat_media_due;
ALTER TABLE messages DROP COLUMN media_key, DROP COLUMN media_type, DROP COLUMN media_source;
