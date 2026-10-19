-- 0106_booking_esign.sql
-- Booking paperwork + e-signature requests (DocuSign / Dropbox Sign).
-- Attach premade PDFs to a booking; send to placed guards for signature.
-- Does NOT gate check-in — status tracking only.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'booking-paperwork',
  'booking-paperwork',
  false,
  20971520,
  ARRAY['application/pdf', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = COALESCE(storage.buckets.file_size_limit, EXCLUDED.file_size_limit);

DROP POLICY IF EXISTS "booking_paperwork_insert_own" ON storage.objects;
DROP POLICY IF EXISTS "booking_paperwork_select_own" ON storage.objects;
DROP POLICY IF EXISTS "booking_paperwork_delete_own" ON storage.objects;

CREATE POLICY "booking_paperwork_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'booking-paperwork'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "booking_paperwork_select_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'booking-paperwork'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "booking_paperwork_delete_own" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'booking-paperwork'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE TABLE IF NOT EXISTS public.booking_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL,
  agency_id uuid NULL REFERENCES public.agencies(id) ON DELETE SET NULL,
  venue_id uuid NULL REFERENCES public.venues(id) ON DELETE SET NULL,
  title text NOT NULL,
  file_name text NOT NULL,
  file_path text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/pdf',
  file_size integer NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_documents_booking
  ON public.booking_documents (booking_id);

CREATE TABLE IF NOT EXISTS public.booking_signature_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  booking_document_id uuid NOT NULL REFERENCES public.booking_documents(id) ON DELETE CASCADE,
  personnel_id uuid NULL REFERENCES public.personnel(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('dropbox_sign', 'docusign')),
  provider_request_id text NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'viewed', 'signed', 'declined', 'voided', 'error')),
  signer_email text NOT NULL,
  signer_name text NOT NULL,
  signed_file_url text NULL,
  sent_at timestamptz NULL,
  completed_at timestamptz NULL,
  last_error text NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_booking_sig_booking
  ON public.booking_signature_requests (booking_id);
CREATE INDEX IF NOT EXISTS idx_booking_sig_provider_req
  ON public.booking_signature_requests (provider, provider_request_id);
CREATE INDEX IF NOT EXISTS idx_booking_sig_personnel
  ON public.booking_signature_requests (personnel_id);

ALTER TABLE public.booking_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_signature_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "booking_documents_select" ON public.booking_documents;
DROP POLICY IF EXISTS "booking_documents_insert" ON public.booking_documents;
DROP POLICY IF EXISTS "booking_documents_delete" ON public.booking_documents;
DROP POLICY IF EXISTS "booking_sig_select" ON public.booking_signature_requests;
DROP POLICY IF EXISTS "booking_sig_insert" ON public.booking_signature_requests;
DROP POLICY IF EXISTS "booking_sig_update" ON public.booking_signature_requests;

-- Agency or venue that owns the booking (user_id may be auth uid or profiles.id).
CREATE POLICY "booking_documents_select" ON public.booking_documents
  FOR SELECT TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR booking_id IN (
      SELECT b.id FROM public.bookings b
      WHERE b.agency_id IN (
          SELECT a.id FROM public.agencies a
          WHERE a.user_id = auth.uid()
             OR a.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
         OR b.venue_id IN (
          SELECT v.id FROM public.venues v
          WHERE v.user_id = auth.uid()
             OR v.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
    )
  );

CREATE POLICY "booking_documents_insert" ON public.booking_documents
  FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid());

CREATE POLICY "booking_documents_delete" ON public.booking_documents
  FOR DELETE TO authenticated
  USING (
    uploaded_by = auth.uid()
    OR booking_id IN (
      SELECT b.id FROM public.bookings b
      WHERE b.agency_id IN (
          SELECT a.id FROM public.agencies a
          WHERE a.user_id = auth.uid()
             OR a.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
         OR b.venue_id IN (
          SELECT v.id FROM public.venues v
          WHERE v.user_id = auth.uid()
             OR v.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
    )
  );

CREATE POLICY "booking_sig_select" ON public.booking_signature_requests
  FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR booking_id IN (
      SELECT b.id FROM public.bookings b
      WHERE b.agency_id IN (
          SELECT a.id FROM public.agencies a
          WHERE a.user_id = auth.uid()
             OR a.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
         OR b.venue_id IN (
          SELECT v.id FROM public.venues v
          WHERE v.user_id = auth.uid()
             OR v.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
    )
    OR personnel_id IN (
      SELECT pe.id FROM public.personnel pe
      WHERE pe.user_id = auth.uid()
         OR pe.user_id IN (SELECT pr.id FROM public.profiles pr WHERE pr.user_id = auth.uid())
    )
  );

CREATE POLICY "booking_sig_insert" ON public.booking_signature_requests
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "booking_sig_update" ON public.booking_signature_requests
  FOR UPDATE TO authenticated
  USING (
    created_by = auth.uid()
    OR booking_id IN (
      SELECT b.id FROM public.bookings b
      WHERE b.agency_id IN (
          SELECT a.id FROM public.agencies a
          WHERE a.user_id = auth.uid()
             OR a.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
         OR b.venue_id IN (
          SELECT v.id FROM public.venues v
          WHERE v.user_id = auth.uid()
             OR v.user_id IN (SELECT p.id FROM public.profiles p WHERE p.user_id = auth.uid())
        )
    )
  );

COMMENT ON TABLE public.booking_documents IS
  'Premade compliance PDFs attached to a booking for e-signature.';
COMMENT ON TABLE public.booking_signature_requests IS
  'DocuSign / Dropbox Sign envelope status per guard + document. Does not gate check-in.';
