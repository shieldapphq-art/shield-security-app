import { create } from "zustand";

/**
 * Connectivity as observed from real requests, not from the OS radio.
 *
 * Venues are the worst case for this: the phone reports a healthy signal or a
 * joined wifi network while nothing actually reaches the internet. Asking the
 * OS would say "connected" and the user would still be staring at an empty
 * screen, so this tracks whether our own calls are getting through.
 *
 * A single failure flips it: at an event, one failed load is enough to warn
 * someone that what they're looking at may be stale.
 */
interface ConnectivityState {
  online: boolean;
  /** When we last failed to reach the server. */
  lastFailureAt: number | null;
  markOnline: () => void;
  markOffline: () => void;
}

export const useConnectivityStore = create<ConnectivityState>((set) => ({
  online: true,
  lastFailureAt: null,
  markOnline: () =>
    set((state) => (state.online ? state : { online: true, lastFailureAt: state.lastFailureAt })),
  markOffline: () => set({ online: false, lastFailureAt: Date.now() }),
}));

/** Network-level failures only — a 403 means we reached the server just fine. */
export function isReachabilityError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes("network request failed") ||
    msg.includes("could not reach") ||
    msg.includes("took too long") ||
    msg.includes("abort") ||
    msg.includes("timeout") ||
    msg.includes("failed to fetch")
  );
}

/**
 * Run a load and keep the connectivity flag honest.
 *
 * Rethrows so callers still decide what to show; this only records whether the
 * server was reachable.
 */
export async function tracked<T>(work: Promise<T>): Promise<T> {
  try {
    const result = await work;
    useConnectivityStore.getState().markOnline();
    return result;
  } catch (err) {
    if (isReachabilityError(err)) useConnectivityStore.getState().markOffline();
    throw err;
  }
}
