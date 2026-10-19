-- Venue launch billing: Direct Debit / weekly invoice is the default rail.
-- Venues post jobs instantly (payment_status unpaid); money is reconciled later
-- via weekly platform invoices + Bacs collection — never card-at-booking.

ALTER TABLE venues
  ALTER COLUMN billing_method SET DEFAULT 'invoice_dd';

UPDATE venues
SET billing_method = 'invoice_dd'
WHERE billing_method IS DISTINCT FROM 'invoice_dd';
