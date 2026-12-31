import React, { useCallback, useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { Copy, Film, Link2, LogIn, Pause, Play, RotateCcw, RotateCw, Users, Volume2, VolumeX, X } from 'lucide-react';
import {
  buildWatchWebSocketUrl,
  classifyCastMediaUrl,
  formatCastClock,
  resolveCastApiUrl,
  resolveXalamBackendOrigin,
} from '../utils/castHelpers';
import { parseWatchRoomId, watchBlockReason, type WatchMedia } from '../utils/watchTogether';

interface WatchTogetherProps {
  /** What is playing in the app right now */
  current: { title: string; url: string; mediaKind: 'hls' | 'video'; currentTime: number } | null;
  /** True when the current video comes from the user's own IPTV subscription */
  currentIsPrivate: boolean;
  initialRoomId: string | null;
  onClose: () => void;
}

interface Session {
  roomId: string;
  hostKey?: string;
}

const NAME_KEY = 'xalam_watch_name_v1';
const MAX_FILE_BYTES = 30 * 1024 * 1024;
const YT_ORIGIN = 'https://www.youtube-nocookie.com';
const field =
  'w-full h-11 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F7F6F2] dark:bg-[#08090B] text-[#121316] dark:text-[#F3F2EE]';
const primary =
  'h-11 px-4 text-sm font-semibold inline-flex items-center justify-center gap-2 bg-[#D9381E] text-white disabled:opacity-40';
const secondary =
  'h-10 px-3 text-xs font-semibold inline-flex items-center justify-center gap-2 border border-white/20 bg-black/60 text-white';
const card = 'p-4 space-y-3 border border-[#DDDCD5] dark:border-[#22252A]';

export const WatchTogether: React.FC<WatchTogetherProps> = ({ current, currentIsPrivate, initialRoomId, onClose }) => {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [session, setSession] = useState<Session | null>(null);
  const [media, setMedia] = useState<WatchMedia | null>(null);
  const [people, setPeople] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [linkInput, setLinkInput] = useState('');
  const [joinInput, setJoinInput] = useState('');
  const [picking, setPicking] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [live, setLive] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const targetRef = useRef({ playing: true, time: 0, at: Date.now() });
  const timeRef = useRef(0);
  const liveRef = useRef(false);
  const pendingFileRef = useRef<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const retryRef = useRef<{ count: number; timer: number }>({ count: 0, timer: 0 });
  const closedRef = useRef(false);

  const isYouTube = media?.kind === 'embed' && media.url.startsWith(YT_ORIGIN);
  const canSync = media?.kind !== 'embed' || isYouTube;
  const isHost = Boolean(session?.hostKey);
  const inviteUrl = session ? `${resolveXalamBackendOrigin()}/?watch=${session.roomId}` : '';

  const send = (payload: unknown) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(payload));
  };

  const ytCommand = useCallback((func: string, args: unknown[] = []) => {
    frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), YT_ORIGIN);
  }, []);

  /** Brings the local player to the shared position. */
  const applyTarget = useCallback(
    (tolerance: number) => {
      const t = targetRef.current;
      const wanted = t.time + (t.playing ? (Date.now() - t.at) / 1000 : 0);
      setPlaying(t.playing);
      const video = videoRef.current;
      if (video) {
        if (!liveRef.current && video.readyState >= 1 && Math.abs(video.currentTime - wanted) > tolerance) {
          video.currentTime = Number.isFinite(video.duration) ? Math.min(wanted, video.duration) : wanted;
        }
        if (!t.playing) video.pause();
        else if (video.paused) {
          video.play().catch(() => {
            // Browsers may refuse sound until the person touches the page
            video.muted = true;
            setMuted(true);
            void video.play().catch(() => {});
          });
        }
      } else if (frameRef.current) {
        if (Math.abs(timeRef.current - wanted) > tolerance) {
          ytCommand('seekTo', [wanted, true]);
          timeRef.current = wanted;
        }
        ytCommand(t.playing ? 'playVideo' : 'pauseVideo');
      }
    },
    [ytCommand]
  );

  const setTarget = (isPlaying: boolean, at: number) => {
    targetRef.current = { playing: isPlaying, time: at, at: Date.now() };
  };

  const uploadFile = (file: File, s: Session) => {
    setProgress(0);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveCastApiUrl(`/api/watch/rooms/${s.roomId}/upload`));
    xhr.setRequestHeader('Content-Type', file.type || 'video/mp4');
    xhr.setRequestHeader('X-Watch-Host', s.hostKey || '');
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onloadend = () => {
      setProgress(null);
      let data: { url?: string; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        // Not JSON: handled below
      }
      if (xhr.status === 200 && data.url) {
        send({ type: 'media', media: { url: data.url, kind: 'video', title: file.name.replace(/\.[^.]+$/, '') } });
      } else {
        setNotice(data.error || 'L’envoi de la vidéo a échoué.');
      }
    };
    xhr.send(file);
  };

  const connect = (first: Record<string, unknown>) => {
    closedRef.current = false;
    window.clearTimeout(retryRef.current.timer);
    wsRef.current?.close();
    setBusy(true);
    const cleanName = name.trim() || 'Invité';
    try {
      localStorage.setItem(NAME_KEY, name.trim());
    } catch {
      // Storage unavailable
    }
    const ws = new WebSocket(buildWatchWebSocketUrl());
    wsRef.current = ws;
    let ping = 0;
    ws.onopen = () => {
      ws.send(JSON.stringify({ ...first, name: cleanName }));
      ping = window.setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('{"type":"ping"}'), 25000);
    };
    ws.onmessage = (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.type === 'joined') {
        const next: Session = { roomId: msg.roomId, hostKey: msg.hostKey };
        sessionRef.current = next;
        retryRef.current.count = 0;
        setSession(next);
        setBusy(false);
        setNotice('');
        setTarget(msg.playing, msg.time);
        setPlaying(msg.playing);
        setMedia((prev) => (prev && prev.url === msg.media.url ? prev : msg.media));
        applyTarget(2);
        const file = pendingFileRef.current;
        pendingFileRef.current = null;
        if (file) uploadFile(file, next);
      } else if (msg.type === 'media') {
        setTarget(msg.playing, msg.time);
        setPicking(false);
        setNotice('');
        setMedia(msg.media);
      } else if (msg.type === 'sync' || msg.type === 'beat') {
        setTarget(msg.playing, msg.time);
        applyTarget(msg.type === 'sync' ? 0.7 : 2.5);
        if (msg.type === 'sync') setNotice(`${msg.by || 'Un participant'} : ${msg.playing ? 'lecture' : 'pause'}`);
      } else if (msg.type === 'people') {
        setPeople(msg.names);
      } else if (msg.type === 'error' || msg.type === 'ended') {
        setBusy(false);
        setNotice(msg.message);
        if (msg.type === 'ended') leave(msg.message);
        else if (!sessionRef.current) {
          closedRef.current = true;
          ws.close();
        }
      }
    };
    ws.onclose = () => {
      window.clearInterval(ping);
      if (closedRef.current || wsRef.current !== ws) return;
      const s = sessionRef.current;
      if (!s || retryRef.current.count >= 6) {
        leave('Connexion perdue. Vérifiez votre Internet, puis réessayez.');
        return;
      }
      setNotice('Reconnexion…');
      retryRef.current.count += 1;
      retryRef.current.timer = window.setTimeout(
        () => connect({ type: 'join', roomId: s.roomId, hostKey: s.hostKey }),
        1000 * retryRef.current.count
      );
    };
  };

  const leave = (message = '') => {
    closedRef.current = true;
    window.clearTimeout(retryRef.current.timer);
    wsRef.current?.close();
    wsRef.current = null;
    sessionRef.current = null;
    setSession(null);
    setMedia(null);
    setPeople([]);
    setPicking(false);
    setBusy(false);
    setNotice(message);
  };

  useEffect(
    () => () => {
      closedRef.current = true;
      window.clearTimeout(retryRef.current.timer);
      wsRef.current?.close();
    },
    []
  );

  // Only one sound at a time: pause the app's own player during the session
  useEffect(() => {
    if (!session) return;
    const pauseOthers = () =>
      document.querySelectorAll('video').forEach((v) => {
        if (v !== videoRef.current && !v.paused) v.pause();
      });
    pauseOthers();
    const timer = window.setInterval(pauseOthers, 1500);
    return () => window.clearInterval(timer);
  }, [session]);

  // Loads the shared video
  useEffect(() => {
    liveRef.current = false;
    setLive(false);
    setTime(0);
    setDuration(0);
    timeRef.current = 0;
    const video = videoRef.current;
    if (!media?.url || media.kind === 'embed' || !video) return;
    let hls: Hls | null = null;
    let retries = 0;
    let retryTimer = 0;
    const ready = () => applyTarget(0.7);
    const fail = () => setNotice('Cette vidéo ne s’ouvre pas ici (hors ligne ou bloquée dans votre pays).');
    video.addEventListener('loadedmetadata', ready);
    const playbackUrl = media.url.startsWith('/api/') ? resolveCastApiUrl(media.url) : media.url;
    if (media.kind === 'hls' && Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.on(Hls.Events.LEVEL_LOADED, (_e, data) => {
        liveRef.current = data.details.live;
        setLive(data.details.live);
      });
      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (!data.fatal) return;
        retries += 1;
        if (retries > 4) return fail();
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) return hls?.recoverMediaError();
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => (hls?.levels.length ? hls.startLoad() : hls?.loadSource(playbackUrl)), 1500);
      });
      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        retries = 0;
      });
      hls.loadSource(playbackUrl);
      hls.attachMedia(video);
    } else {
      video.src = playbackUrl;
      video.addEventListener('error', fail);
    }
    return () => {
      video.removeEventListener('loadedmetadata', ready);
      video.removeEventListener('error', fail);
      window.clearTimeout(retryTimer);
      hls?.destroy();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [media, applyTarget]);

  // YouTube reports its own position through messages
  useEffect(() => {
    if (!isYouTube) return;
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== YT_ORIGIN || event.source !== frameRef.current?.contentWindow) return;
      try {
        const data = JSON.parse(String(event.data));
        if (data.event === 'onReady') applyTarget(1);
        const info = data.info;
        if (typeof info?.currentTime === 'number') {
          timeRef.current = info.currentTime;
          setTime(info.currentTime);
        }
        if (typeof info?.duration === 'number') setDuration(info.duration);
      } catch {
        // Not a player message
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [isYouTube, applyTarget]);

  // The host keeps everyone aligned
  useEffect(() => {
    if (!isHost || !canSync) return;
    const timer = window.setInterval(() => {
      if (!targetRef.current.playing || liveRef.current || !timeRef.current) return;
      setTarget(true, timeRef.current);
      send({ type: 'beat', playing: true, time: timeRef.current });
    }, 8000);
    return () => window.clearInterval(timer);
  }, [isHost, canSync]);

  const act = (isPlaying: boolean, at: number) => {
    const max = duration > 0 ? duration : at;
    setTarget(isPlaying, Math.max(0, Math.min(at, max)));
    applyTarget(0.3);
    send({ type: 'sync', playing: isPlaying, time: targetRef.current.time });
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
    else ytCommand(next ? 'mute' : 'unMute');
  };

  const share = (next: WatchMedia, at = 0) => {
    const reason = watchBlockReason(next.url, next.kind);
    if (reason) return setNotice(reason);
    if (sessionRef.current) send({ type: 'media', media: next });
    else connect({ type: 'create', media: next, time: at });
  };

  const shareLink = () => {
    const c = classifyCastMediaUrl(linkInput);
    if (!c.valid || !c.normalizedUrl || !c.mediaKind) return setNotice(c.reason || 'Lien vidéo invalide.');
    share({ url: c.normalizedUrl, kind: c.mediaKind, title: c.suggestedTitle || 'Vidéo partagée' });
  };

  const shareFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setNotice('Cette vidéo dépasse 30 Mo. Choisissez une vidéo plus courte.');
    setNotice('');
    if (sessionRef.current) uploadFile(file, sessionRef.current);
    else {
      pendingFileRef.current = file;
      connect({ type: 'create' });
    }
  };

  const join = (raw: string) => {
    const roomId = parseWatchRoomId(raw);
    if (!roomId) return setNotice('Collez le lien d’invitation complet.');
    connect({ type: 'join', roomId });
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setNotice('Lien d’invitation copié.');
    } catch {
      window.prompt('Copiez ce lien :', inviteUrl);
    }
  };

  const currentReason = !current
    ? 'Lancez d’abord une chaîne ou une vidéo.'
    : currentIsPrivate
      ? 'Les chaînes de votre abonnement Xtream ne se partagent pas : le lien contient votre code.'
      : watchBlockReason(current.url, current.mediaKind);

  const picker = (
    <>
      <div className={card}>
        <p className="text-sm font-semibold">Ce que je regarde</p>
        {current && <p className="text-sm">{current.title}</p>}
        {currentReason ? (
          <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">{currentReason}</p>
        ) : (
          <button
            type="button"
            data-tv-autofocus="true"
            className={primary}
            disabled={busy}
            onClick={() => current && share({ url: current.url, title: current.title, kind: current.mediaKind }, current.currentTime)}
          >
            <Users className="w-4 h-4" /> Inviter à regarder
          </button>
        )}
      </div>
      <div className={card}>
        <label className="text-sm font-semibold block" htmlFor="watch-link">
          Un lien (YouTube, MP4, M3U8)
        </label>
        <input id="watch-link" className={field} value={linkInput} onChange={(e) => setLinkInput(e.target.value)} placeholder="https://youtu.be/…" />
        <button type="button" className={primary} disabled={busy || !linkInput.trim()} onClick={shareLink}>
          <Link2 className="w-4 h-4" /> Partager ce lien
        </button>
      </div>
      <div className={card}>
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          disabled={busy || progress !== null}
          onChange={(e) => shareFile(e.target.files?.[0])}
        />
        <button
          type="button"
          className={primary}
          disabled={busy || progress !== null}
          onClick={() => fileInputRef.current?.click()}
        >
          <Film className="w-4 h-4" /> {progress === null ? 'Une vidéo de mon appareil' : `Envoi ${progress} %`}
        </button>
        <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">30 Mo maximum. Elle est effacée du serveur après la séance.</p>
      </div>
    </>
  );

  if (session && media) {
    return (
      <div className="fixed inset-0 z-[80] flex flex-col bg-black text-white" role="dialog" aria-label="Regarder ensemble">
        <div className="flex flex-wrap items-center gap-2 p-3 bg-[#0B0D10]">
          <div className="min-w-0 flex-1 basis-40">
            <p className="font-display text-lg uppercase truncate">{media.title}</p>
            <p className="text-xs text-white/70 truncate" data-testid="watch-people">
              {people.length} {people.length > 1 ? 'personnes' : 'personne'} · {people.join(', ')}
            </p>
          </div>
          <button type="button" className={secondary} onClick={copyInvite}>
            <Copy className="w-4 h-4" /> Copier le lien
          </button>
          <a
            className={secondary}
            href={`https://wa.me/?text=${encodeURIComponent(`Regarde avec moi sur Xalam Pro : ${inviteUrl}`)}`}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
          {isHost && (
            <button type="button" className={secondary} onClick={() => setPicking((v) => !v)}>
              <Film className="w-4 h-4" /> Changer
            </button>
          )}
          <button type="button" className={secondary} onClick={() => { leave(); onClose(); }}>
            <X className="w-4 h-4" /> Quitter
          </button>
        </div>
        <div className="relative flex-1 min-h-0">
          {!media.url ? (
            <p className="absolute inset-0 flex items-center justify-center text-sm">
              {progress === null ? 'En attente de la vidéo…' : `Envoi de la vidéo : ${progress} %`}
            </p>
          ) : media.kind === 'embed' ? (
            <iframe
              key={media.url}
              ref={frameRef}
              title={media.title}
              src={isYouTube ? `${media.url}&enablejsapi=1&controls=0&origin=${encodeURIComponent(window.location.origin)}` : media.url}
              allow="autoplay; encrypted-media; fullscreen"
              className="w-full h-full border-0"
              onLoad={() => {
                frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening' }), '*');
                if (isYouTube) window.setTimeout(() => applyTarget(1), 1200);
              }}
            />
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted={muted}
              className="w-full h-full object-contain"
              onTimeUpdate={(e) => {
                timeRef.current = e.currentTarget.currentTime;
                setTime(e.currentTarget.currentTime);
              }}
              onDurationChange={(e) => {
                const d = e.currentTarget.duration;
                setDuration(Number.isFinite(d) ? d : 0);
              }}
            />
          )}
          {picking && (
            <div className="absolute inset-0 overflow-y-auto p-4 space-y-3 bg-white dark:bg-[#111316] text-[#121316] dark:text-[#F3F2EE]">{picker}</div>
          )}
        </div>
        {notice && (
          <p role="status" className="px-3 py-1.5 text-xs bg-[#1A1D22]">
            {notice}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 p-3 bg-[#0B0D10]">
          {canSync ? (
            <>
              <button type="button" data-tv-autofocus="true" className={secondary} onClick={() => act(!playing, timeRef.current)}>
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />} {playing ? 'Pause' : 'Lecture'}
              </button>
              {!live && (
                <>
                  <button type="button" aria-label="Reculer de 15 secondes" className={secondary} onClick={() => act(playing, timeRef.current - 15)}>
                    <RotateCcw className="w-4 h-4" /> 15 s
                  </button>
                  <button type="button" aria-label="Avancer de 15 secondes" className={secondary} onClick={() => act(playing, timeRef.current + 15)}>
                    <RotateCw className="w-4 h-4" /> 15 s
                  </button>
                  <span className="text-xs tabular-nums" data-testid="watch-clock">
                    {formatCastClock(time)} / {formatCastClock(duration)}
                  </span>
                </>
              )}
              <button type="button" className={`${secondary} ${muted ? 'border-[#D9381E]' : ''}`} onClick={toggleMute}>
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />} {muted ? 'Activer le son' : 'Son'}
              </button>
              {live && <span className="text-xs text-white/70">Direct : quelques secondes de décalage possibles</span>}
            </>
          ) : (
            <span className="text-xs text-white/70">Ce lecteur externe ne se synchronise pas : lancez la vidéo en même temps.</span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-3 bg-black/80" role="dialog" aria-label="Regarder ensemble">
      <div className="w-full max-w-lg max-h-full overflow-y-auto p-5 space-y-3 bg-white dark:bg-[#111316] text-[#121316] dark:text-[#F3F2EE]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold uppercase">Regarder ensemble</h2>
            <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">La même vidéo, en même temps, où que vous soyez.</p>
          </div>
          <button
            type="button"
            aria-label="Fermer"
            className="px-3.5 h-11 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#181B20] hover:border-[#D9381E] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            onClick={() => { leave(); onClose(); }}
          >
            <X className="w-4 h-4" />
            <span>Fermer</span>
          </button>
        </div>
        {notice && (
          <p role="alert" className="p-3 text-sm border border-[#D9381E]/50 bg-[#D9381E]/10">
            {notice}
          </p>
        )}
        <input aria-label="Votre prénom" className={field} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Votre prénom" />
        {initialRoomId ? (
          <button type="button" data-tv-autofocus="true" className={`${primary} w-full`} disabled={busy} onClick={() => join(initialRoomId)}>
            <LogIn className="w-4 h-4" /> Rejoindre la séance
          </button>
        ) : (
          <>
            {picker}
            <div className={card}>
              <label className="text-sm font-semibold block" htmlFor="watch-join">
                J’ai reçu une invitation
              </label>
              <input id="watch-join" className={field} value={joinInput} onChange={(e) => setJoinInput(e.target.value)} placeholder="Collez le lien reçu" />
              <button type="button" className={primary} disabled={busy || !joinInput.trim()} onClick={() => join(joinInput)}>
                <LogIn className="w-4 h-4" /> Rejoindre
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
