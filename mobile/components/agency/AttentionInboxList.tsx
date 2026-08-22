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
} from "../../lib/agency/attentionInbox";

export function AttentionInboxList({
  userId,
  pollMs = 20_000,
  compact = false,
}: {
  userId: string;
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

  const onPress = useCallback(async (n: AgencyNotification) => {
    if (!n.is_read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      await markNotificationRead(n.id);
    }
    const route = notificationRoute(n);
    if (route) router.push(route as never);
  }, []);

  const markAll = useCallback(async () => {
    if (unreadIds.length === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsRead(unreadIds);
  }, [unreadIds]);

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
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterBtn, filter === "unread" && styles.filterBtnActive]}
            onPress={() => setFilter("unread")}
          >
            <Text style={[styles.filterText, filter === "unread" && styles.filterTextActive]}>
              Unread{unreadCount > 0 ? ` (${unreadCount})` : ""}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterBtn, filter === "all" && styles.filterBtnActive]}
            onPress={() => setFilter("all")}
          >
            <Text style={[styles.filterText, filter === "all" && styles.filterTextActive]}>All</Text>
          </TouchableOpacity>
        </View>
        {unreadCount > 0 ? (
          <TouchableOpacity onPress={markAll}>
            <Text style={styles.markAll}>Mark all read</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {visible.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>✅</Text>
          <Text style={styles.emptyTitle}>{filter === "unread" ? "You're all caught up" : "Nothing here yet"}</Text>
          <Text style={styles.emptyText}>
            {filter === "unread"
              ? "SOS alerts, cover gaps, and attendance confirmations will appear here."
              : "Alerts about your shifts and staff will show up as they happen."}
          </Text>
        </View>
      ) : (
        visible.map((n) => {
          const sos = isSosNotification(n);
          const breach = isZoneBreachNotification(n);
          return (
            <TouchableOpacity
              key={n.id}
              style={[
                styles.row,
                sos && styles.rowSos,
                breach && styles.rowBreach,
                !n.is_read && !sos && styles.rowUnread,
              ]}
              activeOpacity={0.85}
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
            </TouchableOpacity>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { paddingVertical: spacing.xl, alignItems: "center" },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  filterRow: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 2,
  },
  filterBtn: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.sm },
  filterBtnActive: { backgroundColor: colors.accent },
  filterText: { ...typography.caption, color: colors.textMuted, fontWeight: "600" },
  filterTextActive: { color: colors.textInverse },
  markAll: { ...typography.caption, color: colors.accent, fontWeight: "600" },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    alignItems: "center",
  },
  emptyIcon: { fontSize: 32, marginBottom: spacing.sm },
  emptyTitle: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: "center" },
  row: {
    flexDirection: "row",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowUnread: { borderColor: colors.borderActive, backgroundColor: colors.accentSoft },
  rowSos: { borderColor: colors.error, backgroundColor: "rgba(220,38,38,0.12)" },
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
