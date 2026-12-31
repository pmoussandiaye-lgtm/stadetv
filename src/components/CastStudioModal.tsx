import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Cast,
  Check,
  Copy,
  Film,
  HardDrive,
  Link2,
  Loader2,
  Maximize,
  Pause,
  Play,
  Radio,
  RotateCcw,
  RotateCw,
  Send,
  Smartphone,
  Square,
  Tv,
  Upload,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import {
  buildCastJoinUrl,
  canCaptureVideoStream,
  formatCastClock,
  formatCastCodeDisplay,
  normalizeCastCode,
  resolveXalamBackendOrigin,
} from '../utils/castHelpers';
import type { UseXalamCastReturn } from '../hooks/useXalamCast';

export interface ActivePlayingMediaContext {
  title: string;
  subtitle: string;
  url: string;
  mediaKind: 'hls' | 'video';
  poster?: string;
  currentTime: number;
}

interface CastStudioModalProps {
  cast: UseXalamCastReturn;
  initialTab?: 'tv' | 'phone';
  initialJoinCode?: string | null;
  initialSharedUrl?: string | null;
  initialSharedTitle?: string | null;
  currentWatching?: ActivePlayingMediaContext | null;
  onClose: () => void;
}

export const CastStudioModal: React.FC<CastStudioModalProps> = ({
  cast,
  initialTab = 'tv',
  initialJoinCode = null,
  initialSharedUrl = null,
  initialSharedTitle = null,
  currentWatching = null,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'tv' | 'phone'>(
    initialJoinCode || initialSharedUrl ? 'phone' : cast.role === 'phone' ? 'phone' : initialTab
  );
  const [codeInput, setCodeInput] = useState<string>(
    initialJoinCode || (cast.role === 'phone' ? cast.roomCode : '')
  );
  const [urlInput, setUrlInput] = useState<string>(initialSharedUrl || '');
  const [titleInput, setTitleInput] = useState<string>(initialSharedTitle || '');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedFileUrl, setSelectedFileUrl] = useState<string>('');
  const [localTransport, setLocalTransport] = useState<'webrtc' | 'upload'>(() =>
    canCaptureVideoStream() ? 'webrtc' : 'upload'
  );
  const [sendingLocal, setSendingLocal] = useState(false);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const startTvBtnRef = useRef<HTMLButtonElement | null>(null);
  const tvTabRef = useRef<HTMLButtonElement | null>(null);
  const phoneTabRef = useRef<HTMLButtonElement | null>(null);

  const supportsWebRtcCapture = canCaptureVideoStream();

  // Always auto-focus "Démarrer le Récepteur TV" on open (and scroll cleanly into view)
  // so Fire TV / Android TV users can press OK immediately without hunting for the button.
  useEffect(() => {
    if (activeTab !== 'tv' || cast.role === 'tv') return;
    const id = window.requestAnimationFrame(() => {
      const btn = startTvBtnRef.current;
      if (!btn) return;
      const active = document.activeElement;
      if (active === tvTabRef.current || active === phoneTabRef.current) return;
      btn.focus({ preventScroll: true });
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    return () => window.cancelAnimationFrame(id);
  }, [activeTab, cast.role]);

  useEffect(() => {
    let active = true;
    if (cast.role !== 'tv' || !cast.roomCode) {
      setQrDataUrl('');
      return;
    }
    const joinUrl = buildCastJoinUrl(resolveXalamBackendOrigin(), cast.roomCode);
    QRCode.toDataURL(joinUrl, {
      width: 220,
      margin: 2,
      color: { dark: '#111316', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [cast.role, cast.roomCode]);

  useEffect(() => {
    return () => {
      if (selectedFileUrl) {
        URL.revokeObjectURL(selectedFileUrl);
      }
    };
  }, [selectedFileUrl]);

  const handleSelectLocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (selectedFileUrl) URL.revokeObjectURL(selectedFileUrl);
    const objUrl = URL.createObjectURL(file);
    setSelectedFile(file);
    setSelectedFileUrl(objUrl);
    setFeedbackMsg('');
    cast.clearError();
  };

  const handleSendLocalFile = async () => {
    if (!selectedFile) return;
    setSendingLocal(true);
    setFeedbackMsg('');
    const result = await cast.castLocalVideoFile(
      selectedFile,
      localTransport,
      localVideoRef.current
    );
    setSendingLocal(false);
    if (result.ok) {
      setFeedbackMsg(
        localTransport === 'webrtc'
          ? 'Diffusion Wi-Fi P2P lancée sur votre TV ! Contrôlez la lecture ci-dessous.'
          : 'Vidéo transférée et lancée sur votre TV !'
      );
    }
  };

  const handleSendUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackMsg('');
    const res = cast.castMediaUrl(urlInput, { title: titleInput });
    if (res.ok) {
      setFeedbackMsg('Vidéo envoyée instantanément sur votre TV !');
    }
  };

  const handleCastCurrentWatching = () => {
    if (!currentWatching) return;
    setFeedbackMsg('');
    const ok = cast.castDirectMedia({
      mode: 'url',
      url: currentWatching.url,
      mediaKind: currentWatching.mediaKind,
      title: currentWatching.title,
      subtitle: currentWatching.subtitle,
      poster: currentWatching.poster,
      currentTime: currentWatching.currentTime,
      duration: 0,
    });
    if (ok) {
      setFeedbackMsg(`« ${currentWatching.title} » envoyé sur votre TV !`);
    }
  };

  const joinUrl =
    cast.role === 'tv' && cast.roomCode
      ? buildCastJoinUrl(resolveXalamBackendOrigin(), cast.roomCode)
      : '';

  const isPhonePaired = cast.role === 'phone' && cast.connectionStatus === 'connected';
  const tvActiveMedia = cast.activeMedia;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Xalam Cast — Téléphone vers TV"
      data-testid="xalam-cast-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#2A2D34] shadow-2xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3 border-b border-[#DDDCD5] dark:border-[#22252A] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 bg-[#D9381E] text-white flex items-center justify-center shrink-0">
              <Cast className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE] truncate">
                Xalam Cast · Téléphone → TV
              </h2>
              <p className="text-[11px] text-[#5C5F66] dark:text-[#9699A0] truncate">
                Envoyez n’importe quelle vidéo du téléphone (Galerie, Téléchargements, Web, NAS, IPTV) sur votre TV.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="cast-modal-close-header"
            onClick={onClose}
            className="px-4 h-10 sm:h-11 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#181B20] hover:border-[#D9381E] text-xs sm:text-sm font-semibold text-[#121316] dark:text-[#F3F2EE] inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Fermer</span>
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Rôle Xalam Cast"
          className="grid grid-cols-2 border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0D0F12] shrink-0"
        >
          <button
            ref={tvTabRef}
            type="button"
            role="tab"
            aria-selected={activeTab === 'tv'}
            data-testid="cast-tab-tv"
            onClick={() => {
              setActiveTab('tv');
              if (cast.role !== 'tv') {
                window.requestAnimationFrame(() => {
                  startTvBtnRef.current?.focus({ preventScroll: true });
                });
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'Right') {
                e.preventDefault();
                e.stopPropagation();
                setActiveTab('phone');
                phoneTabRef.current?.focus({ preventScroll: true });
              }
            }}
            className={`min-h-[44px] py-2.5 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 border-b-2 transition-colors ${
              activeTab === 'tv'
                ? 'border-[#D9381E] text-[#121316] dark:text-white bg-white dark:bg-[#111316]'
                : 'border-transparent text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-white'
            }`}
          >
            <Tv className="w-4 h-4" />
            <span>1. Récepteur TV (Sur ma télé)</span>
          </button>
          <button
            ref={phoneTabRef}
            type="button"
            role="tab"
            aria-selected={activeTab === 'phone'}
            data-testid="cast-tab-phone"
            onClick={() => setActiveTab('phone')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'Left') {
                e.preventDefault();
                e.stopPropagation();
                setActiveTab('tv');
                tvTabRef.current?.focus({ preventScroll: true });
              }
            }}
            className={`min-h-[44px] py-2.5 px-4 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 border-b-2 transition-colors ${
              activeTab === 'phone'
                ? 'border-[#D9381E] text-[#121316] dark:text-white bg-white dark:bg-[#111316]'
                : 'border-transparent text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-white'
            }`}
          >
            <Smartphone className="w-4 h-4" />
            <span>2. Envoyer depuis mon téléphone</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {cast.errorMessage && (
            <div
              role="alert"
              data-testid="cast-error-alert"
              className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 font-medium"
            >
              {cast.errorMessage}
            </div>
          )}

          {feedbackMsg && (
            <div
              role="status"
              data-testid="cast-feedback-msg"
              className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-2"
            >
              <Check className="w-4 h-4 shrink-0" />
              <span>{feedbackMsg}</span>
            </div>
          )}

          {activeTab === 'tv' && (
            <div className="space-y-3">
              {cast.role !== 'tv' ? (
                <div className="p-4 sm:p-5 border border-[#DDDCD5] dark:border-[#242830] bg-[#FAF9F6] dark:bg-[#0D0F12] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="w-11 h-11 bg-[#D9381E]/15 border border-[#D9381E]/40 text-[#D9381E] flex items-center justify-center shrink-0 mt-0.5">
                      <Tv className="w-6 h-6" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-display text-xl sm:text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE] leading-tight">
                        Activer cette TV comme récepteur
                      </h3>
                      <p className="text-xs sm:text-sm text-[#5C5F66] dark:text-[#9EA2AC] leading-relaxed">
                        Générez un code TV à 6 chiffres et un QR Code. Toute vidéo envoyée depuis votre téléphone s’ouvrira automatiquement en plein écran.
                      </p>
                    </div>
                  </div>
                  <button
                    ref={startTvBtnRef}
                    type="button"
                    data-testid="cast-start-tv-btn"
                    data-tv-autofocus="true"
                    onClick={() => cast.startTvReceiver()}
                    className="min-h-[52px] px-6 bg-[#D9381E] hover:bg-[#B82D16] text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2.5 shrink-0 whitespace-nowrap transition-colors"
                  >
                    <Wifi className="w-5 h-5" />
                    <span>Démarrer le Récepteur TV</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3.5 items-center p-3.5 sm:p-4 border border-[#DDDCD5] dark:border-[#242830] bg-[#FAF9F6] dark:bg-[#0D0F12]">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-2.5 h-2.5 bg-emerald-500 animate-pulse" />
                      <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        {cast.connectionStatus === 'connected'
                          ? 'TV prête à recevoir'
                          : 'Connexion au serveur Cast…'}
                      </span>
                    </div>

                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] font-semibold">
                        Code d’appairage TV
                      </p>
                      <p
                        data-testid="cast-tv-code-display"
                        className="font-mono-num text-3xl sm:text-5xl font-bold tracking-[0.18em] text-[#121316] dark:text-white mt-0.5"
                      >
                        {cast.roomCode ? formatCastCodeDisplay(cast.roomCode) : '--- ---'}
                      </p>
                    </div>

                    <p className="text-xs text-[#5C5F66] dark:text-[#9EA2AC]">
                      Scannez le QR Code avec l’appareil photo de votre téléphone ou saisissez ces 6 chiffres dans <strong>Cast TV → Envoyer depuis mon téléphone</strong>.
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <span
                        data-testid="cast-tv-phone-count"
                        className="px-2.5 py-1 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-xs font-mono-num font-semibold text-[#121316] dark:text-[#F3F2EE] inline-flex items-center gap-1.5"
                      >
                        <Smartphone className="w-3.5 h-3.5 text-[#D9381E]" />
                        <span>
                          {cast.phoneCount} téléphone{cast.phoneCount > 1 ? 's' : ''} relié{cast.phoneCount > 1 ? 's' : ''}
                        </span>
                      </span>

                      {joinUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(joinUrl);
                            setCopiedLink(true);
                            window.setTimeout(() => setCopiedLink(false), 1800);
                          }}
                          className="px-3.5 min-h-[42px] border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] hover:border-[#D9381E] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] inline-flex items-center gap-1.5"
                        >
                          {copiedLink ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                          <span>{copiedLink ? 'Lien copié' : 'Copier le lien téléphone'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid="cast-stop-tv-btn"
                        onClick={cast.stopTvReceiver}
                        className="px-3.5 min-h-[42px] border border-[#DDDCD5] dark:border-[#2A2D34] hover:border-red-500 text-xs font-semibold text-[#5C5F66] dark:text-[#9699A0] hover:text-red-500"
                      >
                        Arrêter le récepteur
                      </button>
                    </div>
                  </div>

                  {qrDataUrl && (
                    <div className="mx-auto sm:mx-0 p-2.5 bg-white border border-[#DDDCD5] text-center space-y-1 shrink-0">
                      <img
                        src={qrDataUrl}
                        alt={`QR Code Xalam Cast TV ${cast.roomCode}`}
                        className="w-32 h-32 sm:w-36 sm:h-36 mx-auto"
                      />
                      <p className="text-[10px] font-mono-num uppercase tracking-wider text-[#5C5F66]">
                        Scanner avec le téléphone
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div className="p-3 border border-[#ECEAE3] dark:border-[#1E2128] text-xs text-[#5C5F66] dark:text-[#9699A0] space-y-1">
                <p className="font-semibold text-[#121316] dark:text-[#E5E7EB]">
                  Compatible avec toutes vos sources vidéo :
                </p>
                <p>
                  Vidéos stockées sur le téléphone (Galerie, WhatsApp, Téléchargements, carte SD), chaînes &amp; VOD Xalam Pro, YouTube, Vimeo, Dailymotion, Google Drive, liens directs MP4/MKV/M3U8 et serveur NAS local.
                </p>
              </div>
            </div>
          )}

          {activeTab === 'phone' && (
            <div className="space-y-4">
              <div className="p-4 border border-[#DDDCD5] dark:border-[#242830] bg-[#FAF9F6] dark:bg-[#0D0F12] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
                    Étape 1 · Relier votre TV
                  </span>
                  {isPhonePaired && (
                    <span
                      data-testid="cast-phone-connected-badge"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                    >
                      <span className="w-2 h-2 bg-emerald-500" />
                      <span>Relié à TV {formatCastCodeDisplay(cast.roomCode)}</span>
                    </span>
                  )}
                </div>

                {!isPhonePaired ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      cast.connectToTv(codeInput);
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={7}
                      data-testid="cast-code-input"
                      value={codeInput}
                      onChange={(e) => setCodeInput(normalizeCastCode(e.target.value))}
                      placeholder="Code TV à 6 chiffres (ex. 482917)"
                      className="flex-1 h-10 px-3 font-mono-num text-sm tracking-widest border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                    />
                    <button
                      type="submit"
                      data-testid="cast-connect-tv-btn"
                      disabled={cast.connectionStatus === 'connecting'}
                      className="h-10 px-5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap"
                    >
                      {cast.connectionStatus === 'connecting' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Wifi className="w-4 h-4" />
                      )}
                      <span>Connecter la TV</span>
                    </button>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#5C5F66] dark:text-[#9EA2AC]">
                      {cast.tvOnline
                        ? `Téléviseur prêt (« ${cast.tvName} »). Choisissez une vidéo ci-dessous.`
                        : 'Téléviseur temporairement déconnecté — reconnexion automatique…'}
                    </span>
                    <button
                      type="button"
                      onClick={cast.disconnectFromTv}
                      className="px-2.5 py-1 border border-[#DDDCD5] dark:border-[#2A2D34] hover:border-red-500 text-xs font-medium text-[#5C5F66] dark:text-[#9699A0] hover:text-red-500"
                    >
                      Changer de TV
                    </button>
                  </div>
                )}
              </div>

              {currentWatching && (
                <div className="p-3.5 border border-[#DDDCD5] dark:border-[#242830] bg-white dark:bg-[#14171C] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-3">
                    <Radio className="w-5 h-5 text-[#D9381E] shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono-num uppercase tracking-wider text-[#D9381E] font-semibold">
                        En lecture sur cet appareil
                      </p>
                      <p className="text-sm font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">
                        {currentWatching.title}
                      </p>
                      <p className="text-[11px] text-[#5C5F66] dark:text-[#9699A0] truncate">
                        {currentWatching.subtitle}
                        {currentWatching.currentTime > 5
                          ? ` · Reprendre à ${formatCastClock(currentWatching.currentTime)}`
                          : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="cast-current-watching-btn"
                    disabled={!isPhonePaired}
                    onClick={handleCastCurrentWatching}
                    className="h-9 px-4 bg-[#D9381E] hover:bg-[#B82D16] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Envoyer sur la TV</span>
                  </button>
                </div>
              )}

              <div className="p-4 border border-[#DDDCD5] dark:border-[#242830] bg-white dark:bg-[#14171C] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <HardDrive className="w-4 h-4 text-[#D9381E]" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
                      Vidéo stockée sur mon téléphone (Galerie / Fichiers / SD)
                    </h3>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,.mkv,.ts,.mov,.mp4,.webm"
                  onChange={handleSelectLocalFile}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-3.5 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0D0F12] hover:border-[#D9381E] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] inline-flex items-center gap-2"
                  >
                    <Film className="w-3.5 h-3.5 text-[#D9381E]" />
                    <span>{selectedFile ? 'Changer de vidéo' : 'Choisir une vidéo sur mon appareil'}</span>
                  </button>

                  {selectedFile && (
                    <span className="text-xs text-[#5C5F66] dark:text-[#9EA2AC] truncate max-w-[260px]">
                      {selectedFile.name} ({(selectedFile.size / (1024 * 1024)).toFixed(1)} Mo)
                    </span>
                  )}
                </div>

                {selectedFile && selectedFileUrl && (
                  <div className="space-y-2.5 pt-2 border-t border-[#ECEAE3] dark:border-[#1E2128]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!supportsWebRtcCapture}
                        onClick={() => setLocalTransport('webrtc')}
                        className={`p-2.5 text-left border text-xs transition-colors ${
                          localTransport === 'webrtc'
                            ? 'border-[#D9381E] bg-[#D9381E]/10 text-[#121316] dark:text-white'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] text-[#5C5F66] dark:text-[#9699A0]'
                        } disabled:opacity-45`}
                      >
                        <span className="block font-semibold">Direct Wi-Fi P2P (WebRTC)</span>
                        <span className="block text-[11px] opacity-80">
                          Taille illimitée, zéro upload cloud, lecture instantanée
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setLocalTransport('upload')}
                        className={`p-2.5 text-left border text-xs transition-colors ${
                          localTransport === 'upload'
                            ? 'border-[#D9381E] bg-[#D9381E]/10 text-[#121316] dark:text-white'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] text-[#5C5F66] dark:text-[#9699A0]'
                        }`}
                      >
                        <span className="block font-semibold">Mode Compatibilité / Seek TV</span>
                        <span className="block text-[11px] opacity-80">
                          Idéal iPhone/Safari &amp; avance rapide TV (jusqu’à 30 Mo)
                        </span>
                      </button>
                    </div>

                    <video
                      ref={localVideoRef}
                      src={selectedFileUrl}
                      controls
                      playsInline
                      className="w-full max-h-44 bg-black border border-[#DDDCD5] dark:border-[#242830]"
                    />

                    {cast.uploadProgress !== null && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono-num text-[#5C5F66] dark:text-[#9699A0]">
                          <span>Transfert vers la TV…</span>
                          <span>{cast.uploadProgress}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-[#ECEAE3] dark:bg-[#22252A]">
                          <div
                            className="h-full bg-[#D9381E] transition-all"
                            style={{ width: `${cast.uploadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      data-testid="cast-send-local-file-btn"
                      disabled={!isPhonePaired || sendingLocal}
                      onClick={() => void handleSendLocalFile()}
                      className="w-full h-10 bg-[#D9381E] hover:bg-[#B82D16] disabled:opacity-45 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
                    >
                      {sendingLocal ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Upload className="w-4 h-4" />
                      )}
                      <span>Diffuser cette vidéo sur ma TV</span>
                    </button>
                  </div>
                )}
              </div>

              <form
                onSubmit={handleSendUrl}
                className="p-4 border border-[#DDDCD5] dark:border-[#242830] bg-white dark:bg-[#14171C] space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-[#D9381E]" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
                    N’importe quel lien Web / YouTube / NAS / M3U8 / MP4 / Drive
                  </h3>
                </div>

                <input
                  type="text"
                  data-testid="cast-url-input"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://youtu.be/... ou http://192.168.1.50/film.mp4 ou lien .m3u8"
                  className="w-full h-9 px-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    data-testid="cast-title-input"
                    value={titleInput}
                    onChange={(e) => setTitleInput(e.target.value)}
                    placeholder="Titre à afficher sur la TV (optionnel)"
                    className="flex-1 h-9 px-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                  />
                  <button
                    type="submit"
                    data-testid="cast-send-url-btn"
                    disabled={!isPhonePaired || !urlInput.trim()}
                    className="h-9 px-4 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] hover:opacity-90 disabled:opacity-45 text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Envoyer sur la TV</span>
                  </button>
                </div>
              </form>

              {isPhonePaired && tvActiveMedia && (
                <div
                  data-testid="cast-phone-remote"
                  className="p-4 border-2 border-[#D9381E] bg-[#111316] text-white space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-mono-num uppercase tracking-wider text-[#FF5A36] font-semibold">
                        Télécommande TV en direct
                      </p>
                      <p className="text-sm font-semibold truncate">{tvActiveMedia.title}</p>
                    </div>
                    <button
                      type="button"
                      data-testid="cast-remote-stop-btn"
                      onClick={() => cast.sendRemoteCommand('stop')}
                      className="h-8 px-3 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Arrêter TV</span>
                    </button>
                  </div>

                  {tvActiveMedia.duration > 0 && tvActiveMedia.mediaKind !== 'webrtc' && (
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] font-mono-num text-white/75">
                        {formatCastClock(tvActiveMedia.currentTime || 0)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={Math.floor(tvActiveMedia.duration)}
                        value={Math.min(
                          Math.floor(tvActiveMedia.currentTime || 0),
                          Math.floor(tvActiveMedia.duration)
                        )}
                        onChange={(e) => cast.sendRemoteCommand('seek', Number(e.target.value))}
                        className="flex-1 accent-[#D9381E]"
                        aria-label="Position sur la TV"
                      />
                      <span className="text-[11px] font-mono-num text-white/75">
                        {formatCastClock(tvActiveMedia.duration)}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid="cast-remote-toggle-btn"
                        onClick={() => cast.sendRemoteCommand('toggle')}
                        className="h-9 px-3.5 bg-white text-black hover:bg-white/90 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        {tvActiveMedia.isPlaying !== false ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                        <span>{tvActiveMedia.isPlaying !== false ? 'Pause' : 'Lecture'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => cast.sendRemoteCommand('seekBy', -15)}
                        className="h-9 px-2.5 border border-white/20 hover:bg-white/10 text-xs font-mono-num inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>-15s</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => cast.sendRemoteCommand('seekBy', 15)}
                        className="h-9 px-2.5 border border-white/20 hover:bg-white/10 text-xs font-mono-num inline-flex items-center gap-1"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>+15s</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => cast.sendRemoteCommand('mute')}
                        className="h-9 px-2.5 border border-white/20 hover:bg-white/10 text-xs inline-flex items-center"
                        aria-label="Couper ou remettre le son de la TV"
                      >
                        {tvActiveMedia.isMuted ? (
                          <VolumeX className="w-4 h-4 text-[#FF5A36]" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((tvActiveMedia.volume ?? 0.9) * 100)}
                        onChange={(e) =>
                          cast.sendRemoteCommand('volume', Number(e.target.value) / 100)
                        }
                        className="w-20 accent-[#D9381E]"
                        aria-label="Volume TV"
                      />
                      <button
                        type="button"
                        onClick={() => cast.sendRemoteCommand('fullscreen')}
                        className="h-9 px-2.5 border border-white/20 hover:bg-white/10 text-xs inline-flex items-center"
                        aria-label="Plein écran sur la TV"
                      >
                        <Maximize className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-2.5 border-t border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0D0F12] flex items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] truncate">
            {cast.role === 'tv' && cast.roomCode
              ? `Récepteur TV actif en arrière-plan · Code ${formatCastCodeDisplay(cast.roomCode)}`
              : isPhonePaired
                ? `Téléphone relié à TV ${formatCastCodeDisplay(cast.roomCode)}`
                : 'Aucune donnée stockée durablement — session temps réel privée'}
          </p>
          <button
            type="button"
            data-testid="cast-modal-close-footer"
            onClick={onClose}
            className="px-5 h-10 sm:h-11 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Fermer</span>
          </button>
        </div>
      </div>
    </div>
  );
};
