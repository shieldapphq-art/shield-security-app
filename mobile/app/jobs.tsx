import { Redirect } from "expo-router";

/**
 * Legacy job board. Explore is the canonical marketplace for GTM.
 * Kept as a redirect so old deep links don't dead-end.
 */
export default function LegacyJobsRedirect() {
  return <Redirect href="/(tabs)/explore" />;
}
