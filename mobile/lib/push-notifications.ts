/**
 * Push Notification Setup for Mobile App
 */

import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { Platform } from "react-native";
import { supabase } from "./supabase";

// Configure notification handling
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Register for push notifications and save token to database
 */
export async function registerForPushNotifications(): Promise<string | null> {
  let token: string | null = null;

  // Check if it's a physical device
  if (!Device.isDevice) {
    console.log("Push notifications require a physical device");
    return null;
  }

  // Check existing permissions
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  // Request permissions if not granted
  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    console.log("Push notification permission denied");
    return null;
  }

  // Get the token
  try {
    const tokenData = await Notifications.getExpoPushTokenAsync({
      projectId: process.env.EXPO_PUBLIC_PROJECT_ID, // Add to your env
    });
    token = tokenData.data;
  } catch (error) {
    console.error("Error getting push token:", error);
    return null;
  }

  // Configure for Android
  if (Platform.OS === "android") {
    Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#00D4AA",
    });
  }

  // Save token to database
  if (token) {
    await savePushToken(token);
  }

  return token;
}

/**
 * Save push token to Supabase
 */
async function savePushToken(token: string): Promise<void> {
  if (!supabase) return;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error } = await supabase.from("push_tokens").upsert(
      {
        user_id: user.id,
        token: token,
        platform: Platform.OS,
        device_name: Device.deviceName || "Unknown",
        is_active: true,
      },
      {
        onConflict: "user_id,token",
      }
    );

    if (error) {
      console.error("Error saving push token:", error);
    } else {
      console.log("Push token saved successfully");
    }
  } catch (error) {
    console.error("Error saving push token:", error);
  }
}

/**
 * Remove push token (on logout)
 */
export async function removePushToken(): Promise<void> {
  if (!supabase) return;
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const tokenData = await Notifications.getExpoPushTokenAsync();
    
    await supabase
      .from("push_tokens")
      .update({ is_active: false })
      .eq("user_id", user.id)
      .eq("token", tokenData.data);
  } catch (error) {
    console.error("Error removing push token:", error);
  }
}

/**
 * Handle notification received while app is foregrounded
 */
export function addNotificationReceivedListener(
  callback: (notification: Notifications.Notification) => void
): Notifications.Subscription {
  return Notifications.addNotificationReceivedListener(callback);
}

/**
 * Handle notification tapped
 */
export function addNotificationResponseListener(
  callback: (response: Notifications.NotificationResponse) => void
): Notifications.Subscription {
  return Notifications.addNotificationResponseReceivedListener(callback);
}

/** Whose app is being opened — the same payload routes to different screens. */
export type NotificationRouteContext = { isAgency: boolean; isVenue?: boolean };

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Decide where a tapped notification should land.
 *
 * Returns null when nothing should happen (the call modal, for instance,
 * appears on its own). Split out from the listener so the mapping can be read
 * and tested without a notification subsystem.
 *
 * Several payloads go to both an agency and a guard or venue, so the same
 * `type` has to resolve differently depending on who is holding the phone —
 * an agency tapping "shift claimed" wants the booking, not their own calendar.
 */
export function resolveNotificationRoute(
  data: Record<string, unknown>,
  ctx: NotificationRouteContext,
): string | null {
  const type = str(data.type);
  const shiftId = str(data.shift_id);
  const bookingId = str(data.booking_id);
  const sosId = str(data.sos_id);

  // The call modal is driven by Realtime; tapping the push needs no navigation.
  if (type === "incoming_call" && data.call_id) return null;

  if (ctx.isAgency) {
    // An SOS is the single most urgent thing an agency can receive.
    if (type === "sos") return sosId ? `/agency/sos/${sosId}` : "/(agency)/live";

    if (type === "voice_room_started" || type === "voice_room_speaker") {
      const chatId = str(data.chat_id);
      return chatId
        ? `/agency/mission-control?chatId=${encodeURIComponent(chatId)}`
        : "/agency/mission-control";
    }

    // Somebody left the zone or stopped responding — the trail tells the story.
    if (type === "zone_breach" || type === "welfare_lost_contact") {
      return shiftId ? `/agency/gps/${shiftId}` : "/agency/live-map";
    }

    // A declined assignment is a gap that now needs filling.
    if (type === "shift_assignment_declined") {
      return bookingId ? `/agency/booking/${bookingId}` : "/agency/cover";
    }

    if (
      type === "shift_assignment_accepted" ||
      type === "shift_claimed" ||
      type === "urgent_shift_confirmed" ||
      type === "booking_cancelled"
    ) {
      return bookingId ? `/agency/booking/${bookingId}` : "/(agency)/bookings";
    }

    if (type === "agency_opportunity" || type === "request_not_selected") {
      return "/(agency)/bookings";
    }

    if (type === "request_awarded") {
      return bookingId ? `/agency/booking/${bookingId}` : "/(agency)/bookings";
    }

    if (bookingId) return `/agency/booking/${bookingId}`;
    return "/(agency)/home";
  }

  // ── Guard / venue ───────────────────────────────────────────────────────

  // Venue SOS / live ops — same urgency as agency, but into the venue shell.
  if (ctx.isVenue) {
    if (type === "sos" || data.reminder_kind === "sos") {
      return sosId ? `/venue/sos/${sosId}` : "/(venue)/live";
    }
    if (type === "voice_room_started" || type === "voice_room_speaker") {
      const chatId = str(data.chat_id);
      return chatId
        ? `/(venue)/mission-control?chatId=${encodeURIComponent(chatId)}`
        : "/(venue)/mission-control";
    }
    if (type === "zone_breach" || type === "welfare_lost_contact") {
      return "/(venue)/live";
    }
    if (
      type === "venue_selfie_checkin_review" ||
      data.reminder_kind === "venue_selfie_checkin_review"
    ) {
      return "/(venue)/live";
    }
    if (type === "request_bid") {
      const requestId = str(data.request_id);
      return requestId ? `/(venue)/bookings` : "/(venue)/bookings";
    }
    if (bookingId) return `/booking-manage?id=${bookingId}`;
    return "/(venue)/home";
  }

  if (type === "voice_room_started" || type === "voice_room_speaker") {
    const chatId = str(data.chat_id);
    if (chatId) return `/(tabs)/messages?chatId=${encodeURIComponent(chatId)}`;
    return "/(tabs)/messages";
  }

  if (type === "new_shift_offer" && shiftId) {
    return `/accept-shift/${shiftId}?source=shift_offers`;
  }

  if (type === "urgent_shift_offer" && shiftId) {
    return `/accept-shift/${shiftId}?source=urgent`;
  }

  if (type === "shift_assignment") return "/(tabs)/explore?view=scheduled";

  if (type === "agency_invitation" && str(data.invitation_id)) {
    return "/d/personnel/invitations";
  }

  if (type === "shift_claimed" || type === "urgent_shift_confirmed") {
    return "/(tabs)/account";
  }

  if (type === "shift_reminder" && data.reminder_kind === "attendance_confirm_2h" && shiftId) {
    return `/shift/${shiftId}`;
  }

  if (
    (type === "selfie_checkin_rejected" ||
      data.reminder_kind === "selfie_checkin_rejected") &&
    shiftId
  ) {
    return `/shift/${shiftId}`;
  }

  if (bookingId) return "/(tabs)/explore";

  return null;
}

/**
 * Set up the deep-link handler for tapped notifications.
 *
 * Call this once from the root layout after the router is ready. `getContext`
 * is read at tap time rather than captured, so the route is correct even if the
 * user signed in after this was wired up.
 */
export function setupNotificationDeepLinks(
  navigate: (path: string) => void,
  getContext: () => NotificationRouteContext,
): Notifications.Subscription {
  return Notifications.addNotificationResponseReceivedListener((response) => {
    const data = response.notification.request.content.data;
    if (!data) return;

    const path = resolveNotificationRoute(data as Record<string, unknown>, getContext());
    if (path) navigate(path);
  });
}

/**
 * Route the notification that launched the app from cold.
 *
 * The response listener can miss it: on a cold start the tap is delivered
 * before the root layout has mounted and subscribed. Returns the identifier it
 * handled so the caller can avoid acting on the same tap twice.
 */
export async function handleLaunchNotification(
  navigate: (path: string) => void,
  getContext: () => NotificationRouteContext,
): Promise<string | null> {
  const response = await Notifications.getLastNotificationResponseAsync();
  const data = response?.notification.request.content.data;
  if (!data) return null;

  const path = resolveNotificationRoute(data as Record<string, unknown>, getContext());
  if (path) navigate(path);
  return response?.notification.request.identifier ?? null;
}

/**
 * Get notification permissions status
 */
export async function getNotificationPermissions(): Promise<string> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

/**
 * Schedule a local notification
 */
export async function scheduleLocalNotification(
  title: string,
  body: string,
  trigger: Notifications.NotificationTriggerInput
): Promise<string> {
  return await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
    },
    trigger,
  });
}

/**
 * Cancel all scheduled notifications
 */
export async function cancelAllNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}
