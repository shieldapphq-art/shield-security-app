import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../../lib/supabase";
import { colors, typography, spacing, radius } from "../../theme";
import { useAgencyId } from "../../hooks/useAgencyId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import { useUnreadMessages } from "../../contexts/UnreadMessagesContext";
import {
  fetchNotifications,
  markNotificationRead,
  formatDateTime,
  type AgencyNotification,
} from "../../lib/agency";

const TAB_BAR_SPACE = 120;

export default function AgencyMore() {
  const insets = useSafeAreaInsets();
  const { agencyName, userId } = useAgencyId();
  const { unreadCount: unreadMessages } = useUnreadMessages();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notifications, setNotifications] = useState<AgencyNotification[]>([]);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setNotifications(await tracked(fetchNotifications(userId, 30)));
    } catch (err) {
      reportError("Agency notifications load failed", err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const onNotificationPress = useCallback(async (n: AgencyNotification) => {
    if (!n.is_read) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      await markNotificationRead(n.id);
    }
    const bookingId = n.data?.booking_id as string | undefined;
    if (bookingId) router.push(`/agency/booking/${bookingId}`);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await supabase?.auth.signOut();
    } finally {
      router.replace("/login");
    }
  }, []);

  const unread = notifications.filter((n) => !n.is_read);

  return (
    <View style={styles.container}>
      <View style={{ paddingTop: insets.top + spacing.lg, paddingHorizontal: spacing.lg }}>
        <Text style={styles.title}>More</Text>
        <Text style={styles.subtitle}>{agencyName ?? "Your agency"}</Text>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: TAB_BAR_SPACE }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        >
          <Text style={styles.sectionTitle}>Menu</Text>
          <View style={styles.menuCard}>
            <MenuRow icon="⚡" label="Cover" hint="Fill empty shifts" onPress={() => router.push("/agency/cover" as never)} />
            <MenuRow icon="🔎" label="Find staff" hint="Scout the network" onPress={() => router.push("/agency/find-staff" as never)} />
            <MenuRow
              icon="💬"
              label="Mission control"
              hint={unreadMessages > 0 ? undefined : "Group chats"}
              badge={unreadMessages}
              onPress={() => router.push("/agency/mission-control" as never)}
            />
            <MenuRow icon="🗺️" label="Live map" hint="All guards on one map" onPress={() => router.push("/agency/live-map" as never)} />
            <MenuRow icon="🗓️" label="Schedule shifts" onPress={() => router.push("/agency/scheduler")} />
            <MenuRow icon="📢" label="Post a job" onPress={() => router.push("/agency/post-job")} />
            <MenuRow icon="⚙️" label="Agency settings" onPress={() => router.push("/agency/settings")} last />
          </View>

          <View style={styles.inboxHeader}>
            <Text style={styles.sectionTitle}>Attention inbox</Text>
            {unread.length > 0 && (
              <View style={styles.unreadPill}>
                <Text style={styles.unreadPillText}>{unread.length} new</Text>
              </View>
            )}
          </View>

          {notifications.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>You&apos;re all caught up.</Text>
            </View>
          ) : (
            notifications.map((n) => (
              <TouchableOpacity
                key={n.id}
                style={[styles.noteRow, !n.is_read && styles.noteRowUnread]}
                activeOpacity={0.8}
                onPress={() => onNotificationPress(n)}
              >
                {!n.is_read && <View style={styles.noteDot} />}
                <View style={{ flex: 1 }}>
                  <Text style={styles.noteTitle} numberOfLines={1}>
                    {n.title ?? "Notification"}
                  </Text>
                  {n.body ? (
                    <Text style={styles.noteBody} numberOfLines={2}>
                      {n.body}
                    </Text>
                  ) : null}
                  <Text style={styles.noteTime}>{formatDateTime(n.created_at)}</Text>
                </View>
              </TouchableOpacity>
            ))
          )}

          <TouchableOpacity style={styles.signOut} activeOpacity={0.8} onPress={signOut}>
            <Text style={styles.signOutText}>Sign out</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}

function MenuRow({
  icon,
  label,
  hint,
  badge,
  onPress,
  last,
}: {
  icon: string;
  label: string;
  hint?: string;
  badge?: number;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <TouchableOpacity style={[styles.menuRow, !last && styles.menuRowBorder]} activeOpacity={0.7} onPress={onPress}>
      <Text style={styles.menuIcon}>{icon}</Text>
      <Text style={styles.menuLabel}>{label}</Text>
      {badge !== undefined && badge > 0 ? (
        <View style={styles.menuBadge}>
          <Text style={styles.menuBadgeText}>{badge > 99 ? "99+" : badge}</Text>
        </View>
      ) : null}
      {hint ? <Text style={styles.menuHint}>{hint}</Text> : null}
      <Text style={styles.chevron}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  title: { ...typography.display, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  sectionTitle: { ...typography.label, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 1, marginBottom: spacing.sm, marginTop: spacing.lg },
  menuCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  menuRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg },
  menuRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderMuted },
  menuIcon: { fontSize: 20, width: 26, textAlign: "center" },
  menuLabel: { ...typography.body, color: colors.text, flex: 1 },
  menuHint: { ...typography.caption, color: colors.textMuted },
  menuBadge: {
    minWidth: 20,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.error,
    alignItems: "center",
  },
  menuBadgeText: { fontSize: 11, fontWeight: "800", color: colors.text },
  chevron: { ...typography.title, color: colors.textMuted },
  inboxHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  unreadPill: { backgroundColor: colors.accentSoft, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full, marginTop: spacing.lg },
  unreadPillText: { ...typography.captionMuted, color: colors.accent, fontWeight: "700" },
  emptyCard: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },
  noteRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  noteRowUnread: { borderColor: colors.borderActive, backgroundColor: colors.accentSoft },
  noteDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 6 },
  noteTitle: { ...typography.titleCard, color: colors.text },
  noteBody: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  noteTime: { ...typography.captionMuted, color: colors.textMuted, marginTop: 4 },
  signOut: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.error,
    alignItems: "center",
  },
  signOutText: { ...typography.body, color: colors.errorLight, fontWeight: "600" },
});
