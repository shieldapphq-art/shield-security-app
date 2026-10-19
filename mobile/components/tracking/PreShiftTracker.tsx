/**
 * PreShiftTracker
 *
 * Mounts globally in _layout.tsx. For any accepted shift starting within the
 * next 60 minutes, it silently starts background GPS tracking so the venue can
 * see the guard "en route" on the live map before the shift begins.
 *
 * - Only runs for personnel accounts (personnelId must be set).
 * - Polls every 60 s for the next upcoming accepted shift.
 * - Avoids duplicate starts via a ref that remembers the active shift ID.
 * - Automatically stops tracking when the shift is no longer relevant
 *   (e.g. cancelled, already checked in, etc.).
 *
 * NOTE: This is the 60-minute pre-shift "venue can see me en route" window.
 * Shifts starting more than 60 minutes away are never tracked (no day-before GPS).
 * Auto check-in opens at 15 min before start (separate gate). Auto
 * check-out fires at scheduled end. The location service also enforces
 * the 60-minute upload gate as a backstop, in case the guard manually starts
 * tracking earlier from the shift screen.
 */

import { useEffect, useRef, useCallback } from "react";
import { AppState, AppStateStatus } from "react-native";
import { useAuthStore } from "../../stores";
import { useLocationTracking } from "../../hooks/useLocationTracking";
import { supabase } from "../../lib/supabase";
import { bookingLiveActivityCopy } from "../../lib/bookingDisplay";
import {
  endShiftLiveActivity,
  startShiftLiveActivity,
  updateShiftLiveActivity,
} from "../../lib/liveActivity";

const PRE_SHIFT_WINDOW_MS = 60 * 60 * 1000; // 60 minutes — never earlier
const POLL_INTERVAL_MS = 30_000; // 30 seconds — recover quickly if tracking ever stops

export function PreShiftTracker() {
  const { personnelId, user } = useAuthStore();
  const {
    isTracking,
    hasPermission,
    requestPermissions,
    startTracking,
    stopTracking,
    loadGeofencesForBooking,
  } = useLocationTracking();

  const activeShiftRef = useRef<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const checkAndStartTracking = useCallback(async () => {
    try {
      if (!supabase || !personnelId || !user) return;

      const now = new Date();
      const windowEnd = new Date(now.getTime() + PRE_SHIFT_WINDOW_MS);

      // Match shifts that are accepted OR already checked in. If a guard
      // somehow stops tracking mid-shift (force-quit, OS killed background
      // task, etc.) we want to re-start it on the next poll.
      const { data: shifts, error } = await supabase
        .from("shifts")
        .select(
          `id, booking_id, scheduled_start, scheduled_end, status, role,
           booking:bookings(
             event_name,
             site_label,
             site_address_text,
             venue:venues(name)
           )`,
        )
        .eq("personnel_id", personnelId)
        .in("status", ["accepted", "checked_in"])
        .lte("scheduled_start", windowEnd.toISOString())
        .gte("scheduled_end", now.toISOString())
        .order("scheduled_start", { ascending: true })
        .limit(1);

      if (error || !shifts || shifts.length === 0) {
        if (isTracking) {
          await stopTracking();
          activeShiftRef.current = null;
          await endShiftLiveActivity();
          console.log("[PreShiftTracker] No active shift — stopped tracking");
        }
        return;
      }

      const nextShift = shifts[0];

      // Hard gate: never track more than 60 minutes before scheduled start.
      const startMs = new Date(nextShift.scheduled_start).getTime();
      const earliestTrackMs = startMs - PRE_SHIFT_WINDOW_MS;
      if (!Number.isFinite(startMs) || Date.now() < earliestTrackMs) {
        if (isTracking) {
          await stopTracking();
          activeShiftRef.current = null;
          await endShiftLiveActivity();
        }
        return;
      }

      if (isTracking && activeShiftRef.current && activeShiftRef.current !== nextShift.id) {
        await stopTracking();
      }

      if (!hasPermission) {
        const granted = await requestPermissions();
        if (!granted) return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) return;

      try {
        await loadGeofencesForBooking(nextShift.booking_id, nextShift.id);
      } catch {
        // continue without geofences
      }

      // Always call startTracking — if already running for this shift it
      // re-asserts the OS background task (important after screen-off kills).
      const success = await startTracking(personnelId, nextShift.id, {
        authToken: session.access_token,
        scheduledStartIso: nextShift.scheduled_start,
        scheduledEndIso: nextShift.scheduled_end,
        autoCheckIn: true,
        autoCheckOut: false,
      });

      if (success) {
        const sameShift = activeShiftRef.current === nextShift.id;
        activeShiftRef.current = nextShift.id;
        const { title, location } = bookingLiveActivityCopy(
          (nextShift as { booking?: unknown }).booking as any,
          (nextShift as { role?: string | null }).role,
        );
        const livePayload = {
          shiftId: nextShift.id,
          venueName: title,
          siteLabel: location,
          role: (nextShift as { role?: string | null }).role,
          status: (nextShift.status === "checked_in"
            ? "checked_in"
            : "en_route") as "checked_in" | "en_route",
          scheduledEnd: nextShift.scheduled_end,
        };
        if (sameShift) {
          void updateShiftLiveActivity(livePayload);
        } else {
          void startShiftLiveActivity(livePayload);
        }
        if (!isTracking || !sameShift) {
          console.log(`[PreShiftTracker] Started tracking for shift ${nextShift.id} (starts ${nextShift.scheduled_start})`);
        }
      }
    } catch (err) {
      console.warn("[PreShiftTracker] Error (non-fatal):", err);
    }
  }, [
    personnelId,
    user,
    isTracking,
    hasPermission,
    requestPermissions,
    startTracking,
    stopTracking,
    loadGeofencesForBooking,
  ]);

  // Run on mount and poll every minute
  useEffect(() => {
    if (!personnelId) return;

    checkAndStartTracking();
    pollRef.current = setInterval(checkAndStartTracking, POLL_INTERVAL_MS);

    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [personnelId, checkAndStartTracking]);

  // Re-check when app comes to foreground
  useEffect(() => {
    const handleAppState = (state: AppStateStatus) => {
      if (state === "active" && personnelId) {
        checkAndStartTracking();
      }
    };
    const sub = AppState.addEventListener("change", handleAppState);
    return () => sub.remove();
  }, [personnelId, checkAndStartTracking]);

  return null;
}
