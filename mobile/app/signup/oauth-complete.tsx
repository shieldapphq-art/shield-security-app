import { Redirect } from "expo-router";

/**
 * Legacy route. Role + profile completion now happens on the normal signup
 * paths (`/signup` → `/signup/venue|personnel|agency`). Those screens detect
 * an existing OAuth session and skip email/password creation.
 */
export default function OAuthCompleteRedirect() {
  return <Redirect href="/signup" />;
}
