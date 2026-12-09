-- CoCo Pay phones keep their setup and health on the server (owner, 2026-12-03: the app fully
-- tied to each store). `setup` is what the phone was set up with (wallet SIMs, SMS senders,
-- marked receipt templates), so a reinstalled or second phone starts from it; `health` is the
-- phone's last report (permissions, receipts waiting, last receipt, app version) shown on the
-- dashboard, with `health_at` its time.
ALTER TABLE pay_devices ADD COLUMN IF NOT EXISTS setup JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE pay_devices ADD COLUMN IF NOT EXISTS health JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE pay_devices ADD COLUMN IF NOT EXISTS health_at TIMESTAMPTZ;
ALTER TABLE pay_devices ADD COLUMN IF NOT EXISTS setup_at TIMESTAMPTZ;
