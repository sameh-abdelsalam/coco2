-- A code approves one kind of action for one employee while it is valid (a batch of deletes
-- needs one code, not one per record); another employee or action needs the next code.
ALTER TABLE manager_totp ADD COLUMN IF NOT EXISTS last_actor_id UUID;
ALTER TABLE manager_totp ADD COLUMN IF NOT EXISTS last_action TEXT NOT NULL DEFAULT '';
