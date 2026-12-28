import React, { useState } from 'react';
import { Cloud, CloudOff, LogIn, LogOut, RefreshCw, X } from 'lucide-react';
import type { User } from 'firebase/auth';

interface AccountModalProps {
  user: User | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: string | null;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onManualSync: () => Promise<void>;
  onClose: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  user,
  syncStatus,
  lastSyncedAt,
  onSignInGoogle,
  onSignOut,
  onManualSync,
  onClose,
}) => {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSignIn = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await onSignInGoogle();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible d’ouvrir la connexion Google dans ce navigateur.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await onSignOut();
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await onManualSync();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de synchronisation Cloud.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Synchronisation Cloud Multi-Appareils"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#2A2D34] shadow-2xl">
        <div className="px-5 py-4 border-b border-[#DDDCD5] dark:border-[#22252A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {user ? (
              <Cloud className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <CloudOff className="w-5 h-5 text-[#5C5F66]" />
            )}
            <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
              Synchronisation Cloud
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-[#5C5F66] hover:bg-[#F3F2EE] dark:hover:bg-[#1C1F25]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg && (
            <div role="alert" className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {user ? (
            <div className="space-y-4">
              <div className="p-3.5 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0B0C0E] flex items-center gap-3">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Profil'}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 object-cover border border-[#DDDCD5] dark:border-[#2A2D34]"
                  />
                ) : (
                  <div className="w-10 h-10 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] flex items-center justify-center font-display text-lg font-bold">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">
                    {user.displayName || 'Utilisateur StadeTV Pro'}
                  </p>
                  <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] truncate">{user.email}</p>
                </div>
              </div>

              <div className="text-xs text-[#5C5F66] dark:text-[#9699A0] space-y-1.5">
                <p>
                  <strong className="text-[#121316] dark:text-[#F3F2EE]">Données synchronisées :</strong> dossiers favoris, chaînes récentes, alertes matchs, positions de reprise Replay/VOD, thème, mode TV et empreinte PIN.
                </p>
                <p className="text-[11px] font-mono-num">
                  État :{' '}
                  {syncStatus === 'syncing'
                    ? 'Synchronisation...'
                    : syncStatus === 'error'
                      ? 'Erreur réseau'
                      : lastSyncedAt
                        ? `Synchronisé à ${new Date(lastSyncedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                        : 'Prêt'}
                </p>
                <p className="text-[11px] text-[#7E828C]">
                  Sécurité : les mots de passe Xtream ne sont jamais envoyés ni stockés dans le cloud.
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#ECEAE3] dark:border-[#1E2127]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSyncNow}
                  className="px-3.5 h-9 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy || syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  Synchroniser
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="px-3.5 h-9 text-xs font-semibold text-[#D9381E] hover:underline inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Déconnexion
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] leading-relaxed">
                Connectez votre compte Google pour retrouver automatiquement vos favoris, votre historique récent, vos alertes matchs et votre code PIN parental sur Smart TV, smartphone et ordinateur.
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={handleSignIn}
                className="w-full h-11 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                <span>{busy ? 'Connexion en cours...' : 'Continuer avec Google'}</span>
              </button>

              <p className="text-[11px] text-[#7E828C]">
                Sans connexion, toutes vos données restent enregistrées localement sur cet appareil.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
