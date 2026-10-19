import { Redirect } from "expo-router";

/** Legacy shift_posts board. Explore is the canonical marketplace. */
export default function LegacyMarketplaceRedirect() {
  return <Redirect href="/(tabs)/explore" />;
}
