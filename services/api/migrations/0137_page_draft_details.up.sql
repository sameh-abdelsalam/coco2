-- What a save changes on a live page besides its template (address, title, description, product) waits in
-- the draft until it is published, and the replaced values come back with a rollback.
ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS draft_details JSONB;
ALTER TABLE store_pages ADD COLUMN IF NOT EXISTS prev_details JSONB;
