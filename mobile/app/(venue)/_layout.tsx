import { Tabs, Redirect, router } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { colors } from "../../theme";
import { PremiumTabBar } from "../../components/navigation/PremiumTabBar";
import { useVenueId } from "../../hooks/useVenueId";
import { useUnreadNotifications } from "../../hooks/useUnreadNotifications";
import { useUnreadMessages } from "../../contexts/UnreadMessagesContext";
import { OfflineBanner } from "../../components/ui/OfflineBanner";
import { registerForPushNotifications } from "../../lib/push-notifications";
import { useAuthStore } from "../../stores";
import { isAccountApproved } from "../../lib/accountReview";
import { AccountReviewGate } from "../../components/AccountReviewGate";

/**
 * Venue tab shell. Guards the whole group in one place: while auth is still
 * resolving we hold on a spinner, and anyone without a venue record is sent
 * back to the guard Explore shell rather than seeing empty venue tabs.
 */
export default function VenueTabsLayout() {
  const { venueId, ready, userId } = useVenueId();
  const venueInfo = useAuthStore((s) => s.venueInfo);
  const profileRole = useAuthStore((s) => s.profileRole);
  const loadAuth = useAuthStore((s) => s.loadAuth);
  const { unread } = useUnreadNotifications(userId);
  const { unreadCount: unreadMessages } = useUnreadMessages();

  // Attention rows and mission-control chats both surface elsewhere, but the
  // More hub is where a venue goes looking when something needs them.
  const moreBadge = unread + unreadMessages;

  // Booking updates, check-in and SOS pushes are why a venue keeps the app —
  // make sure this device has a token even if the account predates push signup.
  useEffect(() => {
    if (!venueId) return;
    registerForPushNotifications().catch(() => {
      // best-effort: simulator or denied permission
    });
  }, [venueId]);

  useEffect(() => {
    if (!ready || venueId || profileRole !== "venue") return;
    void loadAuth();
  }, [ready, venueId, profileRole, loadAuth]);

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!venueId) {
    if (profileRole === "venue") {
      return (
        <AccountReviewGate
          status={venueInfo?.review_status ?? "pending"}
          notes={venueInfo?.review_notes}
          roleLabel="Venue account"
          onOpenDocuments={() => router.push("/documents")}
        />
      );
    }
    return <Redirect href="/(tabs)/explore" />;
  }

  if (!isAccountApproved(venueInfo?.review_status)) {
    return (
      <AccountReviewGate
        status={venueInfo?.review_status}
        notes={venueInfo?.review_notes}
        roleLabel="Venue account"
        onOpenDocuments={() => router.push("/documents")}
      />
    );
  }

  return (
    <View style={styles.shell}>
      <Tabs
        initialRouteName="home"
        screenOptions={{
          headerShown: false,
          tabBarStyle: styles.tabBarHidden,
          sceneStyle: { backgroundColor: "transparent" },
        }}
        tabBar={(props) => <PremiumTabBar {...props} />}
      >
        <Tabs.Screen name="home" options={{ title: "Home" }} />
        <Tabs.Screen name="bookings" options={{ title: "Bookings" }} />
        <Tabs.Screen name="live" options={{ title: "Live" }} />
        <Tabs.Screen name="mission-control" options={{ title: "Mission" }} />
        <Tabs.Screen name="more" options={{ title: "More", tabBarBadge: moreBadge || undefined }} />
      </Tabs>
      <OfflineBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  tabBarHidden: {
    position: "absolute",
    backgroundColor: "transparent",
    borderTopWidth: 0,
    elevation: 0,
    height: 0,
  },
});
