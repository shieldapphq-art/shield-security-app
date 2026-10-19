-- Mission Control restructure: per-user archive + delete (hide) on chats.
--
-- WhatsApp-style semantics, per member so one party archiving never affects
-- the others:
--   * archived_at — chat moves to the user's Archived list; reversible.
--   * hidden_at   — user "deleted" the chat; it disappears from every list.
--                   If a NEW message arrives after hidden_at the chat
--                   reappears (an active booking must never go silent).
-- No message data is ever destroyed — audit trail stays intact.

ALTER TABLE public.group_chat_members
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMPTZ;

COMMENT ON COLUMN public.group_chat_members.archived_at IS
  'User archived this chat (per-member, reversible).';
COMMENT ON COLUMN public.group_chat_members.hidden_at IS
  'User deleted this chat from their list. New messages after this timestamp un-hide it.';

-- The existing "Users can update their own membership" policy already lets a
-- member set these columns on their own row.

-- Fast lookup of a user's visible chats.
CREATE INDEX IF NOT EXISTS idx_group_chat_members_user_state
  ON public.group_chat_members(user_id, archived_at, hidden_at);
