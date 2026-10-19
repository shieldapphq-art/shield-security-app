import "../tasks/backgroundLocation";
import "../tasks/backgroundGeofence";
import * as Sentry from "@sentry/react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Stack, router, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StripeProvider } from "@stripe/stripe-react-native";
import { colors } from "../theme";
import {
  clearInvalidAuthSession,
  isInvalidRefreshTokenError,
  supabase,
} from "../lib/supabase";
import { CallProvider } from "../contexts/CallContext";
import { ShiftOfferProvider } from "../contexts/ShiftOfferContext";
import { TabBarProvider } from "../contexts/TabBarContext";
import { ThemeProvider, useTheme } from "../contexts/ThemeContext";
import { UnreadMessagesProvider } from "../contexts/UnreadMessagesContext";
import { IncomingCallModal, ActiveCallScreen, GroupRoomBar, VoiceRoomInviteBanner } from "../components/calling";
import { MissionMessageToast } from "../components/mission-control/MissionMessageToast";
import { ShiftOfferPopup } from "../components/shifts/ShiftOfferPopup";
import { ShiftAttendanceConfirmPopup } from "../components/shifts/ShiftAttendanceConfirmPopup";
import { PreShiftTracker } from "../components/tracking/PreShiftTracker";
import { handleLaunchNotification, setupNotificationDeepLinks } from "../lib/push-notifications";
import { requestOpenMissionChat } from "../lib/missionChatFocus";
import { useAuthStore } from "../stores";
import { hasCompletedProfile } from "../lib/oauth-profile";
import { initMonitoring, setMonitoringUser } from "../lib/monitoring";

// Must run before the first render so early crashes are still captured.
initMonitoring();

const STRIPE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";

function AppContent() {
  const { isDark, colors: themeColors } = useTheme();
  const { loadAuth, clear: clearAuth } = useAuthStore();
  const segments = useSegments();
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;

  useEffect(() => {
    if (!supabase) return;
    const sb = supabase;

    const { data: { subscription } } = sb.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_OUT") {
        clearAuth();
        setMonitoringUser(null);
        return;
      }
      if (!session?.user) return;
      loadAuth();
      setMonitoringUser({
        id: session.user.id,
        role: session.user.user_metadata?.role ?? null,
      });

      // OAuth users who quit before picking a role land back here on next
      // launch — they have a session but no profile/entity row, so we send
      // them to /signup. Delay ~2s so email signup's profile insert can land
      // before we decide. Never yank an existing venue/agency/guard home.
      if (event !== "SIGNED_IN" && event !== "INITIAL_SESSION") return;

      const userId = session.user.id;
      setTimeout(async () => {
        try {
          // If the user is currently on a login/signup/auth flow, leave them
          // alone — they're either still onboarding or about to be navigated
          // explicitly by the screen that triggered the sign-in.
          const seg0 = segmentsRef.current[0] ?? "";
          if (
            seg0 === "login" ||
            seg0 === "signup" ||
            seg0 === "verification" ||
            seg0 === "complete-profile"
          ) {
            return;
          }

          // Auth store may already know this is a venue — don't override it.
          // Re-load once so a slow first fetch can't lose the race to /signup.
          await useAuthStore.getState().loadAuth();
          const auth = useAuthStore.getState();
          if (auth.venueId || auth.agencyId || auth.personnelId) {
            return;
          }

          const completed = await hasCompletedProfile(userId);
          if (completed) return;

          try {
            router.replace("/signup");
          } catch {
            // router may not be ready on initial mount — best-effort
          }
        } catch (e) {
          console.warn("[Auth] profile check failed:", e);
        }
      }, 2000);
    });
    loadAuth();

    // getSession() resolves with { error } — it does not reject — so a stale
    // refresh token used to surface as a red LogBox console error on launch.
    void (async () => {
      const { error } = await sb.auth.getSession();
      if (isInvalidRefreshTokenError(error)) {
        await clearInvalidAuthSession();
        clearAuth();
      }
    })();

    // Set up push notification deep links (shift offers, SOS, bookings, etc.)
    const go = (path: string) => {
      try {
        const match = path.match(/[?&]chatId=([^&]+)/);
        if (match?.[1]) {
          requestOpenMissionChat(decodeURIComponent(match[1]));
        }
        router.push(path as any);
      } catch (e) {
        console.warn("Deep link navigation failed:", e);
      }
    };
    // Read at tap time: an SOS routes to the agency screen, the same payload
    // routes elsewhere for a guard or venue.
    const routeContext = () => {
      const { agencyId, venueId } = useAuthStore.getState();
      return {
        isAgency: Boolean(agencyId),
        isVenue: Boolean(venueId) && !agencyId,
      };
    };

    const deepLinkSub = setupNotificationDeepLinks(go, routeContext);

    // A tap that launched the app from cold lands before the listener above
    // exists, so replay it once auth has settled and the router is mounted.
    let launchHandled = false;
    const launchTimer = setTimeout(() => {
      if (launchHandled) return;
      launchHandled = true;
      handleLaunchNotification(go, routeContext).catch(() => {
        // best-effort: a missed cold-start tap just leaves the user on Home
      });
    }, 1200);

    return () => {
      clearTimeout(launchTimer);
      subscription.unsubscribe();
      deepLinkSub.remove();
    };
  }, []);

  return (
    <TabBarProvider>
      <UnreadMessagesProvider>
        <CallProvider>
          <ShiftOfferProvider>
          <StatusBar style="light" />
          <Stack
          screenOptions={{
            headerStyle: { backgroundColor: themeColors.background },
            headerTintColor: themeColors.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: themeColors.background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="welcome" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="(agency)" options={{ headerShown: false }} />
          <Stack.Screen name="(venue)" options={{ headerShown: false }} />
          <Stack.Screen name="agency/booking/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="agency/scheduler" options={{ headerShown: false }} />
          <Stack.Screen name="agency/post-job" options={{ headerShown: false }} />
          <Stack.Screen name="agency/staff/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="agency/find-staff" options={{ headerShown: false }} />
          <Stack.Screen name="venue/find-staff" options={{ headerShown: false }} />
          <Stack.Screen name="venue/attention" options={{ headerShown: false }} />
          <Stack.Screen name="venue/incidents" options={{ headerShown: false }} />
          <Stack.Screen name="venue/sos/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="agency/invitations" options={{ headerShown: false }} />
          <Stack.Screen name="agency/gps/[shiftId]" options={{ headerShown: false }} />
          <Stack.Screen name="agency/live-map" options={{ headerShown: false }} />
          <Stack.Screen name="agency/sos/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="agency/mission-control" options={{ headerShown: false }} />
          <Stack.Screen name="agency/cover" options={{ headerShown: false }} />
          <Stack.Screen name="agency/settings" options={{ headerShown: false }} />
          <Stack.Screen name="d" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="signup" options={{ headerShown: false }} />
          <Stack.Screen name="verification" options={{ headerShown: false }} />
          <Stack.Screen name="venue/[id]" options={{ title: "Venue" }} />
          <Stack.Screen name="personnel/[id]" options={{ title: "Profile" }} />
          <Stack.Screen name="agency/[id]" options={{ title: "Agency" }} />
          <Stack.Screen name="chat" options={{ headerShown: false }} />
          <Stack.Screen name="availability" options={{ headerShown: false }} />
          <Stack.Screen name="analytics" options={{ headerShown: false }} />
          <Stack.Screen name="booking" options={{ headerShown: false }} />
          <Stack.Screen name="call" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
          <Stack.Screen name="shift-tracker" options={{ headerShown: false }} />
          <Stack.Screen name="marketplace" options={{ headerShown: false }} />
          <Stack.Screen name="accept-shift" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
          <Stack.Screen name="documents" options={{ headerShown: false }} />
          <Stack.Screen name="expenses" options={{ headerShown: false }} />
          <Stack.Screen name="shield-score" options={{ headerShown: false }} />
          <Stack.Screen name="venue-bookings" options={{ headerShown: false }} />
          <Stack.Screen name="post-shift-summary" options={{ headerShown: false }} />
          <Stack.Screen name="ai-assistant" options={{ headerShown: false }} />
          <Stack.Screen name="reviews" options={{ headerShown: false }} />
          <Stack.Screen name="profile-edit" options={{ headerShown: false }} />
          <Stack.Screen name="booking-manage" options={{ headerShown: false }} />
          <Stack.Screen name="insurance" options={{ headerShown: false }} />
          <Stack.Screen name="notification-settings" options={{ headerShown: false }} />
          <Stack.Screen name="calendar" options={{ headerShown: false }} />
          <Stack.Screen name="cv" options={{ headerShown: false }} />
          <Stack.Screen name="stats" options={{ headerShown: false }} />
          <Stack.Screen name="jobs" options={{ headerShown: false }} />
          <Stack.Screen name="job/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="shift/[id]" options={{ headerShown: false }} />
          <Stack.Screen name="upcoming-shifts" options={{ headerShown: false }} />
          <Stack.Screen name="new-conversation" options={{ headerShown: false }} />
          <Stack.Screen name="venue-settings" options={{ headerShown: false }} />
          <Stack.Screen name="preferred-staff" options={{ headerShown: false }} />
          <Stack.Screen name="spend-dashboard" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" options={{ headerShown: false }} />
        </Stack>
            {/* Global overlays */}
            <IncomingCallModal />
            <ActiveCallScreen />
            <GroupRoomBar />
            <VoiceRoomInviteBanner />
            <MissionMessageToast />
            <ShiftOfferPopup />
            <ShiftAttendanceConfirmPopup />
            <PreShiftTracker />
          </ShiftOfferProvider>
        </CallProvider>
      </UnreadMessagesProvider>
    </TabBarProvider>
  );
}

function RootLayout() {
  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <ThemeProvider>
          <StripeProvider
            publishableKey={STRIPE_PUBLISHABLE_KEY}
            merchantIdentifier="merchant.app.shield.mobile"
          >
            <AppContent />
          </StripeProvider>
        </ThemeProvider>
      </View>
    </SafeAreaProvider>
  );
}

// Sentry.wrap adds native crash capture and touch/navigation breadcrumbs.
export default Sentry.wrap(RootLayout);
