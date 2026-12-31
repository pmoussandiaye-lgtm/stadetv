import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Loader2, Smartphone, X } from 'lucide-react';
import { buildCastJoinUrl, formatCastCodeDisplay, resolveXalamBackendOrigin } from '../utils/castHelpers';
import type { UseXalamCastReturn } from '../hooks/useXalamCast';
import { CastPhoneView } from './CastPhoneView';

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

/** Cast: a TV shows its code at once, a phone goes straight to "send a video". */
export const CastStudioModal: React.FC<CastStudioModalProps> = ({
  cast,
  initialTab = 'tv',
  initialJoinCode = null,
  initialSharedUrl = null,
  initialSharedTitle = null,
  currentWatching = null,
  onClose,
}) => {
  const [view, setView] = useState<'tv' | 'phone'>(
    initialJoinCode || initialSharedUrl || cast.role === 'phone' ? 'phone' : cast.role === 'tv' ? 'tv' : initialTab
  );
  const [qrDataUrl, setQrDataUrl] = useState('');
  const isTvReady = cast.role === 'tv' && cast.connectionStatus === 'connected' && Boolean(cast.roomCode);

  // Opening Cast on a TV is asking for the code: no extra button to press
  const { role, startTvReceiver } = cast;
  useEffect(() => {
    if (view === 'tv' && role === 'idle') startTvReceiver();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    if (cast.role !== 'tv' || !cast.roomCode) return setQrDataUrl('');
    let active = true;
    QRCode.toDataURL(buildCastJoinUrl(resolveXalamBackendOrigin(), cast.roomCode), {
      width: 480,
      margin: 2,
      color: { dark: '#111316', light: '#FFFFFF' },
    })
      .then((dataUrl) => active && setQrDataUrl(dataUrl))
      .catch(() => active && setQrDataUrl(''));
    return () => {
      active = false;
    };
  }, [cast.role, cast.roomCode]);

  const switchView = () => {
    if (view === 'tv') {
      cast.stopTvReceiver();
      setView('phone');
    } else {
      cast.disconnectFromTv();
      setView('tv');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Cast"
      data-testid="xalam-cast-modal"
      className="fixed inset-0 z-50 overflow-y-auto bg-[#0A0C0F] text-[#F3F2EE] px-5 sm:px-[5vw] py-5 sm:py-[4.5vh]"
    >
      <div className={`mx-auto min-h-full flex flex-col gap-5 ${view === 'phone' ? 'max-w-md' : 'max-w-5xl'}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-semibold">{view === 'phone' ? 'Envoyer sur la TV' : 'Cast TV'}</h2>
          <button
            type="button"
            aria-label="Fermer"
            data-testid="cast-modal-close-header"
            onClick={onClose}
            className="w-12 h-12 inline-flex items-center justify-center bg-[#171B22]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {cast.errorMessage && (
          <p role="alert" data-testid="cast-error-alert" className="p-4 bg-[#2A1D12] text-sm">
            {cast.errorMessage}
          </p>
        )}

        {view === 'phone' ? (
          <CastPhoneView
            cast={cast}
            initialCode={initialJoinCode || (cast.role === 'phone' ? cast.roomCode : '')}
            initialUrl={initialSharedUrl || ''}
            initialTitle={initialSharedTitle || ''}
            currentWatching={currentWatching}
          />
        ) : (
          <div className="flex-1 grid sm:grid-cols-[1fr_auto] items-center gap-8">
            <div className="space-y-5">
              <ol className="space-y-2.5 text-lg leading-snug list-decimal pl-6 marker:text-[#FF5A36] marker:font-semibold">
                <li>Scannez ce code avec l’appareil photo du téléphone.</li>
                <li>Choisissez une vidéo : elle s’ouvre ici.</li>
              </ol>
              <div>
                <p className="text-sm text-[#C8CBD2]">Ou tapez ce code dans Cast TV, sur le téléphone</p>
                <p data-testid="cast-tv-code-display" className="font-mono-num text-6xl font-bold tracking-[0.1em] mt-1">
                  {isTvReady ? formatCastCodeDisplay(cast.roomCode) : <Loader2 aria-label="Connexion" className="w-12 h-12 animate-spin text-[#9BA0AB]" />}
                </p>
              </div>
              <p data-testid="cast-tv-phone-count" className="text-base inline-flex items-center gap-2.5">
                {cast.phoneCount > 0 ? <Check className="w-5 h-5 text-emerald-400" /> : <Smartphone className="w-5 h-5 text-[#9BA0AB]" />}
                {cast.phoneCount > 0
                  ? `${cast.phoneCount} téléphone${cast.phoneCount > 1 ? 's' : ''} relié${cast.phoneCount > 1 ? 's' : ''}. Choisissez une vidéo dessus.`
                  : 'En attente du téléphone…'}
              </p>
              {cast.role === 'tv' && (
                <div className="flex flex-wrap gap-3">
                  <button type="button" data-tv-autofocus="true" onClick={onClose} className="h-12 px-6 bg-[#D9381E] text-white text-sm font-semibold">
                    Continuer à regarder
                  </button>
                  <button
                    type="button"
                    data-testid="cast-stop-tv-btn"
                    onClick={() => {
                      cast.stopTvReceiver();
                      onClose();
                    }}
                    className="h-12 px-6 bg-[#171B22] text-sm font-semibold"
                  >
                    Arrêter le Cast
                  </button>
                </div>
              )}
            </div>
            {qrDataUrl && <img src={qrDataUrl} alt="Code à scanner avec le téléphone" className="w-[min(46vh,300px)] h-[min(46vh,300px)] mx-auto bg-white" />}
          </div>
        )}

        <button type="button" data-testid="cast-switch-view" onClick={switchView} className="self-start min-h-[44px] text-sm text-[#C8CBD2] underline underline-offset-4 text-left">
          {view === 'phone' ? 'Cet appareil est l’écran ? Afficher son code' : 'Envoyer plutôt depuis cet appareil'}
        </button>
      </div>
    </div>
  );
};
