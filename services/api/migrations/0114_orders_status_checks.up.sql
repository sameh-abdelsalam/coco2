-- The order statuses the engine writes (orders/status.go, orders/ledger.go),
-- as the database's last word. delivery_status, status_view and
-- payment_status had no CHECK, so any other string could be stored and would
-- fall out of every tab, counter and rating that lists the known values.
-- NOT VALID: rows already there are not scanned, new and changed rows are
-- checked at once.
ALTER TABLE orders
    ADD CONSTRAINT orders_delivery_status_known CHECK (delivery_status IN
        ('new', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled_before_ship',
         'delivery_refused', 'partial_return', 'full_return', 'exchanged', 'lost')) NOT VALID,
    ADD CONSTRAINT orders_status_view_known CHECK (status_view IN
        ('new', 'awaiting_confirmation', 'confirmation_failed', 'payment_failed',
         'confirmed_manual', 'confirmed_auto', 'cancelled_manual', 'cancelled_auto',
         'processing', 'shipped', 'delivered', 'delivery_refused',
         'full_return', 'partial_return', 'exchanged', 'lost')) NOT VALID,
    ADD CONSTRAINT orders_payment_status_known CHECK (payment_status IN
        ('unpaid', 'awaiting_transfer', 'awaiting_confirmation', 'partially_paid',
         'paid', 'collected_by_courier', 'payment_issue', 'refunded')) NOT VALID;
