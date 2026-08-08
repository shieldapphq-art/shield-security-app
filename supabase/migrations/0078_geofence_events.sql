-- Geofence enter/exit audit trail.
-- The mobile app has been inserting into this table on every geofence
-- transition, but it never existed in the current schema (the old 0011
-- migration targeted a retired booking_assignments model and was never
-- applied). Shape matches mobile/services/location.ts exactly.

CREATE TABLE IF NOT EXISTS public.geofence_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  personnel_id uuid NOT NULL REFERENCES public.personnel(id) ON DELETE CASCADE,
  shift_id uuid NOT NULL REFERENCES public.shifts(id) ON DELETE CASCADE,
  -- Synthetic client-side fence id (e.g. "booking-<uuid>"), not a FK.
  geofence_id text,
  event_type text NOT NULL CHECK (event_type IN ('enter', 'exit')),
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  auto_action_taken text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_geofence_events_shift_time
  ON public.geofence_events (shift_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_geofence_events_personnel
  ON public.geofence_events (personnel_id);

ALTER TABLE public.geofence_events ENABLE ROW LEVEL SECURITY;

-- Guards write and read their own events.
DROP POLICY IF EXISTS "Guards insert their own geofence events" ON public.geofence_events;
CREATE POLICY "Guards insert their own geofence events"
  ON public.geofence_events
  FOR INSERT
  TO authenticated
  WITH CHECK (
    personnel_id IN (
      SELECT p.id FROM public.personnel p WHERE p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Guards read their own geofence events" ON public.geofence_events;
CREATE POLICY "Guards read their own geofence events"
  ON public.geofence_events
  FOR SELECT
  TO authenticated
  USING (
    personnel_id IN (
      SELECT p.id FROM public.personnel p WHERE p.user_id = auth.uid()
    )
  );

-- Venues read events for shifts on their bookings.
DROP POLICY IF EXISTS "Venues read geofence events for their shifts" ON public.geofence_events;
CREATE POLICY "Venues read geofence events for their shifts"
  ON public.geofence_events
  FOR SELECT
  TO authenticated
  USING (
    shift_id IN (
      SELECT s.id
      FROM public.shifts s
      JOIN public.bookings b ON b.id = s.booking_id
      JOIN public.venues v ON v.id = b.venue_id
      WHERE v.user_id = auth.uid()
    )
  );

-- Agencies read events for their shifts (shift-level or booking-level ownership).
DROP POLICY IF EXISTS "Agencies read geofence events for their shifts" ON public.geofence_events;
CREATE POLICY "Agencies read geofence events for their shifts"
  ON public.geofence_events
  FOR SELECT
  TO authenticated
  USING (
    shift_id IN (
      SELECT s.id
      FROM public.shifts s
      JOIN public.agencies a ON a.id = s.agency_id
      WHERE a.user_id = auth.uid()
    )
    OR shift_id IN (
      SELECT s.id
      FROM public.shifts s
      JOIN public.bookings b ON b.id = s.booking_id
      JOIN public.agencies a ON a.id = b.agency_id
      WHERE a.user_id = auth.uid()
    )
  );
