"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useSupabase } from '@/hooks/useSupabase';
import { useUser } from '@/hooks/useSupabase';
import type { CallState } from '@/lib/calling/call-service';
import { SignalingService } from '@/lib/calling/signaling';
import { AgoraVoiceClient, fetchAgoraToken, callChannelName } from '@/lib/calling/agoraClient';
import { agoraUidFromUserId } from '@/lib/db/groupCalls';
import type { Call, UserRole } from '@/lib/database.types';

// SDP is unused now that media runs on Agora, but the signaling layer still
// expects an offer/answer payload to trigger ring/accept on the other side.
const AGORA_SIGNAL_PLACEHOLDER = { type: 'agora' } as unknown as RTCSessionDescriptionInit;

interface CallParticipant {
  userId: string;
  name: string;
  role: UserRole;
  avatarUrl?: string;
}

interface CallContextValue {
  // State
  callState: CallState;
  currentCall: Call | null;
  remoteParticipant: CallParticipant | null;
  isMuted: boolean;
  isIncomingCall: boolean;
  callDuration: number;
  
  // Actions
  initiateCall: (participant: CallParticipant, context?: { bookingId?: string; shiftId?: string }) => Promise<void>;
  answerCall: () => Promise<void>;
  rejectCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  
  // Permission
  hasAudioPermission: boolean;
  requestAudioPermission: () => Promise<boolean>;
}

const CallContext = createContext<CallContextValue | null>(null);

export function CallProvider({ children }: { children: React.ReactNode }) {
  const supabase = useSupabase();
  const { user } = useUser();
  
  // State
  const [callState, setCallState] = useState<CallState>('idle');
  const [currentCall, setCurrentCall] = useState<Call | null>(null);
  const [remoteParticipant, setRemoteParticipant] = useState<CallParticipant | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isIncomingCall, setIsIncomingCall] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [hasAudioPermission, setHasAudioPermission] = useState(false);
  
  // Refs
  const agoraRef = useRef<AgoraVoiceClient | null>(null);
  const signalingRef = useRef<SignalingService | null>(null);
  const durationIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const ringtoneRef = useRef<HTMLAudioElement | null>(null);

  // Join the Agora media channel for a 1:1 call. Both parties publish (it is a
  // two-way call), so both request a publisher token. This is the same channel
  // the mobile app joins, which is what finally makes web↔mobile audio work.
  const joinCallMedia = useCallback(async (callId: string): Promise<boolean> => {
    if (!user) return false;
    try {
      const uid = agoraUidFromUserId(user.id);
      const tok = await fetchAgoraToken(supabase, {
        channelName: callChannelName(callId),
        uid,
        role: 'publisher',
      });
      const client = new AgoraVoiceClient();
      await client.join({
        appId: tok.appId,
        channel: tok.channelName,
        token: tok.token,
        uid,
        canPublish: true,
      });
      agoraRef.current = client;
      return true;
    } catch (error) {
      console.error('Failed to join call media:', error);
      return false;
    }
  }, [user, supabase]);

  const startDurationTimer = () => {
    if (durationIntervalRef.current) clearInterval(durationIntervalRef.current);
    durationIntervalRef.current = setInterval(() => setCallDuration((prev) => prev + 1), 1000);
  };

  // Initialize signaling
  useEffect(() => {
    if (!user) return;

    signalingRef.current = new SignalingService(supabase, user.id);

    // Set up signaling handlers. Media is Agora; signals only carry
    // ring/accept/decline/hangup now (SDP/ICE payloads are ignored).
    signalingRef.current.setHandlers({
      onIncomingCall: async (call) => {
        // Fetch caller info
        const { data: profile } = await supabase
          .from('profile_cards')
          .select('display_name, avatar_url, role')
          .eq('id', call.caller_user_id)
          .single();

        setCurrentCall(call);
        setRemoteParticipant({
          userId: call.caller_user_id,
          name: profile?.display_name || 'Unknown',
          role: (call.caller_role as UserRole) || 'personnel',
          avatarUrl: profile?.avatar_url || undefined,
        });
        setIsIncomingCall(true);
        setCallState('ringing');
        playRingtone();
      },
      onCallAnswered: async () => {
        // Caller side: the callee picked up and has joined the channel.
        stopRingtone();
        setCallState('connected');
        startDurationTimer();
      },
      onCallEnded: () => {
        cleanup();
      },
      onCallRejected: () => {
        cleanup();
      },
    });

    // Subscribe to signals
    signalingRef.current.subscribe();

    return () => {
      signalingRef.current?.unsubscribe();
      cleanup();
    };
  }, [user, supabase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ringtone functions
  const playRingtone = () => {
    if (typeof window !== 'undefined') {
      ringtoneRef.current = new Audio('/sounds/ringtone.mp3');
      ringtoneRef.current.loop = true;
      ringtoneRef.current.play().catch(() => {
        // Autoplay might be blocked
        console.log('Ringtone autoplay blocked');
      });
    }
  };

  const stopRingtone = () => {
    if (ringtoneRef.current) {
      ringtoneRef.current.pause();
      ringtoneRef.current = null;
    }
  };

  // Cleanup function
  const cleanup = useCallback(() => {
    setCallState('idle');
    setCurrentCall(null);
    setRemoteParticipant(null);
    setIsIncomingCall(false);
    setCallDuration(0);
    setIsMuted(false);
    stopRingtone();
    
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }
    
    void agoraRef.current?.leave();
    agoraRef.current = null;
  }, []);

  // Request audio permission
  const requestAudioPermission = useCallback(async (): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setHasAudioPermission(true);
      return true;
    } catch (error) {
      console.error('Failed to get audio permission:', error);
      setHasAudioPermission(false);
      return false;
    }
  }, []);

  // Initiate call
  const initiateCall = useCallback(async (
    participant: CallParticipant,
    context?: { bookingId?: string; shiftId?: string }
  ): Promise<void> => {
    if (!user || !signalingRef.current) return;

    try {
      setRemoteParticipant(participant);
      setIsIncomingCall(false);
      setCallState('calling');

      // Get user's role
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();

      const callerRole = (profile?.role as UserRole) || 'personnel';

      // Create the call record and ring the other side. SDP is no longer used;
      // the placeholder just triggers their incoming-call handler.
      const call = await signalingRef.current.initiateCall(
        participant.userId,
        callerRole,
        participant.role,
        AGORA_SIGNAL_PLACEHOLDER,
        context
      );

      if (!call) {
        throw new Error('Failed to create call');
      }
      setCurrentCall(call);

      // Caller pre-joins the Agora channel so audio flows the moment the
      // callee answers.
      const joined = await joinCallMedia(call.id);
      if (!joined) {
        throw new Error('Failed to join voice channel');
      }

      // Play outgoing ringtone
      playRingtone();

      // Set timeout for unanswered calls (30 seconds)
      setTimeout(() => {
        if (callState === 'calling' || callState === 'ringing') {
          signalingRef.current?.markMissed(call.id);
          cleanup();
        }
      }, 30000);
    } catch (error) {
      console.error('Failed to initiate call:', error);
      cleanup();
    }
  }, [user, supabase, callState, cleanup, joinCallMedia]);

  // Answer call
  const answerCall = useCallback(async (): Promise<void> => {
    if (!currentCall || !signalingRef.current) return;

    try {
      stopRingtone();
      setIsIncomingCall(false);
      setCallState('connecting');

      // Join the Agora channel, then tell the caller we picked up.
      const joined = await joinCallMedia(currentCall.id);
      if (!joined) {
        throw new Error('Failed to join voice channel');
      }

      await signalingRef.current.answerCall(currentCall.id, AGORA_SIGNAL_PLACEHOLDER);
      setCallState('connected');
      startDurationTimer();
    } catch (error) {
      console.error('Failed to answer call:', error);
      cleanup();
    }
  }, [currentCall, cleanup, joinCallMedia]);

  // Reject call
  const rejectCall = useCallback(async (): Promise<void> => {
    if (!currentCall || !signalingRef.current) return;

    try {
      await signalingRef.current.rejectCall(currentCall.id);
      cleanup();
    } catch (error) {
      console.error('Failed to reject call:', error);
      cleanup();
    }
  }, [currentCall, cleanup]);

  // End call
  const endCall = useCallback(async (): Promise<void> => {
    try {
      await signalingRef.current?.endCall('user_ended');
      cleanup();
    } catch (error) {
      console.error('Failed to end call:', error);
      cleanup();
    }
  }, [cleanup]);

  // Toggle mute
  const toggleMute = useCallback(() => {
    const newMuted = !isMuted;
    agoraRef.current?.setMuted(newMuted);
    setIsMuted(newMuted);
  }, [isMuted]);

  const value: CallContextValue = {
    callState,
    currentCall,
    remoteParticipant,
    isMuted,
    isIncomingCall,
    callDuration,
    initiateCall,
    answerCall,
    rejectCall,
    endCall,
    toggleMute,
    hasAudioPermission,
    requestAudioPermission,
  };

  return (
    <CallContext.Provider value={value}>
      {children}
    </CallContext.Provider>
  );
}

export function useCall(): CallContextValue {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return context;
}

// Format call duration as MM:SS
export function formatCallDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}
