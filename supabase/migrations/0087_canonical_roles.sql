-- One spelling per role.
--
-- Roles reached the database from several places: the booking flows wrote the
-- canonical `door_supervisor`, the agency scheduler and job composer had a
-- free-text box (default "Security Officer"), and web signup mapped the SIA
-- door licence to the string "Door Security". The result was 258 shifts
-- describing the same job three different ways, and guard skills that never
-- matched the roles those jobs were posted under.
--
-- The apps now only ever write the ids below, so this is a one-off fold of what
-- is already stored. Anything unrecognised is left exactly as it is: a role an
-- agency genuinely typed is real data, not a typo to be guessed at.

CREATE OR REPLACE FUNCTION pg_temp.canonical_role(value TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(replace(trim(value), '_', ' '))
    WHEN 'door supervisor'    THEN 'door_supervisor'
    WHEN 'door supervision'   THEN 'door_supervisor'
    WHEN 'door security'      THEN 'door_supervisor'
    WHEN 'door staff'         THEN 'door_supervisor'
    WHEN 'door team'          THEN 'door_supervisor'
    WHEN 'doorman'            THEN 'door_supervisor'
    WHEN 'bouncer'            THEN 'door_supervisor'

    WHEN 'security guard'     THEN 'security_guard'
    WHEN 'security officer'   THEN 'security_guard'
    WHEN 'floor security'     THEN 'security_guard'
    WHEN 'static guard'       THEN 'security_guard'
    WHEN 'event security'     THEN 'security_guard'
    WHEN 'retail security'    THEN 'security_guard'
    WHEN 'corporate security' THEN 'security_guard'
    WHEN 'vip security'       THEN 'security_guard'
    WHEN 'guard'              THEN 'security_guard'

    WHEN 'cctv'               THEN 'cctv_operator'
    WHEN 'cctv operator'      THEN 'cctv_operator'
    WHEN 'cctv operation'     THEN 'cctv_operator'
    WHEN 'cctv monitoring'    THEN 'cctv_operator'

    ELSE value
  END;
$$;

UPDATE public.shifts
SET role = pg_temp.canonical_role(role)
WHERE role IS NOT NULL
  AND role IS DISTINCT FROM pg_temp.canonical_role(role);

-- Skills also collected certificates (First Aid, Fire Safety, Conflict
-- Management) because signup filed licences and certificates in the same list.
-- Certificates are evidenced by an upload under Documents, so they are dropped
-- here rather than left as unverifiable self-declared tags. Guards keep the
-- uploads themselves; only the tag on the profile goes.
UPDATE public.personnel
SET skills = COALESCE(canonical.skills, '{}')
FROM (
  SELECT
    p.id,
    ARRAY(
      SELECT DISTINCT pg_temp.canonical_role(skill)
      FROM unnest(p.skills) AS skill
      WHERE pg_temp.canonical_role(skill) IN
        ('door_supervisor', 'security_guard', 'cctv_operator')
    ) AS skills
  FROM public.personnel p
  WHERE p.skills IS NOT NULL
) AS canonical
WHERE public.personnel.id = canonical.id
  AND public.personnel.skills IS DISTINCT FROM COALESCE(canonical.skills, '{}');
