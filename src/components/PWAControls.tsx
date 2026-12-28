import React, { useEffect, useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { canPromptInstall, isInstalled, isIOS, installApp } = usePWAInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (canPromptInstall) {
      await installApp();
    } else {
      setShowInstructions(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Installer StadeTV Pro comme application"
        className={`border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-[#121316] dark:text-[#E5E7EB] hover:border-[#D9381E] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
          compact ? 'px-2.5 h-8 text-[11px] font-medium' : 'px-2.5 h-7 text-[11px] font-medium'
        }`}
      >
        <Download className="w-3 h-3 text-[#D9381E]" />
        <span>Installer</span>
      </button>

      {showInstructions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Installer l’application StadeTV Pro"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowInstructions(false);
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#2A2D34] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[#ECEAE3] dark:border-[#1E2127] pb-3">
              <h3 className="font-display text-xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
                Installer StadeTV Pro (PWA)
              </h3>
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                aria-label="Fermer"
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-[#5C5F66]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="text-xs text-[#5C5F66] dark:text-[#9699A0] space-y-2 leading-relaxed">
                <p>Sur iPhone ou iPad (Safari) :</p>
                <p className="flex items-center gap-1.5">
                  1. Appuyez sur le bouton <Share className="w-3.5 h-3.5 inline text-[#D9381E]" /> <strong>Partager</strong> en bas de l’écran.
                </p>
                <p>2. Sélectionnez <strong>Sur l’écran d’accueil</strong> puis confirmez.</p>
              </div>
            ) : (
              <div className="text-xs text-[#5C5F66] dark:text-[#9699A0] space-y-2 leading-relaxed">
                <p>
                  StadeTV Pro est une application web progressive installable (mode plein écran sans barre d’adresse) :
                </p>
                <p>
                  • Sur <strong>Android / Chrome / Edge</strong> : ouvrez le menu du navigateur (⋮) puis choisissez <strong>Installer l’application</strong> ou <strong>Ajouter à l’écran d’accueil</strong>.
                </p>
                <p>
                  • Sur <strong>PC / Mac</strong> : cliquez sur l’icône d’installation dans la barre d’adresse de Chrome ou Edge.
                </p>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowInstructions(false)}
                className="px-4 h-9 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] text-xs font-semibold"
              >
                Compris
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  useEffect(() => {
    const onOffline = () => setIsOffline(true);
    const onOnline = () => setIsOffline(false);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="px-4 py-2 bg-[#D9381E] text-white text-xs font-medium flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode hors ligne détecté — L’interface reste accessible, reconnectez-vous pour les flux en direct.</span>
    </div>
  );
};
