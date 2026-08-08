-- Migration 0020 created shift_posts and reviews with bare UUID columns and no
-- REFERENCES clause. Without a declared foreign key PostgREST cannot infer the
-- relationship, so every embedded read failed at runtime:
--
--   shift_posts -> venues   the marketplace and accept-shift screens
--   reviews     -> bookings the reviews screen
--
-- Each of those queries discarded the error and rendered an empty list, so the
-- screens looked merely quiet rather than broken.

-- Orphaned ids would block the constraint, and they point at rows that no
-- longer exist, so they carry no meaning worth keeping.
UPDATE public.shift_posts sp
   SET venue_id = NULL
 WHERE venue_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.venues v WHERE v.id = sp.venue_id);

UPDATE public.shift_posts sp
   SET agency_id = NULL
 WHERE agency_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.agencies a WHERE a.id = sp.agency_id);

UPDATE public.reviews r
   SET booking_id = NULL
 WHERE booking_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.id = r.booking_id);

ALTER TABLE public.shift_posts
  DROP CONSTRAINT IF EXISTS shift_posts_venue_id_fkey,
  ADD  CONSTRAINT shift_posts_venue_id_fkey
       FOREIGN KEY (venue_id) REFERENCES public.venues(id) ON DELETE SET NULL;

ALTER TABLE public.shift_posts
  DROP CONSTRAINT IF EXISTS shift_posts_agency_id_fkey,
  ADD  CONSTRAINT shift_posts_agency_id_fkey
       FOREIGN KEY (agency_id) REFERENCES public.agencies(id) ON DELETE SET NULL;

-- A review outlives the booking it came from; the rating still counts.
ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS reviews_booking_id_fkey,
  ADD  CONSTRAINT reviews_booking_id_fkey
       FOREIGN KEY (booking_id) REFERENCES public.bookings(id) ON DELETE SET NULL;

NOTIFY pgrst, 'reload schema';
