-- Mission Control group calling (Clubhouse-style voice rooms).
--
-- One live voice room per Mission Control chat. The chat owner (venue or
-- agency) is the host; everyone else joins as a listener and must raise a hand
-- to be brought up to speak. Media runs on Agora; this schema is the control
-- plane that decides who is allowed to publish audio, streamed to clients over
-- the same realtime publication Mission Control chat already uses.
--
-- All state transitions go through SECURITY DEFINER RPCs so a listener can
-- never make themselves a speaker: the Agora token endpoint only mints a
-- publisher token when the participant row here says host or speaker.

-- One row per voice room. Partial unique index keeps a single live room per
-- chat while still allowing a full history of ended rooms.
CREATE TABLE IF NOT EXISTS public.group_call_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id UUID NOT NULL REFERENCES public.group_chats(id) ON DELETE CASCADE,
  started_by UUID NOT NULL REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'ended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_group_call_one_live_per_chat
  ON public.group_call_sessions (chat_id)
  WHERE status = 'live';

CREATE INDEX IF NOT EXISTS idx_group_call_sessions_chat
  ON public.group_call_sessions (chat_id, status);

-- One row per person per room. role drives the Agora publish/subscribe grant;
-- left_at NULL means currently in the room.
CREATE TABLE IF NOT EXISTS public.group_call_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.group_call_sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'listener' CHECK (role IN ('host', 'speaker', 'listener')),
  hand_raised_at TIMESTAMPTZ,
  is_muted BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ,
  UNIQUE (session_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_group_call_participants_session
  ON public.group_call_participants (session_id);
CREATE INDEX IF NOT EXISTS idx_group_call_participants_user
  ON public.group_call_participants (user_id);

ALTER TABLE public.group_call_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_call_participants ENABLE ROW LEVEL SECURITY;

-- Is the current user the owner (host) of the chat this room belongs to?
-- SECURITY DEFINER so it does not re-trigger group_chat_members RLS.
CREATE OR REPLACE FUNCTION public.is_group_chat_owner(p_chat_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.group_chat_members
    WHERE group_chat_id = p_chat_id
      AND user_id = auth.uid()
      AND role = 'owner'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION public.is_group_chat_owner(UUID) TO authenticated;

-- Which chat does a session belong to? Used by participant RLS.
CREATE OR REPLACE FUNCTION public.group_call_session_chat(p_session_id UUID)
RETURNS UUID AS $$
  SELECT chat_id FROM public.group_call_sessions WHERE id = p_session_id;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

GRANT EXECUTE ON FUNCTION public.group_call_session_chat(UUID) TO authenticated;

-- Reads: any chat member can see the room and who is in it. Writes go through
-- the RPCs below (all SECURITY DEFINER), so there are deliberately no
-- INSERT/UPDATE policies for regular clients.
DROP POLICY IF EXISTS "Members can view voice rooms" ON public.group_call_sessions;
CREATE POLICY "Members can view voice rooms"
  ON public.group_call_sessions FOR SELECT
  USING (public.is_group_chat_member(chat_id));

DROP POLICY IF EXISTS "Members can view voice room participants" ON public.group_call_participants;
CREATE POLICY "Members can view voice room participants"
  ON public.group_call_participants FOR SELECT
  USING (public.is_group_chat_member(public.group_call_session_chat(session_id)));

-- Start (or rejoin) the room for a chat. Owner only. Idempotent: returns the
-- existing live session if one is already running.
CREATE OR REPLACE FUNCTION public.start_group_call(p_chat_id UUID)
RETURNS UUID AS $$
DECLARE
  v_session_id UUID;
  v_display TEXT;
BEGIN
  IF NOT public.is_group_chat_owner(p_chat_id) THEN
    RAISE EXCEPTION 'Only the room owner can start a voice room';
  END IF;

  SELECT id INTO v_session_id
  FROM public.group_call_sessions
  WHERE chat_id = p_chat_id AND status = 'live';

  IF v_session_id IS NULL THEN
    INSERT INTO public.group_call_sessions (chat_id, started_by, status)
    VALUES (p_chat_id, auth.uid(), 'live')
    RETURNING id INTO v_session_id;

    SELECT display_name INTO v_display
    FROM public.group_chat_members
    WHERE group_chat_id = p_chat_id AND user_id = auth.uid();

    INSERT INTO public.group_chat_messages (group_chat_id, sender_id, content, message_type, metadata)
    VALUES (
      p_chat_id,
      auth.uid(),
      '🎙️ ' || COALESCE(v_display, 'The host') || ' started a voice room',
      'system',
      jsonb_build_object('type', 'group_call_started', 'session_id', v_session_id)
    );
  END IF;

  -- The starter is the host, publishing immediately.
  INSERT INTO public.group_call_participants (session_id, user_id, role, joined_at, left_at)
  VALUES (v_session_id, auth.uid(), 'host', now(), NULL)
  ON CONFLICT (session_id, user_id)
  DO UPDATE SET role = 'host', left_at = NULL, joined_at = now();

  RETURN v_session_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.start_group_call(UUID) TO authenticated;

-- Join a live room. The owner joins as host; everyone else as a listener.
CREATE OR REPLACE FUNCTION public.join_group_call(p_session_id UUID)
RETURNS TEXT AS $$
DECLARE
  v_chat_id UUID;
  v_status TEXT;
  v_role TEXT;
BEGIN
  SELECT chat_id, status INTO v_chat_id, v_status
  FROM public.group_call_sessions WHERE id = p_session_id;

  IF v_chat_id IS NULL THEN
    RAISE EXCEPTION 'Voice room not found';
  END IF;
  IF NOT public.is_group_chat_member(v_chat_id) THEN
    RAISE EXCEPTION 'Not a member of this chat';
  END IF;
  IF v_status <> 'live' THEN
    RAISE EXCEPTION 'Voice room has ended';
  END IF;

  v_role := CASE WHEN public.is_group_chat_owner(v_chat_id) THEN 'host' ELSE 'listener' END;

  INSERT INTO public.group_call_participants (session_id, user_id, role, joined_at, left_at)
  VALUES (p_session_id, auth.uid(), v_role, now(), NULL)
  ON CONFLICT (session_id, user_id)
  DO UPDATE SET left_at = NULL, joined_at = now(),
    -- Keep an existing speaker/host role across a reconnect; only ever
    -- (re)set a returning non-owner down to listener when they had left.
    role = CASE
      WHEN public.group_call_participants.role IN ('host', 'speaker') THEN public.group_call_participants.role
      ELSE v_role
    END
  RETURNING role INTO v_role;

  RETURN v_role;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.join_group_call(UUID) TO authenticated;

-- Listener asks to speak / withdraws the request.
CREATE OR REPLACE FUNCTION public.raise_hand(p_session_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE public.group_call_participants
  SET hand_raised_at = now()
  WHERE session_id = p_session_id AND user_id = auth.uid() AND role = 'listener';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.raise_hand(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.lower_hand(p_session_id UUID)
RETURNS VOID AS $$
BEGIN
  UPDATE public.group_call_participants
  SET hand_raised_at = NULL
  WHERE session_id = p_session_id AND user_id = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.lower_hand(UUID) TO authenticated;

-- Host brings someone up to speak.
CREATE OR REPLACE FUNCTION public.promote_to_speaker(p_session_id UUID, p_user_id UUID)
RETURNS VOID AS $$
DECLARE
  v_chat_id UUID;
BEGIN
  SELECT chat_id INTO v_chat_id FROM public.group_call_sessions WHERE id = p_session_id;
  IF NOT public.is_group_chat_owner(v_chat_id) THEN
    RAISE EXCEPTION 'Only the host can promote speakers';
  END IF;

  UPDATE public.group_call_participants
  SET role = 'speaker', hand_raised_at = NULL, is_muted = false
  WHERE session_id = p_session_id AND user_id = p_user_id AND role = 'listener';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.promote_to_speaker(UUID, UUID) TO authenticated;

-- Host sends a speaker back to the audience, or a speaker steps down themselves.
CREATE OR REPLACE FUNCTION public.demote_to_listener(p_session_id UUID, p_user_id UUID)
RETURNS VOID AS $$
DECLARE
  v_chat_id UUID;
BEGIN
  SELECT chat_id INTO v_chat_id FROM public.group_call_sessions WHERE id = p_session_id;
  IF NOT public.is_group_chat_owner(v_chat_id) AND p_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the host can move other speakers down';
  END IF;

  -- Never demote the host.
  UPDATE public.group_call_participants
  SET role = 'listener', hand_raised_at = NULL
  WHERE session_id = p_session_id AND user_id = p_user_id AND role = 'speaker';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.demote_to_listener(UUID, UUID) TO authenticated;

-- Host can mute anyone; anyone can mute themselves.
CREATE OR REPLACE FUNCTION public.set_participant_muted(p_session_id UUID, p_user_id UUID, p_muted BOOLEAN)
RETURNS VOID AS $$
DECLARE
  v_chat_id UUID;
BEGIN
  SELECT chat_id INTO v_chat_id FROM public.group_call_sessions WHERE id = p_session_id;
  IF NOT public.is_group_chat_owner(v_chat_id) AND p_user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the host can mute other participants';
  END IF;

  UPDATE public.group_call_participants
  SET is_muted = p_muted
  WHERE session_id = p_session_id AND user_id = p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.set_participant_muted(UUID, UUID, BOOLEAN) TO authenticated;

-- Leave the room. When the last person leaves, the room ends itself so a stale
-- "live" session never blocks a fresh start.
CREATE OR REPLACE FUNCTION public.leave_group_call(p_session_id UUID)
RETURNS VOID AS $$
DECLARE
  v_remaining INT;
BEGIN
  UPDATE public.group_call_participants
  SET left_at = now(), hand_raised_at = NULL
  WHERE session_id = p_session_id AND user_id = auth.uid();

  SELECT count(*) INTO v_remaining
  FROM public.group_call_participants
  WHERE session_id = p_session_id AND left_at IS NULL;

  IF v_remaining = 0 THEN
    UPDATE public.group_call_sessions
    SET status = 'ended', ended_at = now()
    WHERE id = p_session_id AND status = 'live';
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.leave_group_call(UUID) TO authenticated;

-- Host ends the room for everyone and posts a summary to the chat.
CREATE OR REPLACE FUNCTION public.end_group_call(p_session_id UUID)
RETURNS VOID AS $$
DECLARE
  v_chat_id UUID;
  v_started_at TIMESTAMPTZ;
  v_seconds INT;
  v_label TEXT;
BEGIN
  SELECT chat_id, started_at INTO v_chat_id, v_started_at
  FROM public.group_call_sessions WHERE id = p_session_id;

  IF NOT public.is_group_chat_owner(v_chat_id) THEN
    RAISE EXCEPTION 'Only the host can end the voice room';
  END IF;

  UPDATE public.group_call_sessions
  SET status = 'ended', ended_at = now()
  WHERE id = p_session_id AND status = 'live';

  UPDATE public.group_call_participants
  SET left_at = now()
  WHERE session_id = p_session_id AND left_at IS NULL;

  v_seconds := GREATEST(0, EXTRACT(EPOCH FROM (now() - v_started_at))::INT);
  v_label := CASE
    WHEN v_seconds >= 60 THEN (v_seconds / 60) || 'm ' || (v_seconds % 60) || 's'
    ELSE v_seconds || 's'
  END;

  INSERT INTO public.group_chat_messages (group_chat_id, sender_id, content, message_type, metadata)
  VALUES (
    v_chat_id,
    auth.uid(),
    '🎙️ Voice room ended · ' || v_label,
    'system',
    jsonb_build_object('type', 'group_call_ended', 'session_id', p_session_id, 'duration_seconds', v_seconds)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.end_group_call(UUID) TO authenticated;

-- Stream room + participant changes to clients, like group_chat_messages.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'group_call_sessions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.group_call_sessions;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'group_call_participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.group_call_participants;
  END IF;
END $$;

COMMENT ON TABLE public.group_call_sessions IS 'Live/ended Clubhouse-style voice rooms, one live room per Mission Control chat';
COMMENT ON TABLE public.group_call_participants IS 'Who is in a voice room and whether they may publish audio (host/speaker) or only listen';
