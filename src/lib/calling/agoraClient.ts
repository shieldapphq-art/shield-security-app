/**
 * Browser Agora client wrapper — the web side of the single audio stack shared
 * with the mobile app. Loaded lazily so the SDK (which touches window) never
 * runs during SSR.
 *
 * A listener simply never publishes a microphone track and holds a subscriber
 * token, so even a tampered client cannot be heard. Promotion swaps in a
 * publisher token and starts the mic; demotion stops it again.
 */

import type {
  IAgoraRTCClient,
  IMicrophoneAudioTrack,
  IAgoraRTCRemoteUser,
} from "agora-rtc-sdk-ng";
import type { SupabaseClient } from "@supabase/supabase-js";

type AgoraModule = typeof import("agora-rtc-sdk-ng")["default"];

/** 1:1 call channel — identical to the mobile convention so both carry audio. */
export function callChannelName(callId: string): string {
  return `shield_call_${callId}`;
}

let agoraRtc: AgoraModule | null = null;
async function loadAgora(): Promise<AgoraModule> {
  if (!agoraRtc) {
    const mod = await import("agora-rtc-sdk-ng");
    agoraRtc = mod.default;
    agoraRtc.setLogLevel(3); // warnings and errors only
  }
  return agoraRtc;
}

export interface AgoraTokenResponse {
  token: string;
  appId: string;
  channelName: string;
  uid: number;
  role: "publisher" | "subscriber";
  expiresAt: number;
}

/**
 * Mint a token from our server. For a voice room, pass sessionId and the server
 * decides publisher vs subscriber from the participant row (the requested role
 * is ignored). For 1:1 calls, pass an explicit role.
 */
export async function fetchAgoraToken(
  supabase: SupabaseClient<any>,
  params: { channelName: string; uid: number; role?: "publisher" | "subscriber"; sessionId?: string },
): Promise<AgoraTokenResponse> {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;

  const res = await fetch("/api/agora/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Token request failed (${res.status})`);
  }
  return res.json();
}

export class AgoraVoiceClient {
  private client: IAgoraRTCClient | null = null;
  private micTrack: IMicrophoneAudioTrack | null = null;
  private joined = false;

  /** Called with the set of remote uids currently talking (for UI indicators). */
  onSpeaking?: (uids: number[]) => void;

  /**
   * Called when the current token is about to (or did) expire. Must resolve to a
   * fresh token for the same channel/uid/role, which we renew in place so a long
   * room never drops audio at the ~1h token boundary. Return null to skip.
   */
  onTokenWillExpire?: () => Promise<string | null>;

  async join(opts: {
    appId: string;
    channel: string;
    token: string;
    uid: number;
    canPublish: boolean;
  }): Promise<void> {
    const AgoraRTC = await loadAgora();
    if (!this.client) {
      this.client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
      this.wireEvents();
    }

    await this.client.join(opts.appId, opts.channel, opts.token, opts.uid);
    this.joined = true;
    this.client.enableAudioVolumeIndicator();

    if (opts.canPublish) {
      await this.startMic();
    }
  }

  private async handleTokenRenewal(): Promise<void> {
    if (!this.client || !this.onTokenWillExpire) return;
    try {
      const fresh = await this.onTokenWillExpire();
      if (fresh) await this.client.renewToken(fresh);
    } catch (err) {
      console.error("Agora token renewal failed:", err);
    }
  }

  private wireEvents(): void {
    if (!this.client) return;

    this.client.on("user-published", async (user: IAgoraRTCRemoteUser, mediaType) => {
      if (mediaType !== "audio" || !this.client) return;
      await this.client.subscribe(user, mediaType);
      user.audioTrack?.play();
    });

    this.client.on("volume-indicator", (volumes) => {
      const speaking = volumes
        .filter((v) => v.level > 5)
        .map((v) => Number(v.uid))
        .filter((uid) => Number.isFinite(uid));
      this.onSpeaking?.(speaking);
    });

    // Renew before expiry, and also if we somehow crossed the boundary.
    this.client.on("token-privilege-will-expire", () => void this.handleTokenRenewal());
    this.client.on("token-privilege-did-expire", () => void this.handleTokenRenewal());
  }

  private async startMic(): Promise<void> {
    const AgoraRTC = await loadAgora();
    if (!this.client || this.micTrack) return;
    this.micTrack = await AgoraRTC.createMicrophoneAudioTrack();
    await this.client.publish([this.micTrack]);
  }

  private async stopMic(): Promise<void> {
    if (!this.client || !this.micTrack) return;
    await this.client.unpublish([this.micTrack]);
    this.micTrack.close();
    this.micTrack = null;
  }

  /**
   * Switch publish capability at runtime (promote/demote). A publisher token is
   * required to actually publish, so the caller passes the freshly minted token.
   */
  async setCanPublish(canPublish: boolean, token: string): Promise<void> {
    if (!this.client || !this.joined) return;
    await this.client.renewToken(token);
    if (canPublish) {
      await this.startMic();
    } else {
      await this.stopMic();
    }
  }

  setMuted(muted: boolean): void {
    void this.micTrack?.setMuted(muted);
  }

  isPublishing(): boolean {
    return this.micTrack !== null;
  }

  async leave(): Promise<void> {
    await this.stopMic();
    if (this.client && this.joined) {
      await this.client.leave();
    }
    this.client?.removeAllListeners();
    this.client = null;
    this.joined = false;
  }
}
