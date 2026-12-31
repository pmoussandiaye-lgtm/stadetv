import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildCastWebSocketUrl,
  canCaptureVideoStream,
  classifyCastMediaUrl,
  normalizeCastCode,
  resolveCastApiUrl,
  type CastMediaPayload,
} from '../utils/castHelpers';

export type CastRole = 'idle' | 'tv' | 'phone';
export type CastConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type CastRemoteCommandType =
  | 'play'
  | 'pause'
  | 'toggle'
  | 'seek'
  | 'seekBy'
  | 'volume'
  | 'mute'
  | 'stop'
  | 'fullscreen';

export interface CastRemoteCommandEvent {
  seq: number;
  command: CastRemoteCommandType;
  value?: number | boolean;
}

export interface TvPlaybackReport {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  stopped?: boolean;
  error?: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

const TV_CODE_SESSION_KEY = 'xalam_cast_tv_room_code_v1';
const TV_TOKEN_SESSION_KEY = 'xalam_cast_tv_room_token_v1';

function readTvToken(): string | undefined {
  try {
    return sessionStorage.getItem(TV_TOKEN_SESSION_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export interface UseXalamCastReturn {
  role: CastRole;
  connectionStatus: CastConnectionStatus;
  roomCode: string;
  tvName: string;
  tvOnline: boolean;
  phoneCount: number;
  errorMessage: string;
  activeMedia: CastMediaPayload | null;
  lastCommand: CastRemoteCommandEvent | null;
  incomingRemoteStream: MediaStream | null;
  webrtcStatus: 'idle' | 'connecting' | 'connected' | 'failed';
  /** The TV could not read the last video */
  tvPlaybackError: boolean;
  startTvReceiver: (customTvName?: string) => void;
  stopTvReceiver: () => void;
  connectToTv: (code: string, phoneName?: string) => void;
  disconnectFromTv: () => void;
  castMediaUrl: (
    rawUrl: string,
    opts?: { title?: string; subtitle?: string; poster?: string; currentTime?: number }
  ) => { ok: boolean; error?: string };
  castDirectMedia: (payload: CastMediaPayload) => boolean;
  /** Sends a video of this phone, whatever its size: the TV reads it from here piece by piece */
  castPhoneFile: (file: File) => boolean;
  /** Fallback for formats the TV cannot read: films what the phone itself plays */
  castLiveCapture: (file: File, videoEl: HTMLVideoElement) => Promise<boolean>;
  sendRemoteCommand: (command: CastRemoteCommandType, value?: number | boolean) => void;
  reportTvState: (state: TvPlaybackReport) => void;
  clearError: () => void;
}

export function useXalamCast(): UseXalamCastReturn {
  const [role, setRole] = useState<CastRole>('idle');
  const castClientIdRef = useRef('');
  const [connectionStatus, setConnectionStatus] = useState<CastConnectionStatus>('disconnected');
  const [roomCode, setRoomCode] = useState<string>('');
  const [tvName, setTvName] = useState<string>('Ma TV Xalam Pro');
  const [tvOnline, setTvOnline] = useState<boolean>(false);
  const [phoneCount, setPhoneCount] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [activeMedia, setActiveMedia] = useState<CastMediaPayload | null>(null);
  const [lastCommand, setLastCommand] = useState<CastRemoteCommandEvent | null>(null);
  const [incomingRemoteStream, setIncomingRemoteStream] = useState<MediaStream | null>(null);
  const [webrtcStatus, setWebrtcStatus] = useState<'idle' | 'connecting' | 'connected' | 'failed'>('idle');
  const [tvPlaybackError, setTvPlaybackError] = useState(false);
  const sharedFileRef = useRef<{ file: File; streamId: string; key: string } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const desiredRoleRef = useRef<CastRole>('idle');
  const desiredCodeRef = useRef<string>('');
  const desiredNameRef = useRef<string>('');
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const commandSeqRef = useRef<number>(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const remoteClientIdRef = useRef<string>('');
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  const cleanupPeerConnection = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore cleanup errors
      }
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    setIncomingRemoteStream(null);
    setWebrtcStatus('idle');
  }, []);

  const sendWsMessage = useCallback((payload: Record<string, unknown>): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleIncomingWebRtcSignal = useCallback(
    async (fromClientId: string, signal: Record<string, unknown>) => {
      if (typeof RTCPeerConnection === 'undefined') return;
      const currentRole = desiredRoleRef.current;

      if (currentRole === 'tv') {
        if (signal.kind === 'offer' && signal.sdp) {
          cleanupPeerConnection();
          remoteClientIdRef.current = fromClientId;
          setWebrtcStatus('connecting');

          const pc = new RTCPeerConnection(RTC_CONFIG);
          pcRef.current = pc;

          const stream = new MediaStream();
          pc.ontrack = (event) => {
            if (event.streams && event.streams[0]) {
              setIncomingRemoteStream(event.streams[0]);
            } else {
              stream.addTrack(event.track);
              setIncomingRemoteStream(stream);
            }
          };

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              sendWsMessage({
                type: 'webrtc:signal',
                targetClientId: fromClientId,
                signal: { kind: 'ice', candidate: event.candidate.toJSON() },
              });
            }
          };

          pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'connected') setWebrtcStatus('connected');
            else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
              setWebrtcStatus('failed');
            }
          };

          try {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit));
            for (const cand of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current = [];

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWsMessage({
              type: 'webrtc:signal',
              targetClientId: fromClientId,
              signal: { kind: 'answer', sdp: pc.localDescription },
            });
          } catch {
            setWebrtcStatus('failed');
          }
          return;
        }

        if (signal.kind === 'ice' && signal.candidate) {
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate as RTCIceCandidateInit)).catch(() => {});
          } else {
            pendingIceRef.current.push(signal.candidate as RTCIceCandidateInit);
          }
          return;
        }

        if (signal.kind === 'bye') {
          cleanupPeerConnection();
        }
        return;
      }

      if (currentRole === 'phone') {
        const pc = pcRef.current;
        if (!pc) return;
        if (signal.kind === 'answer' && signal.sdp) {
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp as RTCSessionDescriptionInit));
            for (const cand of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current = [];
          } catch {
            setWebrtcStatus('failed');
          }
        } else if (signal.kind === 'ice' && signal.candidate) {
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(signal.candidate as RTCIceCandidateInit)).catch(() => {});
          } else {
            pendingIceRef.current.push(signal.candidate as RTCIceCandidateInit);
          }
        }
      }
    },
    [cleanupPeerConnection, sendWsMessage]
  );

  const closeSocketOnly = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
  }, []);

  const openCastSocket = useCallback(
    (targetRole: 'tv' | 'phone', targetCode: string, deviceName: string) => {
      closeSocketOnly();
      desiredRoleRef.current = targetRole;
      desiredCodeRef.current = targetCode;
      desiredNameRef.current = deviceName;
      setRole(targetRole);
      setConnectionStatus('connecting');
      setErrorMessage('');

      const wsUrl = buildCastWebSocketUrl();
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setConnectionStatus('error');
        setErrorMessage('Connexion temps réel Xalam Cast indisponible sur ce navigateur.');
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        reconnectAttemptsRef.current = 0;
        if (targetRole === 'tv') {
          safeSend(ws, {
            type: 'tv:register',
            code: targetCode || undefined,
            tvToken: readTvToken(),
            tvName: deviceName || 'Ma TV Xalam Pro',
          });
        } else {
          safeSend(ws, {
            type: 'phone:join',
            code: targetCode,
            phoneName: deviceName || 'Téléphone',
          });
        }
        pingTimerRef.current = window.setInterval(() => {
          safeSend(ws, { type: 'ping' });
        }, 20000);
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';
        if (type === 'room:ready') {
          const code = typeof msg.code === 'string' ? msg.code : '';
          desiredCodeRef.current = code;
          try {
            sessionStorage.setItem(TV_CODE_SESSION_KEY, code);
            if (typeof msg.tvToken === 'string') sessionStorage.setItem(TV_TOKEN_SESSION_KEY, msg.tvToken);
          } catch {
            // Ignore storage errors
          }
          setRoomCode(code);
          setTvName(typeof msg.tvName === 'string' ? msg.tvName : 'Ma TV Xalam Pro');
          setTvOnline(true);
          setPhoneCount(typeof msg.phoneCount === 'number' ? msg.phoneCount : 0);
          setActiveMedia((msg.activeMedia as CastMediaPayload | null) || null);
          setConnectionStatus('connected');
          setErrorMessage('');
          return;
        }

        if (type === 'room:joined') {
          castClientIdRef.current = typeof msg.clientId === 'string' ? msg.clientId : '';
          const code = typeof msg.code === 'string' ? msg.code : targetCode;
          desiredCodeRef.current = code;
          setRoomCode(code);
          setTvName(typeof msg.tvName === 'string' ? msg.tvName : 'Ma TV Xalam Pro');
          setTvOnline(Boolean(msg.tvOnline));
          setPhoneCount(typeof msg.phoneCount === 'number' ? msg.phoneCount : 1);
          setActiveMedia((msg.activeMedia as CastMediaPayload | null) || null);
          setConnectionStatus('connected');
          setErrorMessage('');
          // Back after a network cut: the TV goes on reading the same video
          if (sharedFileRef.current?.streamId) {
            safeSend(ws, { type: 'stream:resume', streamId: sharedFileRef.current.streamId, key: sharedFileRef.current.key });
          }
          return;
        }

        if (type === 'stream:ready' && sharedFileRef.current) {
          sharedFileRef.current.streamId = String(msg.streamId || '');
          sharedFileRef.current.key = String(msg.key || '');
          return;
        }

        if (type === 'stream:piece') {
          const shared = sharedFileRef.current;
          if (!shared || (shared.streamId && shared.streamId !== msg.streamId)) return;
          void sendFilePiece(shared.file, String(msg.streamId), String(msg.reqId), Number(msg.start), Number(msg.end), () => castClientIdRef.current);
          return;
        }

        if (type === 'room:presence') {
          if (typeof msg.phoneCount === 'number') setPhoneCount(msg.phoneCount);
          if (typeof msg.tvOnline === 'boolean') setTvOnline(msg.tvOnline);
          if (typeof msg.tvName === 'string') setTvName(msg.tvName);
          return;
        }

        if (type === 'room:error') {
          setErrorMessage(
            typeof msg.message === 'string' ? msg.message : 'Erreur de connexion Xalam Cast.'
          );
          if (desiredRoleRef.current === 'phone' && connectionStatus !== 'connected') {
            setConnectionStatus('error');
          }
          return;
        }

        if (type === 'cast:load') {
          const media = (msg.media as CastMediaPayload | null) || null;
          if (!media || media.mode !== 'webrtc') {
            cleanupPeerConnection();
          }
          setActiveMedia(media);
          return;
        }

        if (type === 'cast:media_updated') {
          const media = (msg.media as CastMediaPayload | null) || null;
          setActiveMedia(media);
          setTvPlaybackError(false);
          if (!media) {
            sharedFileRef.current = null;
            cleanupPeerConnection();
          }
          return;
        }

        if (type === 'cast:command') {
          const command = msg.command as CastRemoteCommandType;
          if (command === 'stop') {
            cleanupPeerConnection();
            setActiveMedia(null);
          }
          commandSeqRef.current += 1;
          setLastCommand({
            seq: commandSeqRef.current,
            command,
            value:
              typeof msg.value === 'number' || typeof msg.value === 'boolean'
                ? msg.value
                : undefined,
          });
          return;
        }

        if (type === 'tv:state') {
          if ((msg.state as TvPlaybackReport | undefined)?.error) setTvPlaybackError(true);
          if (msg.activeMedia !== undefined) {
            setActiveMedia((msg.activeMedia as CastMediaPayload | null) || null);
          }
          return;
        }

        if (type === 'webrtc:signal' && msg.signal && typeof msg.signal === 'object') {
          void handleIncomingWebRtcSignal(
            typeof msg.fromClientId === 'string' ? msg.fromClientId : '',
            msg.signal as Record<string, unknown>
          );
        }
      };

      ws.onerror = () => {
        setErrorMessage('Impossible de joindre le serveur Xalam Cast.');
      };

      ws.onclose = () => {
        if (pingTimerRef.current !== null) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (desiredRoleRef.current === 'idle') {
          setConnectionStatus('disconnected');
          return;
        }
        setConnectionStatus('connecting');
        const delay = Math.min(8000, 1000 * Math.pow(2, reconnectAttemptsRef.current));
        reconnectAttemptsRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(() => {
          if (desiredRoleRef.current !== 'idle') {
            openCastSocket(
              desiredRoleRef.current,
              desiredCodeRef.current,
              desiredNameRef.current
            );
          }
        }, delay);
      };
    },
    [cleanupPeerConnection, closeSocketOnly, connectionStatus, handleIncomingWebRtcSignal]
  );

  const startTvReceiver = useCallback(
    (customTvName?: string) => {
      let savedCode = '';
      try {
        savedCode = normalizeCastCode(sessionStorage.getItem(TV_CODE_SESSION_KEY) || '');
      } catch {
        savedCode = '';
      }
      openCastSocket('tv', savedCode, customTvName || 'Ma TV Xalam Pro');
    },
    [openCastSocket]
  );

  const stopTvReceiver = useCallback(() => {
    desiredRoleRef.current = 'idle';
    desiredCodeRef.current = '';
    cleanupPeerConnection();
    closeSocketOnly();
    setRole('idle');
    setConnectionStatus('disconnected');
    setRoomCode('');
    setTvOnline(false);
    setPhoneCount(0);
    setActiveMedia(null);
    setErrorMessage('');
  }, [cleanupPeerConnection, closeSocketOnly]);

  const connectToTv = useCallback(
    (rawCode: string, phoneName?: string) => {
      const code = normalizeCastCode(rawCode);
      if (code.length !== 6) {
        setErrorMessage('Entrez les 6 chiffres affichés sur votre TV.');
        return;
      }
      openCastSocket('phone', code, phoneName || 'Mon Téléphone');
    },
    [openCastSocket]
  );

  const disconnectFromTv = useCallback(() => {
    desiredRoleRef.current = 'idle';
    desiredCodeRef.current = '';
    cleanupPeerConnection();
    closeSocketOnly();
    setRole('idle');
    setConnectionStatus('disconnected');
    setRoomCode('');
    setTvOnline(false);
    setPhoneCount(0);
    setActiveMedia(null);
    setErrorMessage('');
    setTvPlaybackError(false);
    sharedFileRef.current = null;
  }, [cleanupPeerConnection, closeSocketOnly]);

  const castMediaUrl = useCallback(
    (
      rawUrl: string,
      opts?: { title?: string; subtitle?: string; poster?: string; currentTime?: number }
    ): { ok: boolean; error?: string } => {
      if (desiredRoleRef.current !== 'phone' || connectionStatus !== 'connected') {
        const err = 'Connectez d’abord votre téléphone à une TV avec le code à 6 chiffres.';
        setErrorMessage(err);
        return { ok: false, error: err };
      }

      const classified = classifyCastMediaUrl(rawUrl);
      if (!classified.valid || !classified.normalizedUrl || !classified.mediaKind) {
        const err = classified.reason || 'Lien vidéo invalide.';
        setErrorMessage(err);
        return { ok: false, error: err };
      }

      cleanupPeerConnection();
      const sent = sendWsMessage({
        type: 'cast:load',
        media: {
          mode: 'url',
          url: classified.normalizedUrl,
          mediaKind: classified.mediaKind,
          title: opts?.title?.trim() || classified.suggestedTitle || 'Vidéo castée',
          subtitle: opts?.subtitle?.trim() || classified.providerLabel,
          poster: opts?.poster,
          currentTime: opts?.currentTime || 0,
          duration: 0,
        },
      });
      if (!sent) {
        const err = 'Connexion interrompue avec la TV. Patientez un instant.';
        setErrorMessage(err);
        return { ok: false, error: err };
      }
      setErrorMessage('');
      return { ok: true };
    },
    [cleanupPeerConnection, connectionStatus, sendWsMessage]
  );

  const castDirectMedia = useCallback(
    (payload: CastMediaPayload): boolean => {
      if (desiredRoleRef.current !== 'phone' || connectionStatus !== 'connected') {
        setErrorMessage('Connectez d’abord votre téléphone à votre TV.');
        return false;
      }
      cleanupPeerConnection();
      const sent = sendWsMessage({
        type: 'cast:load',
        media: payload,
      });
      if (sent) setErrorMessage('');
      return sent;
    },
    [cleanupPeerConnection, connectionStatus, sendWsMessage]
  );

  const castPhoneFile = useCallback(
    (file: File): boolean => {
      cleanupPeerConnection();
      setTvPlaybackError(false);
      sharedFileRef.current = { file, streamId: '', key: '' };
      const sent =
        desiredRoleRef.current === 'phone' &&
        sendWsMessage({ type: 'stream:offer', size: file.size, contentType: file.type, title: fileTitle(file) });
      setErrorMessage(sent ? '' : 'Connexion interrompue avec la TV. Patientez un instant, puis renvoyez la vidéo.');
      return sent;
    },
    [cleanupPeerConnection, sendWsMessage]
  );

  const castLiveCapture = useCallback(
    async (file: File, videoEl: HTMLVideoElement): Promise<boolean> => {
      if (!canCaptureVideoStream(videoEl)) return false;

      cleanupPeerConnection();
      setWebrtcStatus('connecting');
      setErrorMessage('');

      try {
        await videoEl.play().catch(() => {});
        const capturable = videoEl as HTMLVideoElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        };
        const stream =
          typeof capturable.captureStream === 'function'
            ? capturable.captureStream()
            : capturable.mozCaptureStream?.();

        if (!stream || stream.getTracks().length === 0) {
          throw new Error('Ce téléphone ne permet pas la diffusion en direct.');
        }

        sendWsMessage({
          type: 'cast:load',
          media: {
            mode: 'webrtc',
            mediaKind: 'webrtc',
            title: fileTitle(file),
            subtitle: 'Vidéo du téléphone, en direct',
            currentTime: videoEl.currentTime || 0,
            duration: Number.isFinite(videoEl.duration) ? videoEl.duration : 0,
          },
        });

        const pc = new RTCPeerConnection(RTC_CONFIG);
        pcRef.current = pc;

        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            sendWsMessage({
              type: 'webrtc:signal',
              signal: { kind: 'ice', candidate: event.candidate.toJSON() },
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'connected') setWebrtcStatus('connected');
          else if (pc.connectionState === 'failed') setWebrtcStatus('failed');
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWsMessage({
          type: 'webrtc:signal',
          signal: { kind: 'offer', sdp: pc.localDescription },
        });

        return true;
      } catch (err) {
        cleanupPeerConnection();
        const msg =
          err instanceof Error
            ? err.message
            : 'La diffusion en direct n’a pas démarré.';
        setErrorMessage(msg);
        return false;
      }
    },
    [cleanupPeerConnection, sendWsMessage]
  );

  const sendRemoteCommand = useCallback(
    (command: CastRemoteCommandType, value?: number | boolean) => {
      if (command === 'stop') {
        cleanupPeerConnection();
      }
      sendWsMessage({ type: 'cast:command', command, value });
    },
    [cleanupPeerConnection, sendWsMessage]
  );

  const reportTvState = useCallback(
    (state: TvPlaybackReport) => {
      sendWsMessage({ type: 'tv:state', state });
    },
    [sendWsMessage]
  );

  const clearError = useCallback(() => setErrorMessage(''), []);

  useEffect(() => {
    return () => {
      desiredRoleRef.current = 'idle';
      cleanupPeerConnection();
      closeSocketOnly();
    };
  }, [cleanupPeerConnection, closeSocketOnly]);

  return {
    role,
    connectionStatus,
    roomCode,
    tvName,
    tvOnline,
    phoneCount,
    errorMessage,
    activeMedia,
    lastCommand,
    incomingRemoteStream,
    webrtcStatus,
    tvPlaybackError,
    startTvReceiver,
    stopTvReceiver,
    connectToTv,
    disconnectFromTv,
    castMediaUrl,
    castDirectMedia,
    castPhoneFile,
    castLiveCapture,
    sendRemoteCommand,
    reportTvState,
    clearError,
  };
}

const fileTitle = (file: File): string => file.name.replace(/\.[^.]{2,5}$/, '') || 'Vidéo du téléphone';

async function sendFilePiece(file: File, streamId: string, reqId: string, start: number, end: number, clientId: () => string): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(resolveCastApiUrl(`/api/cast/stream/${streamId}/${reqId}`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Cast-Client': clientId() },
        body: file.slice(start, end),
      });
      // 410: the TV moved elsewhere in the video and no longer needs this piece
      if (res.ok || res.status === 410) return;
    } catch {
      // Weak network: try again below
    }
    await new Promise((resolve) => window.setTimeout(resolve, 600 * (attempt + 1)));
  }
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore
  }
}
