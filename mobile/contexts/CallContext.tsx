import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { Alert, Vibration, Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { getApiBaseUrl } from '../lib/api';
import { 
  signalingService, 
  type CallState, 
  type CallParticipant, 
  type CallData,
  formatCallDuration 
} from '../lib/calling';
import { 
  agoraService, 
  generateAgoraUid, 
  generateChannelName 
} from '../lib/agora';
import {
  startGroupCall,
  joinGroupCall as rpcJoinGroupCall,
  leaveGroupCall as rpcLeaveGroupCall,
  endGroupCall as rpcEndGroupCall,
  getLiveSession,
  getActiveParticipants,
  subscribeToVoiceRoom,
  voiceChannelName,
  type VoiceRole,
} from '../lib/groupCalls';

export interface GroupSession {
  sessionId: string;
  chatId: string;
  role: VoiceRole;
}

interface CallContextValue {
  // State
  callState: CallState;
  currentCall: CallData | null;
  remoteParticipant: CallParticipant | null;
  isMuted: boolean;
  isSpeakerOn: boolean;
  isIncomingCall: boolean;
  callDuration: number;
  isAgoraConnected: boolean;
  // Group voice room (Clubhouse-style)
  groupSession: GroupSession | null;
  groupSpeakingUids: Set<number>;
  
  // Actions
  initiateCall: (participant: CallParticipant, context?: { bookingId?: string; shiftId?: string }) => Promise<void>;
  answerCall: () => Promise<void>;
  rejectCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  // Group voice room actions
  startGroupRoom: (chatId: string) => Promise<void>;
  joinGroupRoom: (sessionId: string, chatId: string) => Promise<void>;
  reconcileGroupRole: (role: VoiceRole) => Promise<void>;
  leaveGroupRoom: () => Promise<void>;
  endGroupRoom: () => Promise<void>;
}

const CallContext = createContext<CallContextValue | null>(null);

export function CallProvider({ children }: { children: React.ReactNode }) {
  const [callState, setCallState] = useState<CallState>('idle');
  const [currentCall, setCurrentCall] = useState<CallData | null>(null);
  const [remoteParticipant, setRemoteParticipant] = useState<CallParticipant | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(false);
  const [isIncomingCall, setIsIncomingCall] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);
  const [isAgoraConnected, setIsAgoraConnected] = useState(false);
  const [isGroupVoiceSession, setIsGroupVoiceSession] = useState(false);
  const [groupSession, setGroupSession] = useState<GroupSession | null>(null);
  const [groupSpeakingUids, setGroupSpeakingUids] = useState<Set<number>>(new Set());
  
  const durationIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isGroupVoiceSessionRef = useRef(false);
  const groupSessionRef = useRef<GroupSession | null>(null);

  useEffect(() => {
    isGroupVoiceSessionRef.current = isGroupVoiceSession;
  }, [isGroupVoiceSession]);

  useEffect(() => {
    groupSessionRef.current = groupSession;
  }, [groupSession]);

  // Fetch Agora token from server. For a group voice room pass sessionId and the
  // server decides publisher vs subscriber from the participant row.
  const fetchAgoraToken = async (
    channelName: string,
    uid: number,
    sessionId?: string
  ): Promise<{ token: string; role: 'publisher' | 'subscriber' } | null> => {
    try {
      const apiUrl = getApiBaseUrl();
      const session = supabase ? (await supabase.auth.getSession()).data.session : null;
      const response = await fetch(`${apiUrl}/api/agora/token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({ channelName, uid, ...(sessionId ? { sessionId } : {}) }),
      });
      
      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Failed to fetch Agora token (${response.status}): ${errText}`);
      }
      
      const data = await response.json();
      return { token: data.token, role: data.role === 'subscriber' ? 'subscriber' : 'publisher' };
    } catch (error) {
      console.error('Error fetching Agora token:', error);
      return null;
    }
  };

  // Join Agora voice channel by channel name
  const joinAgoraChannelByName = async (channelName: string): Promise<boolean> => {
    if (!userId) return false;

    try {
      // Initialize Agora if needed
      const initialized = await agoraService.initialize();
      if (!initialized) {
        console.error('Failed to initialize Agora');
        return false;
      }

      // Set up Agora callbacks
      agoraService.setCallbacks({
        onJoinSuccess: (channel, uid) => {
          console.log('Agora: Joined channel successfully', channel, uid);
          setIsAgoraConnected(true);
        },
        onUserJoined: (uid) => {
          console.log('Agora: Remote user joined', uid);
          // Other user has joined - call is now truly connected
          setIsAgoraConnected(true);
        },
        onUserOffline: (uid) => {
          console.log('Agora: Remote user offline', uid);
          // For 1:1 calls, remote leaving ends the call.
          // For group calls, other users can leave/join without ending session.
          if (!isGroupVoiceSessionRef.current) {
            endCall();
          }
        },
        onError: (error) => {
          console.error('Agora error:', error);
          Alert.alert('Call Error', 'Voice connection failed');
        },
      });

      const agoraUid = generateAgoraUid(userId);

      // Get token from server
      const tok = await fetchAgoraToken(channelName, agoraUid);
      if (!tok?.token) {
        console.error('Failed to get Agora token');
        return false;
      }

      // Join the channel
      const joined = await agoraService.joinChannel(channelName, tok.token, agoraUid);
      return joined;
    } catch (error) {
      console.error('Error joining Agora channel:', error);
      return false;
    }
  };

  // Join Agora voice channel for 1:1 call
  const joinAgoraChannel = async (callId: string): Promise<boolean> => {
    setIsGroupVoiceSession(false);
    return joinAgoraChannelByName(generateChannelName(callId));
  };

  // Leave Agora channel
  const leaveAgoraChannel = async () => {
    try {
      await agoraService.leaveChannel();
      setIsAgoraConnected(false);
    } catch (error) {
      console.error('Error leaving Agora channel:', error);
    }
  };

  // Initialize signaling service
  useEffect(() => {
    if (!supabase) return;
    
    const init = async () => {
      // Try to get user, with retry for auth state
      let user = null;
      if (!supabase) return;
      const { data } = await supabase.auth.getUser();
      user = data?.user;
      
      // If no user, listen for auth state changes
      if (!user) {
        if (!supabase) return;
        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
          if (session?.user && !userId) {
            setUserId(session.user.id);
            await signalingService.initialize(session.user.id);
          }
        });
        return () => subscription.unsubscribe();
      }
      
      if (user) {
        setUserId(user.id);
        await signalingService.initialize(user.id);

        // Set up handlers
        signalingService.onIncomingCall = async (call, callerName) => {
          // Vibrate for incoming call
          if (Platform.OS !== 'web') {
            Vibration.vibrate([500, 500, 500], true);
          }

          // Get caller profile
          if (!supabase) return;
          const { data: profile } = await supabase
            .from('profile_cards')
            .select('display_name, avatar_url, role')
            .eq('id', call.callerUserId)
            .single();

          setCurrentCall(call);
          setRemoteParticipant({
            userId: call.callerUserId,
            name: callerName || 'Unknown',
            role: (call.callerRole as any) || 'personnel',
            avatarUrl: profile?.avatar_url || undefined,
          });
          setIsIncomingCall(true);
          setCallState('ringing');
        };

        signalingService.onCallAnswered = async () => {
          setCallState('connecting');
          
          // Join Agora channel for voice
          const callId = signalingService.getCurrentCallId();
          if (callId) {
            const joined = await joinAgoraChannel(callId);
            if (joined) {
              setCallState('connected');
              // Start duration timer
              durationIntervalRef.current = setInterval(() => {
                setCallDuration(prev => prev + 1);
              }, 1000);
            } else {
              Alert.alert('Error', 'Failed to establish voice connection');
              cleanup();
            }
          }
        };

        signalingService.onCallEnded = (reason) => {
          cleanup();
        };

        signalingService.onCallRejected = () => {
          cleanup();
          Alert.alert('Call Declined', 'The call was declined');
        };
      }
    };

    init();

    return () => {
      signalingService.cleanup();
      agoraService.destroy();
      cleanup();
    };
  }, []);

  const cleanup = useCallback(async () => {
    // Stop vibration
    if (Platform.OS !== 'web') {
      Vibration.cancel();
    }

    // Leave Agora channel
    await agoraService.leaveChannel();

    setCallState('idle');
    setCurrentCall(null);
    setRemoteParticipant(null);
    setIsIncomingCall(false);
    setCallDuration(0);
    setIsMuted(false);
    setIsSpeakerOn(false);
    setIsAgoraConnected(false);
    setIsGroupVoiceSession(false);
    setGroupSession(null);
    setGroupSpeakingUids(new Set());

    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current);
      durationIntervalRef.current = null;
    }
  }, []);

  const initiateCall = useCallback(async (
    participant: CallParticipant,
    context?: { bookingId?: string; shiftId?: string }
  ): Promise<void> => {
    if (!userId) {
      Alert.alert('Error', 'Please sign in to make calls');
      return;
    }

    try {
      setRemoteParticipant(participant);
      setIsIncomingCall(false);
      setCallState('calling');

      // Get caller's role
      if (!supabase) return;
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .single();

      const callerRole = profile?.role || 'personnel';

      const call = await signalingService.initiateCall(
        participant.userId,
        callerRole,
        participant.role,
        context
      );

      if (call) {
        setCurrentCall(call);
        
        // Pre-join Agora channel (caller joins first)
        const joined = await joinAgoraChannel(call.id);
        if (!joined) {
          console.warn('Failed to pre-join Agora channel');
        }
        
        // Set timeout for unanswered calls
        setTimeout(() => {
          if (callState === 'calling') {
            cleanup();
            Alert.alert('No Answer', 'The call was not answered');
          }
        }, 30000);
      } else {
        cleanup();
        Alert.alert('Error', 'Failed to initiate call');
      }
    } catch (error) {
      console.error('Failed to initiate call:', error);
      cleanup();
      Alert.alert('Error', 'Failed to initiate call');
    }
  }, [userId, callState, cleanup]);

  // Join the Agora media side of a voice room. Listeners join without a mic
  // track; the publish grant comes from the server-issued token.
  const joinGroupMedia = async (
    sessionId: string,
    chatId: string,
    role: VoiceRole
  ): Promise<boolean> => {
    if (!userId) return false;

    const initialized = await agoraService.initialize();
    if (!initialized) return false;

    const channelName = voiceChannelName(chatId);
    const agoraUid = generateAgoraUid(userId);

    agoraService.setCallbacks({
      onJoinSuccess: () => setIsAgoraConnected(true),
      onUserJoined: () => setIsAgoraConnected(true),
      onUserOffline: () => {
        // Others coming and going does not end a room.
      },
      onError: (error) => {
        console.error('Agora error:', error);
      },
      onVolumeIndication: (speakers) => {
        const meUid = generateAgoraUid(userId);
        const next = new Set<number>();
        for (const s of speakers) {
          if (s.volume > 5) next.add(s.uid === 0 ? meUid : s.uid);
        }
        setGroupSpeakingUids(next);
      },
      onTokenWillExpire: () => {
        void (async () => {
          const fresh = await fetchAgoraToken(channelName, agoraUid, sessionId);
          if (fresh?.token) agoraService.renewToken(fresh.token);
        })();
      },
    });

    const tok = await fetchAgoraToken(channelName, agoraUid, sessionId);
    if (!tok?.token) return false;

    const joined = await agoraService.joinChannel(channelName, tok.token, agoraUid, {
      publishAudio: tok.role === 'publisher',
    });

    // A voice room is a Clubhouse-style broadcast, not a phone call held to the
    // ear: route audio out of the loudspeaker so listeners actually hear it.
    if (joined) {
      agoraService.setSpeakerphone(true);
      setIsSpeakerOn(true);
    }

    return joined;
  };

  const startGroupRoom = useCallback(async (chatId: string): Promise<void> => {
    if (!userId || !supabase) {
      Alert.alert('Error', 'Please sign in to start a voice room');
      return;
    }
    if (callState !== 'idle') {
      Alert.alert('Call in Progress', 'End your current call first.');
      return;
    }
    try {
      const { sessionId, error } = await startGroupCall(supabase, chatId);
      if (error || !sessionId) {
        Alert.alert('Error', error || 'Could not start the voice room');
        return;
      }
      setIsIncomingCall(false);
      setIsGroupVoiceSession(true);
      setRemoteParticipant({ userId: `group:${chatId}`, name: 'Voice room', role: 'personnel' });
      setCallState('connecting');
      const joined = await joinGroupMedia(sessionId, chatId, 'host');
      if (!joined) {
        Alert.alert('Error', 'Failed to connect to the voice room');
        await cleanup();
        return;
      }
      setGroupSession({ sessionId, chatId, role: 'host' });
      setCallState('connected');
      durationIntervalRef.current = setInterval(() => setCallDuration((p) => p + 1), 1000);
    } catch (e) {
      console.error('Failed to start group room:', e);
      await cleanup();
      Alert.alert('Error', 'Failed to start the voice room');
    }
  }, [userId, callState, cleanup]);

  const joinGroupRoom = useCallback(async (
    sessionId: string,
    chatId: string
  ): Promise<void> => {
    if (!userId || !supabase) {
      Alert.alert('Error', 'Please sign in to join voice');
      return;
    }
    if (callState !== 'idle') {
      Alert.alert('Call in Progress', 'End your current call first.');
      return;
    }
    try {
      const { role, error } = await rpcJoinGroupCall(supabase, sessionId);
      if (error || !role) {
        Alert.alert('Error', error || 'Could not join the voice room');
        return;
      }
      setIsIncomingCall(false);
      setIsGroupVoiceSession(true);
      setRemoteParticipant({ userId: `group:${chatId}`, name: 'Voice room', role: 'personnel' });
      setCallState('connecting');
      const joined = await joinGroupMedia(sessionId, chatId, role);
      if (!joined) {
        Alert.alert('Error', 'Failed to connect to the voice room');
        await cleanup();
        return;
      }
      setGroupSession({ sessionId, chatId, role });
      setCallState('connected');
      durationIntervalRef.current = setInterval(() => setCallDuration((p) => p + 1), 1000);
    } catch (e) {
      console.error('Failed to join group room:', e);
      await cleanup();
      Alert.alert('Error', 'Failed to join the voice room');
    }
  }, [userId, callState, cleanup]);

  // Match Agora publish state to a new role after the host promotes/demotes us.
  const reconcileGroupRole = useCallback(async (role: VoiceRole): Promise<void> => {
    const gs = groupSessionRef.current;
    if (!gs || gs.role === role || !userId) return;
    const shouldPublish = role !== 'listener';
    if (shouldPublish) {
      const tok = await fetchAgoraToken(
        voiceChannelName(gs.chatId),
        generateAgoraUid(userId),
        gs.sessionId,
      );
      if (tok?.token) {
        agoraService.renewToken(tok.token);
        agoraService.setPublishAudio(true);
        agoraService.setMuted(isMuted);
      }
    } else {
      agoraService.setPublishAudio(false);
    }
    setGroupSession({ ...gs, role });
  }, [userId, isMuted]);

  const leaveGroupRoom = useCallback(async (): Promise<void> => {
    const gs = groupSessionRef.current;
    if (gs && supabase) {
      // A host leaving ends the room for everyone (Clubhouse-style), so it never
      // lingers "live" with nobody hosting.
      if (gs.role === 'host') await rpcEndGroupCall(supabase, gs.sessionId);
      else await rpcLeaveGroupCall(supabase, gs.sessionId);
    }
    await cleanup();
  }, [cleanup]);

  // Global watch of the joined voice room. Works even when the room UI isn't on
  // screen (the mini-bar is global). Realtime is the fast path; a short poll is
  // the backstop because session-table realtime can be flaky — this is what
  // makes the bar disappear for a guard the moment the host ends the room.
  useEffect(() => {
    if (!groupSession || !supabase) return;
    // Capture the non-null client — narrowing doesn't survive into closures.
    const sb = supabase;
    const chatId = groupSession.chatId;
    let cancelled = false;

    const check = async () => {
      const live = await getLiveSession(sb, chatId);
      if (cancelled) return;
      if (!live) {
        await cleanup();
        return;
      }
      if (userId) {
        const rows = await getActiveParticipants(sb, live.id);
        const mine = rows.find((p) => p.user_id === userId);
        if (mine && mine.role !== groupSessionRef.current?.role) {
          await reconcileGroupRole(mine.role);
        }
      }
    };

    const unsub = subscribeToVoiceRoom(sb, chatId, () => void check());
    const interval = setInterval(() => void check(), 12000);
    void check();

    return () => {
      cancelled = true;
      unsub();
      clearInterval(interval);
    };
  }, [groupSession?.chatId, userId, cleanup, reconcileGroupRole]);

  const endGroupRoom = useCallback(async (): Promise<void> => {
    const gs = groupSessionRef.current;
    if (gs && supabase) await rpcEndGroupCall(supabase, gs.sessionId);
    await cleanup();
  }, [cleanup]);

  const answerCall = useCallback(async (): Promise<void> => {
    if (!currentCall) return;

    try {
      // Stop vibration
      if (Platform.OS !== 'web') {
        Vibration.cancel();
      }

      setIsIncomingCall(false);
      setCallState('connecting');

      // Join Agora channel for voice
      const joined = await joinAgoraChannel(currentCall.id);
      if (!joined) {
        Alert.alert('Error', 'Failed to establish voice connection');
        cleanup();
        return;
      }

      await signalingService.answerCall(currentCall.id);
      setCallState('connected');

      // Start duration timer
      durationIntervalRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1);
      }, 1000);
    } catch (error) {
      console.error('Failed to answer call:', error);
      cleanup();
    }
  }, [currentCall, cleanup]);

  const rejectCall = useCallback(async (): Promise<void> => {
    if (!currentCall) return;

    try {
      await signalingService.rejectCall(currentCall.id);
      cleanup();
    } catch (error) {
      console.error('Failed to reject call:', error);
      cleanup();
    }
  }, [currentCall, cleanup]);

  const endCall = useCallback(async (): Promise<void> => {
    try {
      await signalingService.endCall('user_ended');
      cleanup();
    } catch (error) {
      console.error('Failed to end call:', error);
      cleanup();
    }
  }, [cleanup]);

  const toggleMute = useCallback(() => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    // Actually mute/unmute the audio via Agora
    agoraService.setMuted(newMuted);
  }, [isMuted]);

  const toggleSpeaker = useCallback(() => {
    const newSpeaker = !isSpeakerOn;
    setIsSpeakerOn(newSpeaker);
    // Toggle speakerphone via Agora
    agoraService.setSpeakerphone(newSpeaker);
  }, [isSpeakerOn]);

  const value: CallContextValue = {
    callState,
    currentCall,
    remoteParticipant,
    isMuted,
    isSpeakerOn,
    isIncomingCall,
    callDuration,
    isAgoraConnected,
    groupSession,
    groupSpeakingUids,
    initiateCall,
    answerCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleSpeaker,
    startGroupRoom,
    joinGroupRoom,
    reconcileGroupRole,
    leaveGroupRoom,
    endGroupRoom,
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

export { formatCallDuration };
