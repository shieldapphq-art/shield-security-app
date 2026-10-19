import { Tabs, Redirect, router } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { colors } from "../../theme";
import { PremiumTabBar } from "../../components/navigation/PremiumTabBar";
import { useAgencyId } from "../../hooks/useAgencyId";
import { useUnreadNotifications } from "../../hooks/useUnreadNotifications";
import { useUnreadMessages } from "../../contexts/UnreadMessagesContext";
import { OfflineBanner } from "../../components/ui/OfflineBanner";
import { registerForPushNotifications } from "../../lib/push-notifications";
import { useAuthStore } from "../../stores";
import { isAccountApproved } from "../../lib/accountReview";
import { AccountReviewGate } from "../../components/AccountReviewGate";

/**
 * Agency tab shell. Guards the whole group in one place: while auth is still
 * resolving we hold on a spinner, and anyone without an agency record is sent
 * back to the guard/venue Explore shell rather than seeing empty agency tabs.
 */
export default function AgencyTabsLayout() {
  const { agencyId, ready, userId } = useAgencyId();
  const agencyInfo = useAuthStore((s) => s.agencyInfo);
  const profileRole = useAuthStore((s) => s.profileRole);
  const loadAuth = useAuthStore((s) => s.loadAuth);
  const { unread } = useUnreadNotifications(userId);
  const { unreadCount: unreadMessages } = useUnreadMessages();

  // Mission control and the attention inbox both live under More, so the tab
  // has to speak for both or neither gets noticed.
  const moreBadge = unread + unreadMessages;

  // SOS / call / cover pushes are the whole point of the agency app — make
  // sure this device has a token even if the account predates push signup.
  useEffect(() => {
    if (!agencyId) return;
    registerForPushNotifications().catch(() => {
      // best-effort: simulator or denied permission
    });
  }, [agencyId]);

  // Fresh agency signup can hit this layout before the store rehydrates the
  // agencies row — retry once instead of dumping them into guard Explore.
  useEffect(() => {
    if (!ready || agencyId || profileRole !== "agency") return;
    void loadAuth();
  }, [ready, agencyId, profileRole, loadAuth]);

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!agencyId) {
    if (profileRole === "agency") {
      return (
        <AccountReviewGate
          status={agencyInfo?.review_status ?? "pending"}
          notes={agencyInfo?.review_notes}
          roleLabel="Agency account"
          onOpenDocuments={() => router.push("/documents")}
        />
      );
    }
    return <Redirect href="/(tabs)/explore" />;
  }

  if (!isAccountApproved(agencyInfo?.review_status)) {
    return (
      <AccountReviewGate
        status={agencyInfo?.review_status}
        notes={agencyInfo?.review_notes}
        roleLabel="Agency account"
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
        <Tabs.Screen name="team" options={{ title: "Team" }} />
        <Tabs.Screen name="more" options={{ title: "More", tabBarBadge: moreBadge || undefined }} />
      </Tabs>
      <OfflineBanner />
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  loading: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  tabBarHidden: {
    position: "absolute",
    backgroundColor: "transparent",
    borderTopWidth: 0,
    elevation: 0,
    height: 0,
  },
});
