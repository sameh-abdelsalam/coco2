ALTER TABLE incoming_transfers DROP COLUMN IF EXISTS number;
ALTER TABLE collections DROP COLUMN IF EXISTS remittance_number;
ALTER TABLE return_cases DROP COLUMN IF EXISTS number;
DROP TABLE IF EXISTS op_counters;
