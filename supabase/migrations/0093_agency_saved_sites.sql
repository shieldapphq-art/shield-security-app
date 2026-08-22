-- 0093_agency_saved_sites.sql
-- Agencies get the same reusable client-site library as venues (Saved site /
-- New place). Bookings already snapshot coords; this lets agencies pick a
-- previous client site instead of geocoding from scratch every time.

ALTER TABLE public.venue_locations
  ALTER COLUMN venue_id DROP NOT NULL;

ALTER TABLE public.venue_locations
  ADD COLUMN IF NOT EXISTS agency_id UUID REFERENCES public.agencies(id) ON DELETE CASCADE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'venue_locations_owner_present_check'
      AND conrelid = 'public.venue_locations'::regclass
  ) THEN
    ALTER TABLE public.venue_locations
      ADD CONSTRAINT venue_locations_owner_present_check
      CHECK (
        (venue_id IS NOT NULL AND agency_id IS NULL)
        OR (venue_id IS NULL AND agency_id IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_venue_locations_agency_id
  ON public.venue_locations(agency_id)
  WHERE agency_id IS NOT NULL;

COMMENT ON TABLE public.venue_locations IS
  'Reusable check-in sites. Owned by a venue (venue_id) or an agency (agency_id), never both.';
COMMENT ON COLUMN public.venue_locations.agency_id IS
  'Owning agency when this is a saved client site (mutually exclusive with venue_id).';

-- ── RLS: agencies manage their own saved sites ──────────────────────────────

DROP POLICY IF EXISTS "Agency locations select own" ON public.venue_locations;
CREATE POLICY "Agency locations select own" ON public.venue_locations FOR SELECT
  USING (agency_id IS NOT NULL AND agency_id = public.get_my_agency_id());

DROP POLICY IF EXISTS "Agency locations insert own" ON public.venue_locations;
CREATE POLICY "Agency locations insert own" ON public.venue_locations FOR INSERT
  WITH CHECK (
    agency_id IS NOT NULL
    AND venue_id IS NULL
    AND agency_id = public.get_my_agency_id()
  );

DROP POLICY IF EXISTS "Agency locations update own" ON public.venue_locations;
CREATE POLICY "Agency locations update own" ON public.venue_locations FOR UPDATE
  USING (agency_id IS NOT NULL AND agency_id = public.get_my_agency_id())
  WITH CHECK (
    agency_id IS NOT NULL
    AND venue_id IS NULL
    AND agency_id = public.get_my_agency_id()
  );

DROP POLICY IF EXISTS "Agency locations delete own" ON public.venue_locations;
CREATE POLICY "Agency locations delete own" ON public.venue_locations FOR DELETE
  USING (agency_id IS NOT NULL AND agency_id = public.get_my_agency_id());

-- Seed the library from past agency bookings that already had a named pin,
-- so existing clients show up as saved sites on first load.
INSERT INTO public.venue_locations (
  agency_id,
  label,
  address_line1,
  latitude,
  longitude
)
SELECT DISTINCT ON (b.agency_id, lower(trim(b.site_label)))
  b.agency_id,
  trim(b.site_label),
  NULLIF(trim(COALESCE(b.site_address_text, '')), ''),
  b.site_latitude,
  b.site_longitude
FROM public.bookings b
WHERE b.agency_id IS NOT NULL
  AND b.site_label IS NOT NULL
  AND length(trim(b.site_label)) > 0
  AND b.site_latitude IS NOT NULL
  AND b.site_longitude IS NOT NULL
  AND (b.site_latitude <> 0 OR b.site_longitude <> 0)
  AND NOT EXISTS (
    SELECT 1
    FROM public.venue_locations vl
    WHERE vl.agency_id = b.agency_id
      AND lower(trim(vl.label)) = lower(trim(b.site_label))
  )
ORDER BY b.agency_id, lower(trim(b.site_label)), b.created_at DESC;
