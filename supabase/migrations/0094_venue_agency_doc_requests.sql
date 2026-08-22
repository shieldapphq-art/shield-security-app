-- 0094_venue_agency_doc_requests.sql
-- Lets a venue request a quote (before a job) or an invoice (after work) from
-- an agency. The agency stays the billing party; these columns just link the
-- agency's quote/invoice back to the requesting venue (and optionally a booking)
-- so the venue can see it in their Billing area and the agency knows a request
-- is waiting for them.
--
-- Money is NOT collected by the platform for these documents — this is shared
-- paperwork + a notification, not a new payment rail.

-- --- agency_quotes: link to venue + originating booking + request metadata ---
ALTER TABLE public.agency_quotes
  ADD COLUMN IF NOT EXISTS venue_id UUID REFERENCES public.venues(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requested_by_venue BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS request_notes TEXT;

-- --- agency_invoices: booking_id already exists; add venue + request metadata ---
ALTER TABLE public.agency_invoices
  ADD COLUMN IF NOT EXISTS venue_id UUID REFERENCES public.venues(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requested_by_venue BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS request_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_agency_quotes_venue
  ON public.agency_quotes(venue_id, created_at DESC)
  WHERE venue_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_agency_invoices_venue
  ON public.agency_invoices(venue_id, issue_date DESC)
  WHERE venue_id IS NOT NULL;

-- --- Venue read access -------------------------------------------------------
-- A venue can see any quote/invoice linked to one of its venues. This covers
-- both their own pending requests (draft) and documents the agency has since
-- sent/marked paid. The agency keeps full control via its existing owner policy.

DROP POLICY IF EXISTS "Quotes readable by linked venue" ON public.agency_quotes;
CREATE POLICY "Quotes readable by linked venue" ON public.agency_quotes FOR SELECT
  TO authenticated
  USING (venue_id IN (SELECT public.get_my_venue_ids()));

DROP POLICY IF EXISTS "Invoices readable by linked venue" ON public.agency_invoices;
CREATE POLICY "Invoices readable by linked venue" ON public.agency_invoices FOR SELECT
  TO authenticated
  USING (venue_id IN (SELECT public.get_my_venue_ids()));

-- Venue-initiated request drafts. Writes go through service-role API routes in
-- practice, but this policy lets a venue create a request row for one of its own
-- venues directly if ever needed, without being able to touch other columns'
-- ownership (agency_id is still set by the caller to the target agency).

DROP POLICY IF EXISTS "Quotes requestable by venue" ON public.agency_quotes;
CREATE POLICY "Quotes requestable by venue" ON public.agency_quotes FOR INSERT
  TO authenticated
  WITH CHECK (
    requested_by_venue = TRUE
    AND venue_id IN (SELECT public.get_my_venue_ids())
  );

DROP POLICY IF EXISTS "Invoices requestable by venue" ON public.agency_invoices;
CREATE POLICY "Invoices requestable by venue" ON public.agency_invoices FOR INSERT
  TO authenticated
  WITH CHECK (
    requested_by_venue = TRUE
    AND venue_id IN (SELECT public.get_my_venue_ids())
  );

COMMENT ON COLUMN public.agency_quotes.venue_id IS 'Set when a venue requested this quote from the agency';
COMMENT ON COLUMN public.agency_quotes.requested_by_venue IS 'True when the venue initiated the quote request';
COMMENT ON COLUMN public.agency_invoices.venue_id IS 'Set when a venue requested this invoice from the agency';
COMMENT ON COLUMN public.agency_invoices.requested_by_venue IS 'True when the venue initiated the invoice request';
