-- Take a guard out of Mission Control when they come off the job.
--
-- `trigger_add_to_mission_control` (0043) puts a guard in the booking's chat
-- the moment they are assigned, but nothing ever took them out. A guard who
-- cancelled, declined, was unassigned, no-showed or was replaced kept their
-- `group_chat_members` row, and because RLS grants read/post purely on that row
-- they carried on seeing and posting in a job they are no longer part of.
--
-- Membership is removed in the database rather than in each API route: a guard
-- comes off a shift through roughly a dozen different paths (guard withdrawal,
-- venue release, agency unassign, agency/booking cancel, roster decline,
-- no-show cron, dispatcher replacement), and several of them only change
-- `status` while others only clear `personnel_id`. A trigger on `shifts` covers
-- all of them, including any added later.

-- Shared definition of "still part of this job". `checked_out` counts: the
-- guard worked it, so they stay in the chat for the post-shift wrap-up.
-- `cancelled`, `declined` and `no_show` do not.
CREATE OR REPLACE FUNCTION public.is_personnel_on_booking(
  p_booking_id UUID,
  p_personnel_id UUID
) RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shifts s
    WHERE s.booking_id = p_booking_id
      AND s.personnel_id = p_personnel_id
      AND s.status IN ('pending', 'accepted', 'checked_in', 'checked_out')
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

CREATE OR REPLACE FUNCTION public.remove_from_mission_control_on_shift_release()
RETURNS TRIGGER AS $$
DECLARE
  v_booking_id UUID;
  v_departing_id UUID;
  v_chat_id UUID;
  v_user_id UUID;
  v_display_name TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_booking_id := OLD.booking_id;
    v_departing_id := OLD.personnel_id;
  ELSE
    v_booking_id := NEW.booking_id;

    IF OLD.personnel_id IS NOT NULL
       AND NEW.personnel_id IS DISTINCT FROM OLD.personnel_id THEN
      -- Slot released, or handed to a replacement.
      v_departing_id := OLD.personnel_id;
    ELSIF NEW.personnel_id IS NOT NULL
          AND NEW.status IN ('cancelled', 'declined', 'no_show')
          AND OLD.status IS DISTINCT FROM NEW.status THEN
      -- Still named on the row, but no longer working it.
      v_departing_id := NEW.personnel_id;
    END IF;
  END IF;

  IF v_departing_id IS NOT NULL AND v_booking_id IS NOT NULL THEN
    -- A guard covering two slots on the same booking keeps their seat until
    -- they are off both.
    IF NOT public.is_personnel_on_booking(v_booking_id, v_departing_id) THEN
      SELECT id INTO v_chat_id
      FROM public.group_chats
      WHERE booking_id = v_booking_id AND chat_type = 'mission_control';

      SELECT p.user_id, p.display_name
      INTO v_user_id, v_display_name
      FROM public.personnel p
      WHERE p.id = v_departing_id;

      IF v_chat_id IS NOT NULL AND v_user_id IS NOT NULL THEN
        -- Never evict the venue or agency running the job, on the off chance
        -- their account also holds a personnel record.
        DELETE FROM public.group_chat_members
        WHERE group_chat_id = v_chat_id
          AND user_id = v_user_id
          AND role <> 'owner';

        IF FOUND THEN
          INSERT INTO public.group_chat_messages (
            group_chat_id, sender_id, content, message_type
          ) VALUES (
            v_chat_id,
            v_user_id,
            COALESCE(v_display_name, 'A team member') || ' is no longer on this shift',
            'system'
          );
        END IF;
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trigger_remove_from_mission_control ON public.shifts;
CREATE TRIGGER trigger_remove_from_mission_control
  AFTER UPDATE OR DELETE ON public.shifts
  FOR EACH ROW
  EXECUTE FUNCTION public.remove_from_mission_control_on_shift_release();

-- Seeding a new chat pulled in every guard the booking had ever named, so a
-- chat created after someone dropped out started with them already in it.
-- Same membership rule as the trigger.
CREATE OR REPLACE FUNCTION public.create_mission_control_chat(
  p_booking_id UUID
) RETURNS UUID AS $$
DECLARE
  v_chat_id UUID;
  v_booking RECORD;
  v_owner_user_id UUID;
  v_owner_name TEXT;
  v_owner_venue_id UUID;
  v_shift RECORD;
  v_personnel RECORD;
BEGIN
  -- Load booking with optional venue + agency owner details. LEFT JOINs ensure
  -- agency bookings (venue_id IS NULL) are still found.
  SELECT
    b.*,
    v.name    AS venue_name,
    v.id      AS v_id,
    v.user_id AS venue_owner_id,
    a.name    AS agency_name,
    a.user_id AS agency_owner_id
  INTO v_booking
  FROM public.bookings b
  LEFT JOIN public.venues v   ON b.venue_id  = v.id
  LEFT JOIN public.agencies a ON b.agency_id = a.id
  WHERE b.id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found';
  END IF;

  -- Resolve the owning party: venue if present, otherwise the agency.
  IF v_booking.venue_owner_id IS NOT NULL THEN
    v_owner_user_id  := v_booking.venue_owner_id;
    v_owner_name     := COALESCE(v_booking.venue_name, 'Venue');
    v_owner_venue_id := v_booking.v_id;
  ELSE
    v_owner_user_id  := v_booking.agency_owner_id;
    v_owner_name     := COALESCE(v_booking.agency_name, 'Agency');
    v_owner_venue_id := NULL;
  END IF;

  -- Return existing chat if one already exists for this booking.
  SELECT id INTO v_chat_id
  FROM public.group_chats
  WHERE booking_id = p_booking_id AND chat_type = 'mission_control';

  IF v_chat_id IS NOT NULL THEN
    RETURN v_chat_id;
  END IF;

  -- Create the group chat.
  INSERT INTO public.group_chats (
    name,
    booking_id,
    venue_id,
    chat_type,
    created_by,
    event_date,
    metadata
  ) VALUES (
    v_booking.event_name || ' - Security Team',
    p_booking_id,
    v_owner_venue_id,
    'mission_control',
    v_owner_user_id,
    v_booking.event_date::date,
    jsonb_build_object(
      'event_name', v_booking.event_name,
      'venue_name', v_owner_name,
      'start_time', v_booking.start_time,
      'end_time', v_booking.end_time
    )
  ) RETURNING id INTO v_chat_id;

  -- Add the owner (venue or agency) as chat owner, when we have a user id.
  IF v_owner_user_id IS NOT NULL THEN
    INSERT INTO public.group_chat_members (group_chat_id, user_id, role, display_name)
    VALUES (v_chat_id, v_owner_user_id, 'owner', v_owner_name)
    ON CONFLICT (group_chat_id, user_id) DO NOTHING;
  END IF;

  -- Add the personnel actually on the job.
  FOR v_shift IN
    SELECT DISTINCT s.personnel_id
    FROM public.shifts s
    WHERE s.booking_id = p_booking_id
      AND s.personnel_id IS NOT NULL
      AND s.status IN ('pending', 'accepted', 'checked_in', 'checked_out')
  LOOP
    SELECT p.user_id, p.display_name
    INTO v_personnel
    FROM public.personnel p
    WHERE p.id = v_shift.personnel_id;

    IF v_personnel.user_id IS NOT NULL THEN
      INSERT INTO public.group_chat_members (group_chat_id, user_id, role, display_name)
      VALUES (v_chat_id, v_personnel.user_id, 'member', v_personnel.display_name)
      ON CONFLICT (group_chat_id, user_id) DO NOTHING;
    END IF;
  END LOOP;

  -- Welcome system message (only if we have a sender user id).
  IF v_owner_user_id IS NOT NULL THEN
    INSERT INTO public.group_chat_messages (group_chat_id, sender_id, content, message_type)
    VALUES (
      v_chat_id,
      v_owner_user_id,
      '🛡️ Mission Control activated for ' || v_booking.event_name || '. All team members are connected. Share updates, locations, and coordinate here.',
      'system'
    );
  END IF;

  RETURN v_chat_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.create_mission_control_chat(UUID) TO authenticated;

-- Evict guards who are already sitting in chats for jobs they came off before
-- the trigger existed. The first EXISTS keeps this to people the booking
-- actually named at some point, so anyone added to the chat for another reason
-- is left alone. `original_personnel_id` catches guards swapped out by the
-- dispatcher, whose slot now carries their replacement.
DELETE FROM public.group_chat_members m
USING public.group_chats c, public.personnel p
WHERE m.group_chat_id = c.id
  AND p.user_id = m.user_id
  AND c.chat_type = 'mission_control'
  AND c.booking_id IS NOT NULL
  AND m.role <> 'owner'
  AND EXISTS (
    SELECT 1
    FROM public.shifts s
    WHERE s.booking_id = c.booking_id
      AND (s.personnel_id = p.id OR s.original_personnel_id = p.id)
  )
  AND NOT public.is_personnel_on_booking(c.booking_id, p.id);
