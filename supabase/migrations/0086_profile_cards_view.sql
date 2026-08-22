-- Let people see who they are working with.
--
-- Profile photos live on profiles.avatar_url, but RLS on profiles only ever lets
-- you read your own row. So a guard saw their own photo and nobody else's: every
-- staff list, picker and roster in both apps fell back to initials, with no error
-- to explain why. profiles also holds email and phone, so the table itself has to
-- stay owner-only; this view exposes just the columns needed to render a person.
--
-- The view deliberately runs as its owner (the Postgres default for views, i.e.
-- security_invoker off) so it is not re-filtered by the owner-only policy it
-- exists to sidestep. Only add columns here that every signed-in user may see.

CREATE OR REPLACE VIEW public.profile_cards AS
SELECT
  p.id,
  p.user_id,
  p.display_name,
  p.avatar_url,
  p.role
FROM public.profiles p;

COMMENT ON VIEW public.profile_cards IS
  'Shareable identity columns from profiles (name, photo, role) for rendering other people. Email and phone stay behind owner-only RLS on profiles itself.';

-- Signed-in users only: a logged-out visitor has nobody to recognise.
REVOKE ALL ON public.profile_cards FROM PUBLIC;
REVOKE ALL ON public.profile_cards FROM anon;
GRANT SELECT ON public.profile_cards TO authenticated;

NOTIFY pgrst, 'reload schema';
