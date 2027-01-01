-- CoCo Pay keeps its phones and transfers in its own database since 2027-01-01. Both tables were
-- empty on the live server and nothing reads them; dropped with the owner's yes.
DROP TABLE IF EXISTS incoming_transfers;
DROP TABLE IF EXISTS pay_devices;
