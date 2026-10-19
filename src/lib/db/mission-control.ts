import { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../database.types';
import { avatarUrlsByOwnerId } from './avatarUrls';

type TypedSupabaseClient = SupabaseClient<any>;

export interface GroupChat {
  id: string;
  name: string;
  booking_id: string | null;
  venue_id: string | null;
  chat_type: string;
  created_by: string;
  is_active: boolean;
  event_date: string | null;
  metadata: Record<string, any>;
  created_at: string;
  updated_at: string;
}

export interface GroupChatMember {
  id: string;
  group_chat_id: string;
  user_id: string;
  role: 'owner' | 'manager' | 'member';
  display_name: string | null;
  avatar_url: string | null;
  joined_at: string;
  last_read_at: string | null;
  is_muted: boolean;
}

export interface GroupChatMessage {
  id: string;
  group_chat_id: string;
  sender_id: string;
  content: string;
  message_type: 'text' | 'location' | 'image' | 'system' | 'checkin';
  metadata: Record<string, any>;
  is_pinned: boolean;
  created_at: string;
  delivered_at?: string;
  read_by?: string[];
  sender?: {
    display_name: string;
    role: string;
  };
}

/**
 * Create Mission Control chat for a booking
 * This creates a group chat with the venue owner and all assigned personnel
 */
export async function createMissionControlChat(
  supabase: TypedSupabaseClient,
  bookingId: string
): Promise<{ chatId: string | null; error: string | null }> {
  try {
    const { data, error } = await supabase.rpc('create_mission_control_chat', {
      p_booking_id: bookingId
    });

    if (error) {
      console.error('Error creating Mission Control chat:', error);
      return { chatId: null, error: error.message };
    }

    return { chatId: data, error: null };
  } catch (e) {
    console.error('Exception creating Mission Control chat:', e);
    return { chatId: null, error: 'Failed to create chat' };
  }
}

/**
 * Get all group chats for the current user
 */
export async function getUserGroupChats(
  supabase: TypedSupabaseClient
): Promise<GroupChat[]> {
  try {
    // First check if the user is authenticated
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.log('No user authenticated for group chats');
      return [];
    }

    // Simple query - just get chats (RLS will filter to user's chats)
    const { data, error } = await supabase
      .from('group_chats')
      .select('*')
      .eq('is_active', true)
      .order('updated_at', { ascending: false });

    if (error) {
      // Check if table doesn't exist
      if (error.code === '42P01' || error.message?.includes('does not exist')) {
        console.log('Group chats table not yet created. Run the mission_control_chat migration.');
        return [];
      }
      console.error('Error fetching group chats:', error.message || error.code || JSON.stringify(error));
      return [];
    }

    return data || [];
  } catch (e: any) {
    console.error('Exception fetching group chats:', e.message || e);
    return [];
  }
}

/**
 * Per-user state attached to each Mission Control chat row.
 * archived: user filed it under Archived. hidden: user deleted it from
 * their lists (it comes back only if a newer message arrives).
 */
export interface MissionChatWithState extends GroupChat {
  archived_at: string | null;
  hidden_at: string | null;
  unread_count: number;
  last_message: string | null;
  last_message_at: string | null;
}

/**
 * Mission Control chats for the current user (includes inactive / "Passed"
 * rooms). RLS still limits rows to memberships. Each row carries the user's
 * own archive/hide state plus unread count and last-message preview so list
 * UIs don't need N follow-up queries.
 */
export async function getMissionControlChats(
  supabase: TypedSupabaseClient
): Promise<MissionChatWithState[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return [];
    }

    const [chatsResult, membershipResult] = await Promise.all([
      supabase
        .from('group_chats')
        .select('*')
        .eq('chat_type', 'mission_control')
        .order('updated_at', { ascending: false }),
      supabase
        .from('group_chat_members')
        .select('group_chat_id, last_read_at, archived_at, hidden_at')
        .eq('user_id', user.id),
    ]);

    if (chatsResult.error) {
      if (
        chatsResult.error.code === '42P01' ||
        chatsResult.error.message?.includes('does not exist')
      ) {
        return [];
      }
      console.error(
        'Error fetching mission control chats:',
        chatsResult.error.message || chatsResult.error.code
      );
      return [];
    }

    const membershipByChat = new Map<
      string,
      { last_read_at: string | null; archived_at: string | null; hidden_at: string | null }
    >(
      (membershipResult.data || []).map((m: any) => [
        m.group_chat_id,
        {
          last_read_at: m.last_read_at ?? null,
          archived_at: m.archived_at ?? null,
          hidden_at: m.hidden_at ?? null,
        },
      ])
    );

    const chats = (chatsResult.data || []) as GroupChat[];

    // Latest message + unread count per chat in two batched queries.
    const chatIds = chats.map((c) => c.id);
    const lastByChat = new Map<string, { content: string; created_at: string }>();
    const unreadByChat = new Map<string, number>();

    if (chatIds.length > 0) {
      const { data: recentMessages } = await supabase
        .from('group_chat_messages')
        .select('group_chat_id, content, created_at, sender_id')
        .in('group_chat_id', chatIds)
        .order('created_at', { ascending: false })
        .limit(400);

      for (const msg of recentMessages || []) {
        if (!lastByChat.has(msg.group_chat_id)) {
          lastByChat.set(msg.group_chat_id, {
            content: msg.content,
            created_at: msg.created_at,
          });
        }
        const membership = membershipByChat.get(msg.group_chat_id);
        const lastRead = membership?.last_read_at ?? '1970-01-01';
        if (msg.sender_id !== user.id && msg.created_at > lastRead) {
          unreadByChat.set(
            msg.group_chat_id,
            (unreadByChat.get(msg.group_chat_id) || 0) + 1
          );
        }
      }
    }

    return chats.map((chat) => {
      const membership = membershipByChat.get(chat.id);
      const last = lastByChat.get(chat.id);
      return {
        ...chat,
        archived_at: membership?.archived_at ?? null,
        hidden_at: membership?.hidden_at ?? null,
        unread_count: unreadByChat.get(chat.id) || 0,
        last_message: last?.content ?? null,
        last_message_at: last?.created_at ?? null,
      };
    });
  } catch (e: any) {
    console.error('Exception fetching mission control chats:', e.message || e);
    return [];
  }
}

/**
 * A hidden ("deleted") chat stays hidden unless a message newer than
 * hidden_at exists — an active booking must never go silent for a member.
 */
export function isChatVisible(chat: MissionChatWithState): boolean {
  if (!chat.hidden_at) return true;
  if (!chat.last_message_at) return false;
  return chat.last_message_at > chat.hidden_at;
}

/** Archive or unarchive a chat for the current user only. */
export async function setChatArchived(
  supabase: TypedSupabaseClient,
  chatId: string,
  archived: boolean
): Promise<{ success: boolean; error: string | null }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const { error } = await supabase
    .from('group_chat_members')
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq('group_chat_id', chatId)
    .eq('user_id', user.id);

  if (error) {
    console.error('Error archiving chat:', error);
    return { success: false, error: error.message };
  }
  return { success: true, error: null };
}

/**
 * "Delete" a chat for the current user (WhatsApp-style). Messages are kept
 * for everyone else and for the audit trail; the chat only disappears from
 * this user's lists until someone posts a newer message.
 */
export async function hideChatForUser(
  supabase: TypedSupabaseClient,
  chatId: string
): Promise<{ success: boolean; error: string | null }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const { error } = await supabase
    .from('group_chat_members')
    .update({ hidden_at: new Date().toISOString(), archived_at: null })
    .eq('group_chat_id', chatId)
    .eq('user_id', user.id);

  if (error) {
    console.error('Error hiding chat:', error);
    return { success: false, error: error.message };
  }
  return { success: true, error: null };
}

/**
 * Get a specific group chat with members
 */
export async function getGroupChat(
  supabase: TypedSupabaseClient,
  chatId: string
): Promise<{ chat: GroupChat | null; members: GroupChatMember[] }> {
  const [chatResult, membersResult] = await Promise.all([
    supabase
      .from('group_chats')
      .select('*')
      .eq('id', chatId)
      .single(),
    supabase
      .from('group_chat_members')
      .select('*')
      .eq('group_chat_id', chatId)
      .order('role', { ascending: true })
  ]);

  const rawMembers = (membersResult.data as GroupChatMember[] | null) || [];
  const avatarByOwner = await avatarUrlsByOwnerId(
    supabase,
    rawMembers.map((m) => m.user_id),
  );

  return {
    chat: chatResult.data,
    members: rawMembers.map((m) => ({
      ...m,
      avatar_url: m.avatar_url ?? avatarByOwner.get(m.user_id) ?? null,
    })),
  };
}

/**
 * Get messages for a group chat
 */
export async function getGroupChatMessages(
  supabase: TypedSupabaseClient,
  chatId: string,
  limit: number = 50
): Promise<GroupChatMessage[]> {
  const { data, error } = await supabase
    .from('group_chat_messages')
    .select('*')
    .eq('group_chat_id', chatId)
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) {
    console.error('Error fetching messages:', error);
    return [];
  }

  return data || [];
}

/**
 * Send a message to a group chat
 */
export async function sendGroupMessage(
  supabase: TypedSupabaseClient,
  chatId: string,
  content: string,
  messageType: 'text' | 'location' | 'image' | 'checkin' | 'system' = 'text',
  metadata: Record<string, any> = {}
): Promise<{ success: boolean; error: string | null }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { success: false, error: 'Not authenticated' };

  const { error } = await supabase
    .from('group_chat_messages')
    .insert({
      group_chat_id: chatId,
      sender_id: user.id,
      content,
      message_type: messageType,
      metadata
    });

  if (error) {
    console.error('Error sending message:', error);
    return { success: false, error: error.message };
  }

  // Update chat's updated_at
  await supabase
    .from('group_chats')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', chatId);

  return { success: true, error: null };
}

/**
 * Send a location pin to the group chat
 */
export async function sendLocationPin(
  supabase: TypedSupabaseClient,
  chatId: string,
  label: string,
  latitude: number,
  longitude: number,
  notes?: string
): Promise<{ success: boolean; error: string | null }> {
  return sendGroupMessage(
    supabase,
    chatId,
    `📍 ${label}${notes ? `: ${notes}` : ''}`,
    'location',
    { latitude, longitude, label, notes }
  );
}

/**
 * Send a check-in message
 */
export async function sendCheckInMessage(
  supabase: TypedSupabaseClient,
  chatId: string,
  status: 'arriving' | 'on_site' | 'position' | 'break' | 'leaving',
  notes?: string,
  coords?: { latitude: number; longitude: number }
): Promise<{ success: boolean; error: string | null }> {
  const statusMessages = {
    arriving: "🚗 On my way, ETA 5 mins",
    on_site: "✅ Arrived on site",
    position: "📍 In position",
    break: "☕ Taking a break",
    leaving: "👋 Shift complete, leaving"
  };

  const content = notes || statusMessages[status];
  const metadata: Record<string, unknown> = {
    status,
    timestamp: new Date().toISOString(),
  };
  if (coords) {
    metadata.latitude = coords.latitude;
    metadata.longitude = coords.longitude;
    metadata.label = status === "position" ? "Live position" : statusMessages[status];
  }
  
  return sendGroupMessage(
    supabase,
    chatId,
    content,
    'checkin',
    metadata
  );
}

/**
 * Mark messages as read
 */
export async function markMessagesAsRead(
  supabase: TypedSupabaseClient,
  chatId: string
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  // Update last_read_at in group_chat_members
  await supabase
    .from('group_chat_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('group_chat_id', chatId)
    .eq('user_id', user.id);
  
  // Also mark individual messages as read using the new read receipts system
  await supabase.rpc('mark_chat_messages_read', {
    p_chat_id: chatId,
    p_user_id: user.id,
  });
}

/**
 * Get Mission Control chat for a booking
 */
export async function getMissionControlForBooking(
  supabase: TypedSupabaseClient,
  bookingId: string
): Promise<GroupChat | null> {
  const { data, error } = await supabase
    .from('group_chats')
    .select('*')
    .eq('booking_id', bookingId)
    .eq('chat_type', 'mission_control')
    .single();

  if (error) {
    return null;
  }

  return data;
}

/**
 * Subscribe to new messages in a group chat
 */
export function subscribeToGroupChat(
  supabase: TypedSupabaseClient,
  chatId: string,
  onMessage: (message: GroupChatMessage) => void,
  onMessageUpdate?: (message: GroupChatMessage) => void
) {
  const channel = supabase
    .channel(`group_chat:${chatId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'group_chat_messages',
        filter: `group_chat_id=eq.${chatId}`
      },
      (payload) => {
        onMessage(payload.new as GroupChatMessage);
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'group_chat_messages',
        filter: `group_chat_id=eq.${chatId}`
      },
      (payload) => {
        if (onMessageUpdate) {
          onMessageUpdate(payload.new as GroupChatMessage);
        }
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
