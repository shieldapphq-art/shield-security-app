"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useSupabase } from "@/hooks/useSupabase";
import {
  getMissionControlChats,
  getGroupChat,
  getGroupChatMessages,
  sendGroupMessage,
  sendLocationPin,
  sendCheckInMessage,
  markMessagesAsRead,
  subscribeToGroupChat,
  setChatArchived,
  hideChatForUser,
  isChatVisible,
  type MissionChatWithState,
  type GroupChatMember,
  type GroupChatMessage,
} from "@/lib/db/mission-control";
import { LocationMessageCard } from "@/components/mission-control/LocationMessageCard";
import {
  fetchBookingStatusesForIds,
  fetchShiftSummariesForBookings,
  venueMissionMeta,
  type ShiftMissionSummary,
} from "@/lib/mission-control/chatBuckets";
import { CallButton } from "@/components/calling/CallButton";
import { VoiceRoom } from "@/components/mission-control/VoiceRoom";
import { useLiveVoiceChats } from "@/hooks/useLiveVoiceChats";
import { requestIncidentReport } from "@/lib/shifts/requestIncidentReport";
import { shiftHasRecordedWork } from "@/lib/shifts/shiftPay";

type ListTab = "active" | "past" | "archived";
type ListFilter = "all" | "unread" | "today" | "week" | "completed" | "cancelled";

const FILTERS_BY_TAB: Record<ListTab, { id: ListFilter; label: string }[]> = {
  active: [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
    { id: "today", label: "Today" },
    { id: "week", label: "This week" },
  ],
  past: [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
    { id: "completed", label: "Completed" },
    { id: "cancelled", label: "Cancelled" },
  ],
  archived: [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
  ],
};

function eventMatchesWindow(eventDate: string | null, window: "today" | "week"): boolean {
  if (!eventDate) return false;
  const raw = eventDate.includes("T") ? eventDate : `${eventDate}T12:00:00`;
  const ev = new Date(raw);
  if (Number.isNaN(ev.getTime())) return false;
  ev.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (window === "today") return ev.getTime() === today.getTime();
  return Math.abs(ev.getTime() - today.getTime()) / 86_400_000 <= 7;
}

export default function AgencyMissionControlPage() {
  const supabase = useSupabase();
  const [chats, setChats] = useState<MissionChatWithState[]>([]);
  const [shiftsByBooking, setShiftsByBooking] = useState<
    Record<string, ShiftMissionSummary[]>
  >({});
  const [bookingById, setBookingById] = useState<Record<string, { status: string }>>(
    {}
  );
  const [listTab, setListTab] = useState<ListTab>("active");
  const [listFilter, setListFilter] = useState<ListFilter>("all");
  const [search, setSearch] = useState("");
  const didPickInitialChat = useRef(false);
  const [activeChat, setActiveChat] = useState<MissionChatWithState | null>(null);
  const liveVoiceChatIds = useLiveVoiceChats(chats.map((c) => c.id));
  const [members, setMembers] = useState<GroupChatMember[]>([]);
  const [messages, setMessages] = useState<GroupChatMessage[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [showQuickActions, setShowQuickActions] = useState(false);
  const [menuChatId, setMenuChatId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [requestingReport, setRequestingReport] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserId(user?.id || null);
    });
  }, [supabase]);

  // Subscribe to messages when chat is selected
  useEffect(() => {
    if (!activeChat) return;

    const unsubscribe = subscribeToGroupChat(
      supabase,
      activeChat.id,
      (newMsg) => {
        setMessages((prev) => [...prev, newMsg]);
        markMessagesAsRead(supabase, activeChat.id);
      }
    );

    return () => unsubscribe();
  }, [activeChat, supabase]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Close row menu when clicking anywhere else
  useEffect(() => {
    if (!menuChatId) return;
    const close = () => setMenuChatId(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menuChatId]);

  const selectChat = async (chat: MissionChatWithState) => {
    setActiveChat(chat);

    const [chatData, messagesData] = await Promise.all([
      getGroupChat(supabase, chat.id),
      getGroupChatMessages(supabase, chat.id),
    ]);

    setMembers(chatData.members);
    setMessages(messagesData);
    markMessagesAsRead(supabase, chat.id);
    setChats((prev) =>
      prev.map((c) => (c.id === chat.id ? { ...c, unread_count: 0 } : c))
    );
  };

  const metaFor = (chat: MissionChatWithState) =>
    venueMissionMeta(
      chat.booking_id,
      chat.booking_id ? bookingById[chat.booking_id]?.status : undefined,
      chat.booking_id ? shiftsByBooking[chat.booking_id] : undefined
    );

  const tabOf = (chat: MissionChatWithState): ListTab => {
    if (chat.archived_at) return "archived";
    return metaFor(chat).bucket === "live" ? "active" : "past";
  };

  const matchesFilter = (chat: MissionChatWithState): boolean => {
    switch (listFilter) {
      case "all":
        return true;
      case "unread":
        return chat.unread_count > 0;
      case "today":
      case "week":
        return eventMatchesWindow(chat.event_date, listFilter);
      case "completed":
        return metaFor(chat).passedKind !== "cancelled";
      case "cancelled":
        return metaFor(chat).passedKind === "cancelled";
    }
  };

  const visibleChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats
      .filter(isChatVisible)
      .filter((c) => tabOf(c) === listTab)
      .filter(matchesFilter)
      .filter((c) => (q ? c.name.toLowerCase().includes(q) : true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats, listTab, listFilter, search, shiftsByBooking, bookingById]);

  const counts = useMemo(() => {
    const result = { active: 0, past: 0, archived: 0, unread: 0 };
    for (const chat of chats) {
      if (!isChatVisible(chat)) continue;
      result[tabOf(chat)] += 1;
      if (chat.unread_count > 0 && !chat.archived_at) result.unread += 1;
    }
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chats, shiftsByBooking, bookingById]);

  const loadChats = async () => {
    try {
      const data = await getMissionControlChats(supabase);
      setChats(data);
      const bookingIds = [
        ...new Set(data.map((c) => c.booking_id).filter(Boolean)),
      ] as string[];
      const [shiftsMap, bookingsMap] = await Promise.all([
        fetchShiftSummariesForBookings(supabase, bookingIds),
        fetchBookingStatusesForIds(supabase, bookingIds),
      ]);
      setShiftsByBooking(shiftsMap);
      setBookingById(bookingsMap);

      if (!didPickInitialChat.current) {
        const bucketOf = (c: MissionChatWithState) =>
          venueMissionMeta(
            c.booking_id,
            c.booking_id ? bookingsMap[c.booking_id]?.status : undefined,
            c.booking_id ? shiftsMap[c.booking_id] : undefined
          ).bucket;
        const visible = data.filter(isChatVisible).filter((c) => !c.archived_at);
        const pick =
          visible.find((c) => bucketOf(c) === "live") || visible[0] || null;
        if (pick) {
          didPickInitialChat.current = true;
          void selectChat(pick);
        }
      }
    } catch (e) {
      console.error("Error loading chats:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    void loadChats();
  }, [supabase]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleArchiveToggle = async (chat: MissionChatWithState) => {
    setMenuChatId(null);
    const next = !chat.archived_at;
    setChats((prev) =>
      prev.map((c) =>
        c.id === chat.id
          ? { ...c, archived_at: next ? new Date().toISOString() : null }
          : c
      )
    );
    if (activeChat?.id === chat.id && next && listTab !== "archived") {
      setActiveChat(null);
      setMembers([]);
      setMessages([]);
    }
    await setChatArchived(supabase, chat.id, next);
  };

  const handleDeleteChat = async (chat: MissionChatWithState) => {
    setMenuChatId(null);
    const ok = window.confirm(
      `Delete "${chat.name}" from your list?\n\nThe conversation is kept for other members and for your records — it only disappears from your Mission Control. It will reappear if someone sends a new message.`
    );
    if (!ok) return;
    setChats((prev) =>
      prev.map((c) =>
        c.id === chat.id
          ? { ...c, hidden_at: new Date().toISOString(), archived_at: null }
          : c
      )
    );
    if (activeChat?.id === chat.id) {
      setActiveChat(null);
      setMembers([]);
      setMessages([]);
    }
    await hideChatForUser(supabase, chat.id);
  };

  const handleSend = async () => {
    if (!newMessage.trim() || !activeChat || sending) return;

    setSending(true);
    const { success } = await sendGroupMessage(
      supabase,
      activeChat.id,
      newMessage.trim()
    );

    if (success) {
      setNewMessage("");
    }
    setSending(false);
  };

  const handleQuickAction = async (action: string) => {
    if (!activeChat) return;

    setSending(true);
    const getCoords = (): Promise<{ latitude: number; longitude: number } | null> =>
      new Promise((resolve) => {
        if (!navigator.geolocation) {
          resolve(null);
          return;
        }
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
          () => resolve(null),
          { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
        );
      });

    switch (action) {
      case "arriving":
        await sendCheckInMessage(supabase, activeChat.id, "arriving");
        break;
      case "on_site": {
        const coords = await getCoords();
        await sendCheckInMessage(supabase, activeChat.id, "on_site", undefined, coords ?? undefined);
        break;
      }
      case "position": {
        const coords = await getCoords();
        await sendCheckInMessage(supabase, activeChat.id, "position", undefined, coords ?? undefined);
        break;
      }
      case "break":
        await sendCheckInMessage(supabase, activeChat.id, "break");
        break;
      case "leaving":
        await sendCheckInMessage(supabase, activeChat.id, "leaving");
        break;
      case "location": {
        const coords = await getCoords();
        if (coords) {
          await sendLocationPin(
            supabase,
            activeChat.id,
            "My Location",
            coords.latitude,
            coords.longitude,
          );
        }
        break;
      }
    }
    setShowQuickActions(false);
    setSending(false);
  };

  const handleRequestIncidentReport = async () => {
    if (!activeChat?.booking_id || requestingReport) return;

    setRequestingReport(true);
    try {
      // Only shifts someone actually worked can owe a report, and one already
      // filed does not need chasing again.
      const { data: shifts } = await supabase
        .from("shifts")
        .select("id, status, actual_start")
        .eq("booking_id", activeChat.booking_id)
        .not("personnel_id", "is", null)
        .not("incident_report_submitted", "is", true);

      const worked = (shifts ?? []).filter((shift: any) =>
        shiftHasRecordedWork({ status: shift.status, actual_start: shift.actual_start }),
      );

      if (worked.length === 0) {
        alert("No worked shifts on this booking are waiting on a report.");
        return;
      }

      // One request per shift: the guard's app ties a submitted report back to
      // its request by a single shift id.
      for (const shift of worked) {
        await requestIncidentReport(supabase, {
          shiftId: shift.id,
          bookingId: activeChat.booking_id,
          venueId: activeChat.venue_id ?? null,
        });
      }

      alert(
        worked.length === 1
          ? "Incident report requested. The guard will see it in their messages."
          : `Incident report requested from ${worked.length} guards.`,
      );
    } catch (error) {
      console.error("Error requesting incident report:", error);
      alert("Failed to request incident report. Please try again.");
    } finally {
      setRequestingReport(false);
    }
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const today = new Date();
    if (date.toDateString() === today.toDateString()) return "Today";
    return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  };

  const getMemberName = (senderId: string) => {
    const member = members.find(m => m.user_id === senderId);
    return member?.display_name || "Unknown";
  };

  const getMemberRole = (senderId: string) => {
    const member = members.find(m => m.user_id === senderId);
    return member?.role || "member";
  };

  const getMessageStyle = (msg: GroupChatMessage) => {
    const isOwn = msg.sender_id === userId;
    const isSystem = msg.message_type === "system";

    if (isSystem) {
      return "mx-auto max-w-md bg-[#161616] text-zinc-400 text-center text-xs px-4 py-2 rounded-lg border border-[#2a2a2a]";
    }

    if (isOwn) {
      return "ml-auto bg-shield-500/15 border border-shield-500/25 text-white";
    }

    return "bg-[#161616] border border-[#2a2a2a] text-white";
  };

  const checkInLabel = (status?: string) => {
    switch (status) {
      case "arriving":
        return "On the way";
      case "on_site":
        return "Arrived";
      case "position":
        return "In position";
      case "break":
        return "On break";
      case "leaving":
        return "Leaving";
      default:
        return "Status update";
    }
  };

  const chatInitials = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return (name[0] || "?").toUpperCase();
  };

  const otherMembers = members.filter((m) => m.user_id !== userId);

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-[#0a0a0a]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#2a2a2a] border-t-shield-500" />
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] bg-[#0a0a0a]">
      {/* Sidebar — mission list */}
      <aside className="flex w-[360px] shrink-0 flex-col border-r border-[#2a2a2a] bg-[#111111]">
        <div className="border-b border-[#2a2a2a] px-5 pb-3 pt-4">
          <h1 className="text-xl font-semibold tracking-tight text-white">
            Mission Control
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            One chat per booking — you, the venue, and every guard working it.
          </p>
        </div>

        <div className="space-y-2.5 border-b border-[#2a2a2a] px-3 py-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search bookings…"
            className="w-full rounded-lg border border-[#2a2a2a] bg-[#0a0a0a] px-3 py-2 text-sm text-white placeholder-zinc-500 outline-none focus:border-shield-500/50"
          />
          <div className="flex gap-1 rounded-lg bg-[#0a0a0a] p-1">
            {(
              [
                { id: "active" as const, label: "Active", count: counts.active },
                { id: "past" as const, label: "Past", count: counts.past },
                { id: "archived" as const, label: "Archived", count: counts.archived },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setListTab(tab.id);
                  setListFilter("all");
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
                  listTab === tab.id
                    ? "bg-shield-500 text-[#0a0a0a]"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                {tab.label}
                {tab.count > 0 ? (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                      listTab === tab.id
                        ? "bg-black/15 text-[#0a0a0a]"
                        : "bg-[#1c1c1c] text-zinc-500"
                    }`}
                  >
                    {tab.count}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {FILTERS_BY_TAB[listTab].map((filter) => (
              <button
                key={filter.id}
                type="button"
                onClick={() => setListFilter(filter.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  listFilter === filter.id
                    ? "border-shield-500/60 bg-shield-500/15 text-shield-400"
                    : "border-[#2a2a2a] text-zinc-400 hover:border-zinc-500 hover:text-white"
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {visibleChats.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm leading-relaxed text-zinc-500">
              {search.trim()
                ? "No bookings match your search."
                : listFilter !== "all"
                  ? "No chats match this filter. Switch back to All to see everything."
                  : listTab === "active"
                    ? "Nothing active right now. A chat opens automatically when staff are assigned to a booking."
                    : listTab === "past"
                      ? "Finished and cancelled bookings will appear here."
                      : "Nothing archived. Use a chat's ⋯ menu to file it here."}
            </div>
          ) : (
            visibleChats.map((chat) => {
              const rowMeta = metaFor(chat);
              const selected = activeChat?.id === chat.id;
              const voiceLive = liveVoiceChatIds.has(chat.id);
              const hasUnread = chat.unread_count > 0;
              return (
                <div
                  key={chat.id}
                  className={`group relative border-b border-[#1f1f1f] transition ${
                    selected ? "bg-shield-500/10" : "hover:bg-[#161616]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectChat(chat)}
                    className="w-full px-4 py-3.5 pr-10 text-left"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                          hasUnread
                            ? "bg-shield-500/20 text-shield-400"
                            : "bg-[#1c1c1c] text-zinc-300"
                        }`}
                      >
                        {chatInitials(chat.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p
                            className={`truncate text-sm ${
                              hasUnread ? "font-bold text-white" : "font-semibold text-white"
                            }`}
                          >
                            {chat.name}
                          </p>
                          {voiceLive ? (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              Voice
                            </span>
                          ) : null}
                          {hasUnread ? (
                            <span className="ml-auto shrink-0 rounded-full bg-shield-500 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-[#0a0a0a]">
                              {chat.unread_count}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-zinc-500">
                          {chat.last_message
                            ? chat.last_message
                            : chat.event_date
                              ? formatDate(chat.event_date)
                              : "No messages yet"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-600">
                          {chat.event_date ? formatDate(chat.event_date) : "No date"}
                          {rowMeta.bucket === "live" ? (
                            <span className="text-emerald-500/80"> · Active</span>
                          ) : rowMeta.passedKind === "cancelled" ? (
                            <span className="text-amber-400/80"> · Cancelled</span>
                          ) : (
                            <span> · Finished</span>
                          )}
                        </p>
                      </div>
                    </div>
                  </button>

                  {/* Row menu */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuChatId(menuChatId === chat.id ? null : chat.id);
                    }}
                    className={`absolute right-2 top-3 rounded-md p-1.5 text-zinc-500 transition hover:bg-[#1c1c1c] hover:text-white ${
                      menuChatId === chat.id ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                    }`}
                    aria-label="Chat options"
                  >
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                      <circle cx="5" cy="12" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="19" cy="12" r="2" />
                    </svg>
                  </button>
                  {menuChatId === chat.id ? (
                    <div
                      className="absolute right-2 top-10 z-20 w-44 overflow-hidden rounded-lg border border-[#2a2a2a] bg-[#1c1c1c] shadow-xl"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => handleArchiveToggle(chat)}
                        className="block w-full px-3 py-2.5 text-left text-sm text-zinc-200 transition hover:bg-[#222222]"
                      >
                        {chat.archived_at ? "Unarchive" : "Archive"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteChat(chat)}
                        className="block w-full border-t border-[#2a2a2a] px-3 py-2.5 text-left text-sm text-red-400 transition hover:bg-[#222222]"
                      >
                        Delete for me
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main — conversation */}
      {activeChat ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="border-b border-[#2a2a2a] bg-[#111111] px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold tracking-tight text-white">
                  {activeChat.name}
                </h2>
                <p className="mt-0.5 text-sm text-zinc-400">
                  {members.length} {members.length === 1 ? "person" : "people"}
                  {activeChat.event_date ? ` · ${formatDate(activeChat.event_date)}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {activeChat.booking_id ? (
                  <button
                    type="button"
                    onClick={handleRequestIncidentReport}
                    disabled={requestingReport}
                    className="rounded-lg border border-[#2a2a2a] bg-[#1c1c1c] px-3 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:opacity-50"
                  >
                    {requestingReport ? "Requesting…" : "Request incident report"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => handleArchiveToggle(activeChat)}
                  className="rounded-lg border border-[#2a2a2a] bg-[#1c1c1c] px-3 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                >
                  {activeChat.archived_at ? "Unarchive" : "Archive"}
                </button>
              </div>
            </div>

            {otherMembers.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#1f1f1f] pt-3">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                  Call
                </span>
                {otherMembers.slice(0, 6).map((member) => (
                  <div
                    key={member.id}
                    className="flex items-center gap-1.5 rounded-lg border border-[#2a2a2a] bg-[#0a0a0a] py-1 pl-1.5 pr-1"
                  >
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-md text-[11px] font-semibold ${
                        member.role === "owner"
                          ? "bg-shield-500/20 text-shield-400"
                          : "bg-[#1c1c1c] text-zinc-300"
                      }`}
                      title={member.display_name || "Member"}
                    >
                      {(member.display_name || "?")[0].toUpperCase()}
                    </div>
                    <span className="hidden max-w-[88px] truncate text-xs text-zinc-300 sm:inline">
                      {member.display_name || "Member"}
                    </span>
                    <CallButton
                      userId={member.user_id}
                      name={member.display_name || "Team Member"}
                      role={member.role === "owner" ? "venue" : "personnel"}
                      bookingId={activeChat.booking_id || undefined}
                      variant="icon"
                      className="h-7 w-7"
                    />
                  </div>
                ))}
                {otherMembers.length > 6 ? (
                  <span className="text-xs text-zinc-500">+{otherMembers.length - 6} more</span>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3">
              <VoiceRoom
                chatId={activeChat.id}
                userId={userId}
                isOwner={members.find((m) => m.user_id === userId)?.role === "owner"}
                members={members}
              />
            </div>
          </header>

          <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {messages.length === 0 ? (
              <div className="flex h-full min-h-[180px] items-center justify-center">
                <p className="max-w-sm text-center text-sm text-zinc-500">
                  No messages yet. Send an update or open Status for quick check-ins.
                </p>
              </div>
            ) : (
              messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`max-w-[75%] rounded-xl px-3.5 py-2.5 ${getMessageStyle(msg)}`}
                >
                  {msg.message_type !== "system" && msg.sender_id !== userId && (
                    <div className="mb-1 flex items-center gap-2">
                      <span className="text-xs font-medium text-shield-400">
                        {getMemberName(msg.sender_id)}
                      </span>
                      {getMemberRole(msg.sender_id) === "owner" && (
                        <span className="rounded bg-shield-500/15 px-1.5 py-0.5 text-[10px] font-medium text-shield-400">
                          Venue
                        </span>
                      )}
                    </div>
                  )}

                  {msg.message_type === "location" && (
                    <LocationMessageCard metadata={msg.metadata} fallbackLabel="Shared location" />
                  )}

                  {msg.message_type === "checkin" && (
                    <>
                      <LocationMessageCard metadata={msg.metadata} fallbackLabel="Live position" />
                      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                        {checkInLabel(msg.metadata?.status)}
                      </p>
                    </>
                  )}

                  <p className="text-sm leading-relaxed">{msg.content}</p>

                  {msg.message_type !== "system" && (
                    <p className="mt-1 text-[11px] text-zinc-500">{formatTime(msg.created_at)}</p>
                  )}
                </motion.div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          <AnimatePresence>
            {showQuickActions && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden border-t border-[#2a2a2a] bg-[#111111]"
              >
                <div className="px-4 pb-2 pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                    Status update
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "arriving", label: "On my way" },
                      { id: "on_site", label: "Arrived" },
                      { id: "position", label: "In position" },
                      { id: "break", label: "On break" },
                      { id: "leaving", label: "Leaving" },
                      { id: "location", label: "Share location" },
                    ].map((action) => (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => handleQuickAction(action.id)}
                        className="rounded-lg border border-[#2a2a2a] bg-[#1c1c1c] px-3 py-2.5 text-left text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:text-white"
                      >
                        {action.label}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="border-t border-[#2a2a2a] bg-[#111111] px-4 py-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowQuickActions(!showQuickActions)}
                className={`shrink-0 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  showQuickActions
                    ? "bg-shield-500 text-[#0a0a0a]"
                    : "border border-[#2a2a2a] bg-[#1c1c1c] text-zinc-300 hover:text-white"
                }`}
              >
                Status
              </button>
              <input
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
                placeholder="Message the team…"
                className="flex-1 rounded-lg border border-[#2a2a2a] bg-[#0a0a0a] px-4 py-2.5 text-sm text-white placeholder-zinc-500 outline-none focus:border-shield-500/50"
                disabled={sending}
              />
              <button
                type="button"
                onClick={handleSend}
                disabled={!newMessage.trim() || sending}
                className="shrink-0 rounded-lg bg-shield-500 px-4 py-2.5 text-sm font-semibold text-[#0a0a0a] transition hover:bg-shield-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center bg-[#0a0a0a] px-6">
          <div className="max-w-sm text-center">
            <h2 className="text-lg font-semibold text-white">Select a booking chat</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-500">
              Every booking gets one chat with the venue and assigned guards. Pick one on the left to message the team, request reports, or start a voice room.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
