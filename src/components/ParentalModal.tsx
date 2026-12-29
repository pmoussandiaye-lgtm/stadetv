import React, { useState } from 'react';
import { Check, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import type { ParentalConfig, ParentalLockTarget } from '../types/iptv';
import { hashParentalPin, isValidFourDigitPin, verifyParentalPin } from '../utils/iptvFeatures';

const LOCKABLE_SCOPES: ParentalLockTarget[] = [
  'Islamique',
  'Sport',
  'Actualités',
  'Cinéma & Séries',
  'Documentaires',
  'Divertissement',
  'Musique',
  'Jeunesse',
  'VOD',
  'Sources M3U',
];

interface ParentalModalProps {
  mode: 'settings' | 'unlock';
  unlockTargetLabel?: string;
  config: ParentalConfig;
  sessionUnlocked: boolean;
  onUpdateConfig: (next: ParentalConfig) => void;
  onSessionUnlock: () => void;
  onSessionLock: () => void;
  onClose: () => void;
}

export const ParentalModal: React.FC<ParentalModalProps> = ({
  mode,
  unlockTargetLabel,
  config,
  sessionUnlocked,
  onUpdateConfig,
  onSessionUnlock,
  onSessionLock,
  onClose,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const ok = await verifyParentalPin(pinInput, config.pinHash);
    if (!ok) {
      setError('Code PIN incorrect (4 chiffres requis).');
      setPinInput('');
      return;
    }
    onSessionUnlock();
    onClose();
  };

  const handleSaveNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (config.enabled && config.pinHash && !sessionUnlocked) {
      const ok = await verifyParentalPin(currentPin, config.pinHash);
      if (!ok) {
        setError('Code PIN actuel incorrect.');
        return;
      }
    }

    if (!isValidFourDigitPin(pinInput)) {
      setError('Veuillez saisir exactement 4 chiffres (0 à 9).');
      return;
    }
    if (pinInput !== confirmPin) {
      setError('Les deux codes PIN ne correspondent pas.');
      return;
    }

    const hash = await hashParentalPin(pinInput);
    onUpdateConfig({
      ...config,
      enabled: true,
      pinHash: hash,
      lockedCategories:
        config.lockedCategories.length > 0 ? config.lockedCategories : ['Sources M3U'],
    });
    setPinInput('');
    setConfirmPin('');
    setCurrentPin('');
    setNotice('Code PIN enregistré et chiffré (SHA-256).');
  };

  const handleDisableParental = async () => {
    setError('');
    if (!sessionUnlocked && config.pinHash) {
      const ok = await verifyParentalPin(currentPin, config.pinHash);
      if (!ok) {
        setError('Saisissez le code PIN actuel pour désactiver le contrôle parental.');
        return;
      }
    }
    onUpdateConfig({
      enabled: false,
      pinHash: '',
      lockedCategories: [],
      lockedChannelIds: [],
    });
    setCurrentPin('');
    setNotice('Contrôle parental désactivé.');
  };

  const toggleScope = (scope: ParentalLockTarget) => {
    const exists = config.lockedCategories.includes(scope);
    const next = exists
      ? config.lockedCategories.filter((c) => c !== scope)
      : [...config.lockedCategories, scope];
    onUpdateConfig({ ...config, lockedCategories: next });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'unlock' ? 'Déverrouillage parental' : 'Contrôle parental par code PIN'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#2A2D34] shadow-2xl">
        <div className="px-5 py-4 border-b border-[#DDDCD5] dark:border-[#22252A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {mode === 'unlock' ? (
              <Lock className="w-5 h-5 text-[#D9381E]" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-[#D9381E]" />
            )}
            <h2 className="font-display text-xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
              {mode === 'unlock' ? 'Contenu verrouillé' : 'Contrôle Parental (Code PIN)'}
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
          {error && (
            <div role="alert" className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300 font-medium">
              {error}
            </div>
          )}
          {notice && (
            <div role="status" className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {mode === 'unlock' ? (
            <form onSubmit={handleUnlockSubmit} className="space-y-4">
              <p className="text-xs text-[#5C5F66] dark:text-[#9699A0]">
                L’accès à <strong className="text-[#121316] dark:text-[#F3F2EE]">{unlockTargetLabel || 'ce contenu'}</strong> est protégé par le contrôle parental. Saisissez votre code PIN à 4 chiffres.
              </p>

              <div>
                <label htmlFor="pin-unlock-input" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  Code PIN (4 chiffres)
                </label>
                <input
                  id="pin-unlock-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full h-12 px-4 text-center text-2xl font-mono-num tracking-[0.5em] border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 h-10 border border-[#DDDCD5] dark:border-[#2A2D34] text-xs font-semibold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-5 h-10 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Déverrouiller la session
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-5">
              <div className="p-3.5 border border-[#DDDCD5] dark:border-[#22252A] bg-[#FAF9F6] dark:bg-[#0B0C0E] flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    Statut : {config.enabled ? 'Protection active' : 'Désactivé'}
                  </p>
                  <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] mt-0.5">
                    {config.enabled
                      ? sessionUnlocked
                        ? 'Session temporairement déverrouillée.'
                        : `${config.lockedCategories.length} section(s) verrouillée(s) par PIN.`
                      : 'Définissez un code PIN à 4 chiffres pour restreindre certaines catégories.'}
                  </p>
                </div>
                {config.enabled && (
                  <button
                    type="button"
                    onClick={sessionUnlocked ? onSessionLock : onSessionUnlock}
                    disabled={!sessionUnlocked}
                    className={`px-3 h-8 text-[11px] font-semibold border whitespace-nowrap ${
                      sessionUnlocked
                        ? 'border-[#D9381E] bg-[#D9381E] text-white'
                        : 'border-[#DDDCD5] dark:border-[#2A2D34] text-[#7E828C] opacity-70'
                    }`}
                  >
                    {sessionUnlocked ? 'Reverrouiller' : 'Verrouillé'}
                  </button>
                )}
              </div>

              {config.enabled && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    Catégories &amp; zones protégées par le PIN
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {LOCKABLE_SCOPES.map((scope) => {
                      const locked = config.lockedCategories.includes(scope);
                      return (
                        <button
                          key={scope}
                          type="button"
                          onClick={() => toggleScope(scope)}
                          aria-pressed={locked}
                          className={`px-2.5 py-2 border text-xs font-medium text-left flex items-center justify-between gap-1.5 transition-colors ${
                            locked
                              ? 'border-[#D9381E] bg-[#D9381E]/10 text-[#121316] dark:text-[#F3F2EE] font-semibold'
                              : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                          }`}
                        >
                          <span className="truncate">{scope}</span>
                          {locked && <Lock className="w-3 h-3 text-[#D9381E] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <form onSubmit={handleSaveNewPin} className="space-y-3 pt-3 border-t border-[#ECEAE3] dark:border-[#1E2127]">
                <p className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                  {config.enabled ? 'Modifier le code PIN' : 'Activer le code PIN'}
                </p>

                {config.enabled && !sessionUnlocked && (
                  <div>
                    <label htmlFor="pin-current" className="block text-[11px] text-[#5C5F66] dark:text-[#9699A0] mb-1">
                      Code PIN actuel
                    </label>
                    <input
                      id="pin-current"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="••••"
                      className="w-full h-9 px-3 text-sm font-mono-num tracking-widest border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pin-new" className="block text-[11px] text-[#5C5F66] dark:text-[#9699A0] mb-1">
                      Nouveau PIN (4 chiffres)
                    </label>
                    <input
                      id="pin-new"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="1234"
                      className="w-full h-9 px-3 text-sm font-mono-num tracking-widest border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E]"
                    />
                  </div>
                  <div>
                    <label htmlFor="pin-confirm" className="block text-[11px] text-[#5C5F66] dark:text-[#9699A0] mb-1">
                      Confirmer le PIN
                    </label>
                    <input
                      id="pin-confirm"
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={confirmPin}
                      onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="1234"
                      className="w-full h-9 px-3 text-sm font-mono-num tracking-widest border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {config.enabled ? (
                    <button
                      type="button"
                      onClick={handleDisableParental}
                      className="text-xs font-semibold text-[#D9381E] hover:underline"
                    >
                      Désactiver le contrôle parental
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#7E828C]">Empreinte SHA-256 sécurisée</span>
                  )}

                  <button
                    type="submit"
                    className="px-4 h-9 bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] text-xs font-semibold"
                  >
                    {config.enabled ? 'Mettre à jour le PIN' : 'Activer la protection'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
