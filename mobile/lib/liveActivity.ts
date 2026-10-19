/**
 * Shield HQ Live Activity / Dynamic Island for active shifts.
 *
 * Uses react-native-live-activity-kit (ActivityKit). Requires a native rebuild
 * with the widget extension (config plugin). Safe no-op on Android / web /
 * simulators without the native binary, and when NitroModules is missing.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { NativeModules, Platform } from "react-native";

const ACTIVITY_ID_KEY = "shield.liveActivity.shiftId.v1";
const SHIELD_TINT = "#00D4AA";
/** Asset catalog name in ShieldLiveActivity/Assets.xcassets (not an SF Symbol). */
const SHIELD_LOGO_ASSET = "ShieldLogo";

type LiveActivityKit = {
  areActivitiesEnabled: () => Promise<boolean>;
  endAllLiveActivities: (opts?: { dismissalPolicy?: string }) => Promise<void>;
  endLiveActivity: (
    id: string,
    opts?: { dismissalPolicy?: string },
  ) => Promise<void>;
  isSupported: boolean;
  startLiveActivity: (opts: {
    attributes: { name: string; extra?: Record<string, string> };
    state: Record<string, unknown>;
  }) => Promise<{ id: string }>;
  updateLiveActivity: (
    id: string,
    opts: { state: Record<string, unknown> },
  ) => Promise<void>;
};

let kit: LiveActivityKit | null | undefined;
let kitProbeFailed = false;

/** True when the native Live Activity module is linked in this binary. */
function nativeLiveActivityLinked(): boolean {
  if (Platform.OS !== "ios") return false;
  try {
    const { TurboModuleRegistry } = require("react-native") as typeof import("react-native");
    const turbo = TurboModuleRegistry?.get?.("LiveActivityKit");
    if (turbo) return true;
  } catch {
    // ignore — fall through to legacy NativeModules check
  }
  return NativeModules.LiveActivityKit != null;
}

/** Lazily load the kit — never require the JS package unless native is present. */
function getKit(): LiveActivityKit | null {
  if (kit !== undefined) return kit;
  kit = null;
  if (kitProbeFailed || !nativeLiveActivityLinked()) return kit;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    kit = require("react-native-live-activity-kit") as LiveActivityKit;
  } catch (err) {
    kitProbeFailed = true;
    kit = null;
    console.warn(
      "[LiveActivity] Native kit unavailable — Live Activities disabled:",
      err,
    );
  }
  return kit;
}

export type ShiftLiveStatus =
  | "en_route"
  | "checked_in"
  | "on_break"
  | "outside_zone"
  | "checked_out";

export type ShiftLiveActivityInput = {
  shiftId: string;
  /** Shift / event name shown as the primary island title. */
  venueName: string;
  /** Where the shift is (site / venue / address). */
  siteLabel?: string | null;
  role?: string | null;
  status: ShiftLiveStatus;
  /** Scheduled end — drives the island countdown when provided. */
  scheduledEnd?: Date | string | null;
  /** 0–1 progress through the shift window, if known. */
  progress?: number | null;
};

function statusLabel(status: ShiftLiveStatus): string {
  switch (status) {
    case "en_route":
      return "En route";
    case "checked_in":
      return "On shift";
    case "on_break":
      return "On break";
    case "outside_zone":
      return "Outside zone";
    case "checked_out":
      return "Ended";
    default:
      return "On shift";
  }
}

function toEpochMs(value: Date | string | null | undefined): number | undefined {
  if (!value) return undefined;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

function buildState(input: ShiftLiveActivityInput) {
  const shiftName = (input.venueName || "Shift").trim() || "Shift";
  const location = (input.siteLabel || "").trim();
  const role = (input.role || "").trim();
  const label = statusLabel(input.status);
  const endMs = toEpochMs(input.scheduledEnd ?? null);

  const subtitleParts = [location, role].filter(
    (part) => part && part.toLowerCase() !== shiftName.toLowerCase(),
  );

  return {
    title: shiftName,
    subtitle: subtitleParts.join(" · ") || null,
    body: `Shield HQ · ${label}`,
    status: label,
    progress:
      input.progress != null && Number.isFinite(input.progress)
        ? Math.max(0, Math.min(1, input.progress))
        : undefined,
    date: endMs,
    imageName: SHIELD_LOGO_ASSET,
    tintColorHex: SHIELD_TINT,
    leading: undefined,
    trailing: label,
    extra: {
      shiftId: input.shiftId,
      brand: "Shield HQ",
    },
  };
}

export function isLiveActivitySupported(): boolean {
  try {
    const mod = getKit();
    return Platform.OS === "ios" && !!mod?.isSupported;
  } catch {
    return false;
  }
}

export async function isLiveActivityEnabled(): Promise<boolean> {
  try {
    const mod = getKit();
    if (!mod || Platform.OS !== "ios" || !mod.isSupported) return false;
    return await mod.areActivitiesEnabled();
  } catch {
    return false;
  }
}

async function readStoredId(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(ACTIVITY_ID_KEY);
  } catch {
    return null;
  }
}

async function writeStoredId(id: string | null): Promise<void> {
  try {
    if (id) await AsyncStorage.setItem(ACTIVITY_ID_KEY, id);
    else await AsyncStorage.removeItem(ACTIVITY_ID_KEY);
  } catch {
    // ignore
  }
}

/** Start (or replace) the shift Live Activity on Dynamic Island / Lock Screen. */
export async function startShiftLiveActivity(
  input: ShiftLiveActivityInput,
): Promise<string | null> {
  try {
    const mod = getKit();
    if (!mod || !(await isLiveActivityEnabled())) return null;

    const existing = await readStoredId();
    if (existing) {
      try {
        await mod.endLiveActivity(existing, { dismissalPolicy: "immediate" });
      } catch {
        // ignore
      }
    }

    const activity = await mod.startLiveActivity({
      attributes: {
        name: `shift:${input.shiftId}`,
        extra: { shiftId: input.shiftId },
      },
      state: buildState(input),
    });

    await writeStoredId(activity.id);
    console.log(`[LiveActivity] Started ${activity.id} for shift ${input.shiftId}`);
    return activity.id;
  } catch (err) {
    console.warn("[LiveActivity] start failed:", err);
    return null;
  }
}

/** Update the running shift Live Activity (status, progress, countdown). */
export async function updateShiftLiveActivity(
  input: ShiftLiveActivityInput,
): Promise<void> {
  try {
    const mod = getKit();
    if (!mod || !(await isLiveActivityEnabled())) return;
    const id = await readStoredId();
    if (!id) {
      await startShiftLiveActivity(input);
      return;
    }
    try {
      await mod.updateLiveActivity(id, { state: buildState(input) });
    } catch (err) {
      console.warn("[LiveActivity] update failed, restarting:", err);
      await writeStoredId(null);
      await startShiftLiveActivity(input);
    }
  } catch (err) {
    console.warn("[LiveActivity] update failed:", err);
  }
}

/** End the shift Live Activity (check-out / cancel). */
export async function endShiftLiveActivity(): Promise<void> {
  try {
    const mod = getKit();
    if (!mod || !isLiveActivitySupported()) return;
    const id = await readStoredId();
    if (id) {
      await mod.endLiveActivity(id, { dismissalPolicy: "immediate" });
    } else {
      await mod.endAllLiveActivities({ dismissalPolicy: "immediate" });
    }
  } catch (err) {
    console.warn("[LiveActivity] end failed:", err);
  } finally {
    await writeStoredId(null);
  }
}
