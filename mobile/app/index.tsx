import { Redirect } from "expo-router";
import { useAuthStore } from "../stores";

/**
 * Entry redirect. Waits for the auth store to resolve (it loads personnel /
 * venue / agency identity in the root layout), then sends agencies into their
 * dedicated shell and everyone else — guards, venues, guests — to Explore.
 */
export default function Index() {
  const { loaded, user, agencyId } = useAuthStore();

  // Hold on the (transparent) splash until we know who this is, so an agency
  // never flashes the guard feed before being redirected.
  if (!loaded) return null;

  if (user && agencyId) return <Redirect href="/(agency)/home" />;
  return <Redirect href="/(tabs)/explore" />;
}
