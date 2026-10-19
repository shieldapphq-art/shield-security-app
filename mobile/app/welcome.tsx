import { useEffect, useState } from "react";
import { View } from "react-native";
import { Redirect, router } from "expo-router";
import { colors } from "../theme";
import { useAuthStore } from "../stores";
import { WelcomeOnboarding, hasSeenWelcome } from "../components/onboarding/WelcomeOnboarding";

/**
 * Logged-out entry point. First launch shows the full welcome carousel;
 * returning / post-logout users get the compact auth panel. Signed-in users
 * are bounced to their home shell.
 */
export default function Welcome() {
  const { loaded, user, agencyId, venueId, profileRole } = useAuthStore();
  const [skipToAuth, setSkipToAuth] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    hasSeenWelcome().then((seen) => {
      if (active) setSkipToAuth(seen);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  if (user && (agencyId || profileRole === "agency")) return <Redirect href="/(agency)/home" />;
  if (user && (venueId || profileRole === "venue")) return <Redirect href="/(venue)/home" />;
  if (user) return <Redirect href="/(tabs)/explore" />;

  if (skipToAuth === null) {
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  return (
    <WelcomeOnboarding
      skipToAuth={skipToAuth}
      onCreateAccount={() => router.push("/signup")}
      onLogin={() => router.push("/login")}
    />
  );
}
