-- 0111_booking_check_in_method.sql
-- Venue chooses how guards prove they're on site for a booking:
--   geofence — GPS / drawn boundary (existing behaviour)
--   selfie   — guard sends a check-in photo; venue confirms or rejects
-- Reject reverses check-in (status back to accepted) until they try again.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS check_in_method TEXT NOT NULL DEFAULT 'geofence'
    CHECK (check_in_method IN ('geofence', 'selfie'));

COMMENT ON COLUMN public.bookings.check_in_method IS
  'How guards check in for this booking: geofence (GPS) or selfie (photo review).';

ALTER TABLE public.shifts
  ADD COLUMN IF NOT EXISTS check_in_selfie_path TEXT,
  ADD COLUMN IF NOT EXISTS check_in_selfie_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS check_in_selfie_review_status TEXT
    CHECK (
      check_in_selfie_review_status IS NULL
      OR check_in_selfie_review_status IN ('pending', 'confirmed', 'rejected')
    );

COMMENT ON COLUMN public.shifts.check_in_selfie_path IS
  'Storage path in check-in-selfies bucket for the guard check-in photo.';
COMMENT ON COLUMN public.shifts.check_in_selfie_review_status IS
  'Venue review of check-in selfie: pending | confirmed | rejected.';

-- Private bucket for check-in selfies (signed URLs / service role for venue view).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'check-in-selfies',
  'check-in-selfies',
  false,
  8388608, -- 8 MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = COALESCE(storage.buckets.file_size_limit, EXCLUDED.file_size_limit),
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "check_in_selfies_insert_own" ON storage.objects;
DROP POLICY IF EXISTS "check_in_selfies_select_own" ON storage.objects;
DROP POLICY IF EXISTS "check_in_selfies_select_venue" ON storage.objects;

-- Guards upload under "{auth.uid()}/..."
CREATE POLICY "check_in_selfies_insert_own" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'check-in-selfies'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "check_in_selfies_select_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'check-in-selfies'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- Venue owners can read selfies for shifts on their bookings (path still opaque;
-- primary access is via signed URL from the API using service role).
CREATE POLICY "check_in_selfies_select_venue" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'check-in-selfies'
    AND EXISTS (
      SELECT 1
      FROM public.shifts s
      JOIN public.bookings b ON b.id = s.booking_id
      JOIN public.venues v ON v.id = b.venue_id
      WHERE s.check_in_selfie_path = name
        AND v.user_id = auth.uid()
    )
  );
