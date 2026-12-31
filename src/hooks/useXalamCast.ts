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
  uploadProgress: number | null;
  startTvReceiver: (customTvName?: string) => void;
  stopTvReceiver: () => void;
  connectToTv: (code: string, phoneName?: string) => void;
  disconnectFromTv: () => void;
  castMediaUrl: (
    rawUrl: string,
    opts?: { title?: string; subtitle?: string; poster?: string; currentTime?: number }
  ) => { ok: boolean; error?: string };
  castDirectMedia: (payload: CastMediaPayload) => boolean;
  castLocalVideoFile: (
    file: File,
    transport: 'webrtc' | 'upload',
    videoEl?: HTMLVideoElement | null
  ) => Promise<{ ok: boolean; error?: string }>;
  stopLocalWebRtcShare: () => void;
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
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);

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
          if (!media) {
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
    setUploadProgress(null);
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

  const stopLocalWebRtcShare = useCallback(() => {
    sendWsMessage({ type: 'webrtc:signal', signal: { kind: 'bye' } });
    cleanupPeerConnection();
  }, [cleanupPeerConnection, sendWsMessage]);

  const castLocalVideoFile = useCallback(
    async (
      file: File,
      transport: 'webrtc' | 'upload',
      videoEl?: HTMLVideoElement | null
    ): Promise<{ ok: boolean; error?: string }> => {
      if (desiredRoleRef.current !== 'phone' || connectionStatus !== 'connected' || !roomCode) {
        const err = 'Connectez d’abord votre téléphone à la TV avant d’envoyer une vidéo.';
        setErrorMessage(err);
        return { ok: false, error: err };
      }

      const cleanTitle = file.name.replace(/\.[^.]{2,5}$/, '') || 'Vidéo du téléphone';

      if (transport === 'webrtc') {
        if (!videoEl || !canCaptureVideoStream(videoEl)) {
          return castLocalVideoFile(file, 'upload', null);
        }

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
            throw new Error('Impossible de capturer le flux vidéo local. Essayez le mode Compatibilité.');
          }

          sendWsMessage({
            type: 'cast:load',
            media: {
              mode: 'webrtc',
              mediaKind: 'webrtc',
              title: cleanTitle,
              subtitle: `Direct Wi-Fi P2P · ${(file.size / (1024 * 1024)).toFixed(1)} Mo`,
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

          return { ok: true };
        } catch (err) {
          cleanupPeerConnection();
          const msg =
            err instanceof Error
              ? err.message
              : 'Impossible de démarrer le flux Wi-Fi P2P.';
          setErrorMessage(msg);
          return { ok: false, error: msg };
        }
      }

      if (file.size > 30 * 1024 * 1024) {
        const msg =
          'Ce fichier dépasse 30 Mo. Utilisez le mode Direct Wi-Fi P2P (taille illimitée) depuis Chrome/Android.';
        setErrorMessage(msg);
        return { ok: false, error: msg };
      }

      cleanupPeerConnection();
      setErrorMessage('');
      setUploadProgress(1);

      try {
        const uploadRes = await new Promise<{ streamUrl: string; filename: string }>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', resolveCastApiUrl(`/api/cast/rooms/${encodeURIComponent(roomCode)}/upload`), true);
          xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
          xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
          xhr.setRequestHeader('X-Cast-Client', castClientIdRef.current);

          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              setUploadProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
            }
          };

          xhr.onload = () => {
            try {
              const data = JSON.parse(xhr.responseText || '{}') as {
                streamUrl?: string;
                filename?: string;
                error?: string;
              };
              if (xhr.status >= 200 && xhr.status < 300 && data.streamUrl) {
                resolve({ streamUrl: data.streamUrl, filename: data.filename || file.name });
              } else {
                reject(new Error(data.error || `Échec d’envoi (HTTP ${xhr.status}).`));
              }
            } catch {
              reject(new Error('Réponse invalide du serveur Xalam Cast.'));
            }
          };

          xhr.onerror = () => reject(new Error('Erreur réseau pendant le transfert vers la TV.'));
          xhr.send(file);
        });

        setUploadProgress(100);
        sendWsMessage({
          type: 'cast:load',
          media: {
            mode: 'upload',
            url: uploadRes.streamUrl,
            mediaKind: 'video',
            title: cleanTitle,
            subtitle: `Vidéo du téléphone · ${(file.size / (1024 * 1024)).toFixed(1)} Mo`,
            currentTime: 0,
            duration: 0,
          },
        });
        window.setTimeout(() => setUploadProgress(null), 1200);
        return { ok: true };
      } catch (err) {
        setUploadProgress(null);
        const msg = err instanceof Error ? err.message : 'Transfert vers la TV impossible.';
        setErrorMessage(msg);
        return { ok: false, error: msg };
      }
    },
    [cleanupPeerConnection, connectionStatus, roomCode, sendWsMessage]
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
    uploadProgress,
    startTvReceiver,
    stopTvReceiver,
    connectToTv,
    disconnectFromTv,
    castMediaUrl,
    castDirectMedia,
    castLocalVideoFile,
    stopLocalWebRtcShare,
    sendRemoteCommand,
    reportTvState,
    clearError,
  };
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore
  }
}
