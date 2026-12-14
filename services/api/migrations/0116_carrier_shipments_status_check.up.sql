-- The twelve canonical shipment statuses every company status maps to
-- (carriers/carrier.go), as the database's last word: carrier_shipments.status
-- had no CHECK, so a mapping bug could store a company's own code and the
-- open-shipments index and poller, which list the terminal values, would
-- treat it as open for ever. NOT VALID: rows already there are not scanned,
-- new and changed rows are checked at once.
ALTER TABLE carrier_shipments
    ADD CONSTRAINT carrier_shipments_status_known CHECK (status IN
        ('created', 'picked_up', 'in_transit', 'out_for_delivery', 'failed_attempt',
         'on_hold', 'delivered', 'rto', 'returned', 'cancelled', 'lost_or_damaged',
         'unknown')) NOT VALID;
