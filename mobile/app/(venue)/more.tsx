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
import { supabase } from "../../lib/supabase";
import { colors, typography, spacing } from "../../theme";
import {
  VENUE_TAB_BAR_SPACE,
  VenueMenuGroup,
  VenueMenuItem,
  VenueScreenHeader,
  VenueSectionTitle,
  VenueSurface,
} from "../../components/venue/VenueChrome";
import { useVenueId } from "../../hooks/useVenueId";
import { tracked } from "../../stores/useConnectivityStore";
import { reportError } from "../../lib/monitoring";
import { useUnreadMessages } from "../../contexts/UnreadMessagesContext";
import {
  fetchNotifications,
  markNotificationRead,
  formatDateTime,
  type AgencyNotification,
} from "../../lib/agency";
import { notificationRoute } from "../../lib/agency/attentionInbox";

export default function VenueMore() {
  const { venueName, userId } = useVenueId();
  const { unreadCount: unreadMessages } = useUnreadMessages();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [notifications, setNotifications] = useState<AgencyNotification[]>([]);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      setNotifications(await tracked(fetchNotifications(userId, 30)));
    } catch (err) {
      reportError("Venue notifications load failed", err);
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
    const route = notificationRoute(n, "venue");
    if (route) router.push(route as never);
    else router.push("/venue/attention" as never);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await supabase?.auth.signOut();
    } finally {
      router.replace("/welcome");
    }
  }, []);

  const unread = notifications.filter((n) => !n.is_read);
  const previewNotes = notifications.slice(0, 5);

  return (
    <View style={styles.container}>
      <VenueScreenHeader eyebrow="Venue hub" title="More" subtitle={venueName ?? "Your venue"} />

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: VENUE_TAB_BAR_SPACE }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
          }
        >
          <VenueSectionTitle title="Manage" />
          <VenueMenuGroup>
            <VenueMenuItem icon="🛡️" label="Book security" hint="New event" onPress={() => router.push("/booking/new")} />
            <VenueMenuItem
              icon="💬"
              label="Mission control"
              hint={unreadMessages > 0 ? undefined : "Chat with your team"}
              badge={unreadMessages}
              onPress={() => router.push("/(venue)/mission-control")}
            />
            <VenueMenuItem
              icon="🔔"
              label="Needs attention"
              hint="SOS, late, attendance"
              badge={unread.length}
              onPress={() => router.push("/venue/attention")}
            />
            <VenueMenuItem
              icon="🔎"
              label="Find staff"
              hint="Scout the network"
              onPress={() => router.push("/venue/find-staff")}
            />
            <VenueMenuItem
              icon="⚠️"
              label="Incidents & reports"
              hint="Post-shift summaries & incidents"
              onPress={() => router.push("/venue/incidents")}
            />
            <VenueMenuItem icon="⭐" label="Preferred staff" hint="Your regulars" onPress={() => router.push("/preferred-staff")} />
            <VenueMenuItem icon="💳" label="Spend dashboard" hint="Costs & invoices" onPress={() => router.push("/spend-dashboard")} />
            <VenueMenuItem icon="⚙️" label="Venue settings" onPress={() => router.push("/venue-settings")} last />
          </VenueMenuGroup>

          <VenueSectionTitle
            title="Recent alerts"
            actionLabel={unread.length > 0 ? `View all (${unread.length})` : "View all"}
            onAction={() => router.push("/venue/attention")}
          />
          {previewNotes.length === 0 ? (
            <VenueSurface>
              <Text style={styles.emptyText}>You&apos;re all caught up.</Text>
            </VenueSurface>
          ) : (
            previewNotes.map((n) => (
              <VenueSurface
                key={n.id}
                accent={!n.is_read}
                style={styles.noteRow}
                onPress={() => onNotificationPress(n)}
              >
                {!n.is_read ? <View style={styles.noteDot} /> : null}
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
              </VenueSurface>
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "transparent" },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 80 },
  emptyText: { ...typography.bodySmall, color: colors.textMuted },
  noteRow: { marginBottom: spacing.sm, flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md },
  noteDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 6 },
  noteTitle: { ...typography.titleCard, color: colors.text },
  noteBody: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  noteTime: { ...typography.captionMuted, color: colors.textMuted, marginTop: 4 },
  signOut: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.error,
    alignItems: "center",
  },
  signOutText: { ...typography.body, color: colors.errorLight, fontWeight: "600" },
});
