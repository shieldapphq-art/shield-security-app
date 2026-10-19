import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Redirect } from "expo-router";
import { useAuthStore } from "../stores";
import { colors, typography, spacing } from "../theme";

/**
 * Entry redirect. Waits for the auth store to resolve (it loads personnel /
 * venue / agency identity in the root layout), then sends agencies and venues
 * into their dedicated shells and everyone else — guards, guests — to Explore.
 */
export default function Index() {
  const { loaded, user, agencyId, venueId, profileRole } = useAuthStore();

  // Visible hold — a transparent null looked like a "broken" blank screen on device.
  if (!loaded) {
    return (
      <View style={styles.boot}>
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.bootText}>Loading Shield HQ…</Text>
      </View>
    );
  }

  // Auth-first: logged-out users always land on the welcome / auth flow.
  if (!user) return <Redirect href="/welcome" />;
  if (agencyId || profileRole === "agency") return <Redirect href="/(agency)/home" />;
  // A venue that isn't also an agency gets the dedicated venue shell.
  if (venueId || profileRole === "venue") return <Redirect href="/(venue)/home" />;
  return <Redirect href="/(tabs)/explore" />;
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  bootText: {
    ...typography.body,
    color: colors.textMuted,
  },
});

