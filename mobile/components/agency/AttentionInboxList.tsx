import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { colors, typography, spacing, radius } from "../../theme";
import {
  AgencyEmptyState,
  AgencyFilterPills,
  AgencySurface,
} from "./AgencyChrome";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AgencyNotification,
} from "../../lib/agency";
import {
  TYPE_ICON,
  isSosNotification,
  isZoneBreachNotification,
  notificationRoute,
  sortNotifications,
  timeAgo,
  type AttentionAudience,
} from "../../lib/agency/attentionInbox";

export function AttentionInboxList({
  userId,
  audience = "agency",
  pollMs = 20_000,
  compact = false,
}: {
  userId: string;
  /** Who is reading — drives tap destinations (agency live vs venue live). */
  audience?: AttentionAudience;
  pollMs?: number;
  compact?: boolean;
}) {
  const [items, setItems] = useState<AgencyNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<"unread" | "all">("unread");

  const load = useCallback(async () => {
    if (!userId) return;
    const rows = await fetchNotifications(userId, 80);
    setItems(rows);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
    const t = setInterval(load, pollMs);
    return () => clearInterval(t);
  }, [load, pollMs]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const unreadIds = useMemo(() => items.filter((n) => !n.is_read).map((n) => n.id), [items]);
  const unreadCount = unreadIds.length;

  const visible = useMemo(() => {
    const base = filter === "unread" ? items.filter((n) => !n.is_read) : items;
    return sortNotifications(base);
  }, [items, filter]);

  const onPress = useCallback(
    async (n: AgencyNotification) => {
      if (!n.is_read) {
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
        await markNotificationRead(n.id);
      }
      const route = notificationRoute(n, audience);
      if (route) router.push(route as never);
    },
    [audience],
  );

  const markAll = useCallback(async () => {
    if (unreadIds.length === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsRead(unreadIds);
  }, [unreadIds]);

  const emptyBody =
    audience === "venue"
      ? filter === "unread"
        ? "SOS alerts, late arrivals, and attendance confirmations will appear here."
        : "Alerts about your bookings and door staff will show up as they happen."
      : filter === "unread"
        ? "SOS alerts, cover gaps, and attendance confirmations will appear here."
        : "Alerts about your shifts and staff will show up as they happen.";

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <ScrollView
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      contentContainerStyle={compact ? undefined : { paddingBottom: 48 }}
    >
      <View style={styles.toolbar}>
        <AgencyFilterPills
          value={filter}
          onChange={setFilter}
          flush
          options={[
            { key: "unread", label: `Unread${unreadCount > 0 ? ` (${unreadCount})` : ""}` },
            { key: "all", label: "All" },
          ]}
        />
        {unreadCount > 0 ? (
          <TouchableOpacity onPress={markAll} style={styles.markAllBtn}>
            <Text style={styles.markAll}>Mark all read</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {visible.length === 0 ? (
        <AgencyEmptyState
          title={filter === "unread" ? "You're all caught up" : "Nothing here yet"}
          body={emptyBody}
        />
      ) : (
        visible.map((n) => {
          const sos = isSosNotification(n);
          const breach = isZoneBreachNotification(n);
          return (
            <AgencySurface
              key={n.id}
              danger={sos}
              accent={!n.is_read && !sos && !breach}
              style={[styles.row, breach && styles.rowBreach]}
              onPress={() => onPress(n)}
            >
              <Text style={styles.icon}>{sos ? "🆘" : TYPE_ICON[n.type ?? "system"] ?? "🔔"}</Text>
              <View style={{ flex: 1 }}>
                <View style={styles.titleRow}>
                  {sos ? (
                    <View style={styles.sosBadge}>
                      <Text style={styles.sosBadgeText}>SOS</Text>
                    </View>
                  ) : null}
                  {!n.is_read && !sos ? <View style={styles.dot} /> : null}
                  <Text style={styles.title} numberOfLines={1}>
                    {n.title ?? "Notification"}
                  </Text>
                  <Text style={styles.time}>{timeAgo(n.created_at)}</Text>
                </View>
                {n.body ? (
                  <Text style={styles.body} numberOfLines={compact ? 2 : 4}>
                    {n.body}
                  </Text>
                ) : null}
              </View>
            </AgencySurface>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { paddingVertical: spacing.xl, alignItems: "center" },
  toolbar: {
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  markAllBtn: { alignSelf: "flex-end" },
  markAll: { ...typography.caption, color: colors.accent, fontWeight: "600" },
  row: {
    flexDirection: "row",
    gap: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
  },
  rowBreach: { borderColor: colors.warning, backgroundColor: colors.warningSoft },
  icon: { fontSize: 22, marginTop: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  sosBadge: { backgroundColor: colors.error, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.full },
  sosBadgeText: { fontSize: 10, fontWeight: "800", color: "#fff" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  title: { ...typography.titleCard, color: colors.text, flex: 1 },
  time: { ...typography.captionMuted, color: colors.textMuted },
  body: { ...typography.caption, color: colors.textSecondary, marginTop: 4, lineHeight: 18 },
});
