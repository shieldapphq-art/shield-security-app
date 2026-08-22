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

export function backOr(fallback: string) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as never);
}
