-- 0095_booking_promote_areas.sql
-- Rural or village sites often have no guards within the default notify radius.
-- Venues can add extra town/city centres (e.g. Oxford) so shout-outs also reach
-- guards who are willing to travel from those areas. Matched in notify-guards
-- as OR(site pin, any promote area), still respecting each guard's max travel.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS promote_areas JSONB NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.bookings.promote_areas IS
  'Extra areas to promote shifts to guards: [{ "label", "latitude", "longitude" }]';
