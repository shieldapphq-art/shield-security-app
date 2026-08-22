import { Tabs, Redirect } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { colors } from "../../theme";
import { PremiumTabBar } from "../../components/navigation/PremiumTabBar";
import { useAgencyId } from "../../hooks/useAgencyId";
import { useUnreadNotifications } from "../../hooks/useUnreadNotifications";
import { useUnreadMessages } from "../../contexts/UnreadMessagesContext";
import { OfflineBanner } from "../../components/ui/OfflineBanner";
import { AnimatedBackground } from "../../components/ui/AnimatedBackground";
import { registerForPushNotifications } from "../../lib/push-notifications";

/**
 * Agency tab shell. Guards the whole group in one place: while auth is still
 * resolving we hold on a spinner, and anyone without an agency record is sent
 * back to the guard/venue Explore shell rather than seeing empty agency tabs.
 */
export default function AgencyTabsLayout() {
  const { agencyId, ready, userId } = useAgencyId();
  const { unread } = useUnreadNotifications(userId);
  const { unreadCount: unreadMessages } = useUnreadMessages();

  // Mission control and the attention inbox both live under More, so the tab
  // has to speak for both or neither gets noticed.
  const moreBadge = unread + unreadMessages;

  // SOS / claim / cover pushes are the whole point of the agency app — make
  // sure this device has a token even if the account predates push signup.
  useEffect(() => {
    if (!agencyId) return;
    registerForPushNotifications().catch(() => {
      // best-effort: simulator or denied permission
    });
  }, [agencyId]);

  if (!ready) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  if (!agencyId) {
    return <Redirect href="/(tabs)/explore" />;
  }

  return (
    <View style={styles.shell}>
      <AnimatedBackground variant="default" watermark />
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
  loading: { flex: 1, backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  tabBarHidden: {
    position: "absolute",
    backgroundColor: "transparent",
    borderTopWidth: 0,
    elevation: 0,
    height: 0,
  },
});
