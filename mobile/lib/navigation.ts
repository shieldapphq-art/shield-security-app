/**
 * Back navigation that survives deep links.
 *
 * router.back() logs "The action 'GO_BACK' was not handled by any navigator"
 * whenever the current screen is the first in the stack. That is not an edge
 * case for us: tapping an SOS/shift push notification, opening a shared link,
 * or a Fast Refresh reload all land the user directly on a detail screen with
 * no history behind it. Replacing with a sensible parent keeps the back arrow
 * working in every case.
 */

import { router } from "expo-router";

export const AGENCY_HOME = "/(agency)/home";
export const AGENCY_TEAM = "/(agency)/team";
export const AGENCY_BOOKINGS = "/(agency)/bookings";
export const AGENCY_LIVE = "/(agency)/live";
export const AGENCY_SETTINGS = "/agency/settings";
export const AGENCY_BILLING = "/agency/billing";

export const VENUE_HOME = "/(venue)/home";
export const VENUE_BOOKINGS = "/(venue)/bookings";
export const VENUE_LIVE = "/(venue)/live";
export const VENUE_MISSION_CONTROL = "/(venue)/mission-control";
export const VENUE_MORE = "/(venue)/more";
export const VENUE_SETTINGS = "/venue-settings";
export const VENUE_SPEND = "/spend-dashboard";
export const VENUE_PREFERRED_STAFF = "/preferred-staff";
export const VENUE_FIND_STAFF = "/venue/find-staff";
export const VENUE_ATTENTION = "/venue/attention";

export function backOr(fallback: string) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}
