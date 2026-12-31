import React, { useEffect, useRef, useState } from 'react';
import { Check, Film, Link2, Loader2, Pause, Play, Radio, RotateCcw, RotateCw, Send, Square, Tv, Volume2, VolumeX } from 'lucide-react';
import { canCaptureVideoStream, formatCastClock, formatCastCodeDisplay, normalizeCastCode } from '../utils/castHelpers';
import type { UseXalamCastReturn } from '../hooks/useXalamCast';
import type { ActivePlayingMediaContext } from './CastStudioModal';

interface CastPhoneViewProps {
  cast: UseXalamCastReturn;
  initialCode: string;
  initialUrl: string;
  initialTitle: string;
  currentWatching: ActivePlayingMediaContext | null;
}

const big = 'w-full min-h-[56px] px-5 text-base font-semibold inline-flex items-center justify-center gap-3 disabled:opacity-40';
const small = 'h-12 min-w-12 px-4 bg-white/10 text-sm font-semibold inline-flex items-center justify-center gap-2';

/** The phone side of Cast: type the TV code, pick a video, drive the TV. */
export const CastPhoneView: React.FC<CastPhoneViewProps> = ({ cast, initialCode, initialUrl, initialTitle, currentWatching }) => {
  const [code, setCode] = useState(initialCode);
  const [url, setUrl] = useState(initialUrl);
  const [linkOpen, setLinkOpen] = useState(Boolean(initialUrl));
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const previewRef = useRef<HTMLVideoElement | null>(null);

  const paired = cast.role === 'phone' && cast.connectionStatus === 'connected';
  const connecting = cast.role === 'phone' && cast.connectionStatus === 'connecting';
  const media = cast.activeMedia;
  const sharing = paired && media?.mode !== 'url' && Boolean(media);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  // The video leaves from this phone: keep its screen on while the TV plays it
  useEffect(() => {
    if (!sharing) return;
    let lock: { release: () => Promise<void> } | null = null;
    let over = false;
    const ask = () => {
      const wakeLock = (navigator as unknown as { wakeLock?: { request: (kind: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (document.visibilityState !== 'visible') return;
      wakeLock?.request('screen').then((l) => {
        if (over) void l.release();
        else lock = l;
      }).catch(() => {});
    };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release().catch(() => {});
    };
  }, [sharing]);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.files?.[0];
    // Same file again must trigger a new send
    e.target.value = '';
    if (!next) return;
    setFile(next);
    setPreviewUrl('');
    cast.castPhoneFile(next);
  };

  const sendDirect = async () => {
    if (!file || !previewRef.current) return;
    setBusy(true);
    await cast.castLiveCapture(file, previewRef.current);
    setBusy(false);
  };

  return (
    <div data-testid="cast-phone-view" className="space-y-5 text-[#F3F2EE]">
      {!paired ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            cast.connectToTv(code);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <h3 className="text-xl font-semibold">Entrez le code de votre TV</h3>
            <p className="text-sm text-[#C8CBD2]">Sur la TV, ouvrez Xalam Pro puis « Cast TV » : un code de 6 chiffres s’affiche.</p>
          </div>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={7}
            aria-label="Code de la TV"
            data-tv-autofocus="true"
            data-testid="cast-code-input"
            value={formatCastCodeDisplay(code)}
            onChange={(e) => {
              const next = normalizeCastCode(e.target.value);
              setCode(next);
              if (next.length === 6 && next !== code) cast.connectToTv(next);
            }}
            placeholder="000 000"
            className="w-full h-[72px] text-center font-mono-num text-4xl tracking-[0.12em] bg-[#0B0C0E] border border-[#3A3F49] placeholder:text-[#4A4F59] focus:outline-none focus:border-[#D9381E]"
          />
          <button type="submit" data-testid="cast-connect-tv-btn" disabled={code.length !== 6 || connecting} className={`${big} bg-[#D9381E] text-white`}>
            {connecting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Tv className="w-5 h-5" />}
            {connecting ? 'Connexion…' : 'Relier la TV'}
          </button>
        </form>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p data-testid="cast-phone-connected-badge" className="text-sm font-medium inline-flex items-center gap-2 min-w-0">
              <Check className="w-5 h-5 text-emerald-400 shrink-0" />
              <span className="truncate">{cast.tvOnline ? `TV ${formatCastCodeDisplay(cast.roomCode)} reliée` : 'TV déconnectée, reconnexion…'}</span>
            </p>
            <button type="button" onClick={cast.disconnectFromTv} className="h-11 px-3 text-sm text-[#C8CBD2] underline underline-offset-4 shrink-0">
              Changer de TV
            </button>
          </div>

          <input ref={pickerRef} type="file" accept="video/*" data-testid="cast-file-input" onChange={pick} className="hidden" />
          <button type="button" data-tv-autofocus="true" data-testid="cast-pick-video-btn" onClick={() => pickerRef.current?.click()} className={`${big} ${media ? 'bg-white/10' : 'min-h-[88px] bg-[#D9381E] text-white text-lg'}`}>
            <Film className="w-6 h-6" /> {media ? 'Envoyer une autre vidéo' : 'Choisir une vidéo'}
          </button>

          {media && (
            <div data-testid="cast-phone-remote" className="bg-[#171B22] p-4 space-y-4">
              <div>
                <p className="text-sm text-[#C8CBD2]">Sur la TV</p>
                <p className="text-lg font-semibold leading-snug line-clamp-2">{media.title}</p>
              </div>

              {media.duration > 0 && media.mediaKind !== 'webrtc' && (
                <div className="space-y-1">
                  <input
                    type="range"
                    aria-label="Position sur la TV"
                    min={0}
                    max={Math.floor(media.duration)}
                    value={Math.min(Math.floor(media.currentTime || 0), Math.floor(media.duration))}
                    onChange={(e) => cast.sendRemoteCommand('seek', Number(e.target.value))}
                    className="w-full h-8 accent-[#D9381E]"
                  />
                  <div className="flex justify-between text-sm font-mono-num text-[#C8CBD2]">
                    <span>{formatCastClock(media.currentTime || 0)}</span>
                    <span>{formatCastClock(media.duration)}</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                <button type="button" aria-label="Reculer de 15 secondes" onClick={() => cast.sendRemoteCommand('seekBy', -15)} className={small}>
                  <RotateCcw className="w-5 h-5" /> 15 s
                </button>
                <button type="button" data-testid="cast-remote-toggle-btn" onClick={() => cast.sendRemoteCommand('toggle')} className={`${small} !bg-white text-black`}>
                  {media.isPlaying !== false ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                  {media.isPlaying !== false ? 'Pause' : 'Lire'}
                </button>
                <button type="button" aria-label="Avancer de 15 secondes" onClick={() => cast.sendRemoteCommand('seekBy', 15)} className={small}>
                  <RotateCw className="w-5 h-5" /> 15 s
                </button>
                <button type="button" aria-label="Couper ou remettre le son" onClick={() => cast.sendRemoteCommand('mute')} className={small}>
                  {media.isMuted ? <VolumeX className="w-5 h-5 text-[#FF5A36]" /> : <Volume2 className="w-5 h-5" />}
                </button>
                <button type="button" data-testid="cast-remote-stop-btn" onClick={() => cast.sendRemoteCommand('stop')} className={`${small} col-span-2`}>
                  <Square className="w-4 h-4 fill-current" /> Arrêter sur la TV
                </button>
              </div>

              {sharing && !cast.tvPlaybackError && (
                <p className="text-sm text-[#C8CBD2]">Gardez cette page ouverte : la vidéo part de votre téléphone.</p>
              )}
            </div>
          )}

          {(cast.tvPlaybackError || (previewUrl && media?.mediaKind === 'webrtc')) && (
            <div role="alert" className="p-4 bg-[#2A1D12] text-sm space-y-3">
              <p>{cast.tvPlaybackError ? 'La TV n’arrive pas à lire cette vidéo.' : 'Laissez la vidéo jouer ici : la TV montre la même image.'}</p>
              {file && canCaptureVideoStream() && (
                <>
                  {previewUrl ? (
                    <video ref={previewRef} src={previewUrl} controls playsInline className="w-full max-h-48 bg-black" />
                  ) : (
                    <button type="button" onClick={() => setPreviewUrl(URL.createObjectURL(file))} className={small}>
                      Essayer une autre méthode
                    </button>
                  )}
                  {previewUrl && (
                    <button type="button" disabled={busy} onClick={() => void sendDirect()} className={`${big} bg-[#D9381E]`}>
                      {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />} Diffuser en direct
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          <div className="space-y-3 pt-1">
            {currentWatching && (
              <button
                type="button"
                data-testid="cast-current-watching-btn"
                onClick={() => cast.castDirectMedia({ mode: 'url', duration: 0, ...currentWatching })}
                className={`${big} !justify-start bg-[#171B22] text-left`}
              >
                <Radio className="w-5 h-5 text-[#FF5A36] shrink-0" />
                <span className="min-w-0 truncate">Envoyer {currentWatching.title}</span>
              </button>
            )}
            {!linkOpen ? (
              <button type="button" onClick={() => setLinkOpen(true)} className={`${big} !justify-start bg-[#171B22]`}>
                <Link2 className="w-5 h-5 text-[#FF5A36]" /> Envoyer un lien (YouTube, MP4…)
              </button>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (cast.castMediaUrl(url, { title: initialTitle }).ok) setUrl('');
                }}
                className="flex gap-2"
              >
                <input
                  type="url"
                  inputMode="url"
                  aria-label="Lien de la vidéo"
                  data-testid="cast-url-input"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="Collez le lien ici"
                  className="flex-1 min-w-0 h-14 px-3 text-base bg-[#0B0C0E] border border-[#3A3F49] placeholder:text-[#9BA0AB] focus:outline-none focus:border-[#D9381E]"
                />
                <button type="submit" data-testid="cast-send-url-btn" aria-label="Envoyer le lien" disabled={!url.trim()} className="w-14 h-14 shrink-0 bg-[#D9381E] inline-flex items-center justify-center disabled:opacity-40">
                  <Send className="w-5 h-5" />
                </button>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );
};
