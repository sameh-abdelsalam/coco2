-- Merchants and their team sign in by mobile (owner 2026-12-08); email is optional contact only.
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_phone_key ON users (phone);
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
