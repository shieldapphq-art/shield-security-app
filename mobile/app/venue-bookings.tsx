import { Redirect } from "expo-router";

/**
 * Legacy route. The canonical venue bookings list now lives in the venue tab
 * shell at /(venue)/bookings. Kept as a redirect so old deep links / cached
 * navigation don't dead-end.
 */
export default function LegacyVenueBookingsRedirect() {
  return <Redirect href="/(venue)/bookings" />;
}
