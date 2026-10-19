import { useAuthStore } from "../stores";

/**
 * Resolve the signed-in venue from the auth store.
 *
 * `ready` is false until the store has finished its initial load, so screens
 * can show a spinner instead of briefly deciding the user is not a venue.
 */
export function useVenueId(): {
  venueId: string | null;
  venueName: string | null;
  userId: string | null;
  ready: boolean;
} {
  const { loaded, user, venueId, venueInfo } = useAuthStore();
  return {
    venueId,
    venueName: venueInfo?.name ?? null,
    userId: user?.id ?? null,
    ready: loaded,
  };
}
