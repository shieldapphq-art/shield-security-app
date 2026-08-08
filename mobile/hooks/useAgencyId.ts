import { useAuthStore } from "../stores";

/**
 * Resolve the signed-in agency from the auth store.
 *
 * `ready` is false until the store has finished its initial load, so screens
 * can show a spinner instead of briefly deciding the user is not an agency.
 */
export function useAgencyId(): {
  agencyId: string | null;
  agencyName: string | null;
  userId: string | null;
  ready: boolean;
} {
  const { loaded, user, agencyId, agencyInfo } = useAuthStore();
  return {
    agencyId,
    agencyName: agencyInfo?.name ?? null,
    userId: user?.id ?? null,
    ready: loaded,
  };
}
