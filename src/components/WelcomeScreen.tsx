import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  KeyRound,
  Loader2,
  Monitor,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  Settings,
  Sun,
  Trash2,
} from 'lucide-react';
import type { AutoLaunchMode, PlaylistSource, SportsChannel, ThemeMode } from '../types/iptv';
import { formatXtreamExpiration, parseXtreamUrlCredentials } from '../utils/iptvFeatures';
import { connectXtreamAccount, type XtreamVodImportPayload } from '../utils/xtreamImport';
import type { PromoShowcaseConfig } from '../utils/promoApps';
import { XalamBrandMark } from './XalamWatermark';
import { PromoShowcaseSection } from './PromoShowcaseSection';

interface WelcomeScreenProps {
  builtinChannelCount: number;
  builtinVodCount: number;
  xtreamSources: PlaylistSource[];
  xtreamChannelCounts: Record<string, number>;
  refreshableSourceIds: Set<string>;
  refreshingSourceId: string | null;
  autoLaunchMode: AutoLaunchMode;
  themeMode: ThemeMode;
  promoShowcase: PromoShowcaseConfig;
  onOpenPromoSettings: () => void;
  onOpenSettings: () => void;
  onCycleTheme: () => void;
  onEnterAppCatalog: (rememberChoice: boolean) => void;
  onEnterSavedXtreamOnly: (sourceId: string, rememberChoice: boolean) => void;
  onRefreshXtreamSource: (sourceId: string) => Promise<void>;
  onForgetLocalXtreamCreds: (sourceId: string) => void;
  onConnectXtreamOnly: (
    source: PlaylistSource,
    channels: SportsChannel[],
    vodPayload: XtreamVodImportPayload,
    rememberLocalCreds: boolean,
    rememberChoice: boolean
  ) => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  builtinChannelCount,
  builtinVodCount,
  xtreamSources,
  xtreamChannelCounts,
  refreshableSourceIds,
  refreshingSourceId,
  autoLaunchMode,
  themeMode,
  promoShowcase,
  onOpenPromoSettings,
  onOpenSettings,
  onCycleTheme,
  onEnterAppCatalog,
  onEnterSavedXtreamOnly,
  onRefreshXtreamSource,
  onForgetLocalXtreamCreds,
  onConnectXtreamOnly,
}) => {
  const hasSavedXtream = xtreamSources.length > 0;
  const [showNewXtreamForm, setShowNewXtreamForm] = useState(!hasSavedXtream);
  const [rememberChoice, setRememberChoice] = useState(autoLaunchMode !== 'ask');
  const [rememberLocalCreds, setRememberLocalCreds] = useState(true);

  const [xtreamName, setXtreamName] = useState('');
  const [xtreamServer, setXtreamServer] = useState('');
  const [xtreamUser, setXtreamUser] = useState('');
  const [xtreamPass, setXtreamPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const primaryTvButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    window.requestAnimationFrame(() => {
      primaryTvButtonRef.current?.focus();
    });
  }, []);

  const handleSubmitXtream = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    setBusy(true);
    try {
      const result = await connectXtreamAccount({
        name: xtreamName,
        serverUrl: xtreamServer,
        username: xtreamUser,
        password: xtreamPass,
      });
      setXtreamPass('');
      onConnectXtreamOnly(
        result.source,
        result.channels,
        result.vodPayload,
        rememberLocalCreds,
        rememberChoice
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de joindre le serveur Xtream Codes.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F2EE] dark:bg-[#08090B] text-[#121316] dark:text-[#F3F2EE]">
      <header className="h-14 border-b border-[#DDDCD5] dark:border-[#22252A] bg-white/95 dark:bg-[#08090B]/95">
        <div className="h-full max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <span className="font-display text-2xl font-bold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE] whitespace-nowrap shrink-0 inline-flex items-center gap-2.5">
            <XalamBrandMark className="w-6 h-6 shrink-0" />
            <span className="inline-flex items-baseline gap-1">
              <span>Xalam</span>
              <span className="text-[#FF5A36]">Pro</span>
            </span>
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 h-9 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-xs font-medium text-[#121316] dark:text-[#E5E7EB] hover:border-[#D9381E] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Paramètres</span>
            </button>
            <button
              type="button"
              onClick={onCycleTheme}
              title="Basculer le thème (Auto / Sombre / Clair)"
              className="px-3 h-9 border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#14171C] text-xs font-medium text-[#121316] dark:text-[#E5E7EB] hover:bg-[#ECEAE3] dark:hover:bg-[#1E222A] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              {themeMode === 'dark' ? (
                <Moon className="w-3.5 h-3.5 text-[#D9381E]" />
              ) : themeMode === 'light' ? (
                <Sun className="w-3.5 h-3.5 text-amber-600" />
              ) : (
                <Monitor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{themeMode === 'auto' ? 'Auto' : themeMode === 'dark' ? 'Sombre' : 'Clair'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 flex flex-col justify-center">
        <div className="mb-5 sm:mb-6 max-w-2xl">
          <p className="text-xs font-mono-num text-[#5C5F66] dark:text-[#9699A0] tracking-wide mb-1.5">
            Sénégal · Afrique · Europe · Direct &amp; VOD
          </p>
          <h1 className="font-display text-5xl sm:text-6xl font-bold tracking-tight text-[#121316] dark:text-[#F3F2EE] leading-none text-balance">
            Na ga def !
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-[#5C5F66] dark:text-[#A4A8B1] leading-relaxed">
            Choisissez comment ouvrir Xalam Pro : avec les chaînes intégrées de l’application ou uniquement votre code Xtream Codes.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {/* Option 1: App built-in catalog */}
          <section
            aria-labelledby="welcome-app-title"
            className="flex flex-col justify-between bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#242830] p-5 sm:p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#ECEAE3] dark:border-[#1E2128]">
                <span className="font-mono-num text-xs font-semibold text-[#D9381E]">
                  01. Catalogue complet
                </span>
                <Radio className="w-4 h-4 text-[#D9381E]" aria-hidden="true" />
              </div>

              <h2
                id="welcome-app-title"
                className="mt-5 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#121316] dark:text-[#F3F2EE]"
              >
                Données de l’application
              </h2>
              <p className="mt-2 text-sm text-[#5C5F66] dark:text-[#9EA2AC] leading-relaxed">
                Accédez directement aux chaînes gratuites vérifiées, aux matchs en direct, à la mosaïque multi-écran et au catalogue VOD intégré.
              </p>

              <dl className="mt-6 divide-y divide-[#ECEAE3] dark:divide-[#1E2128] border-y border-[#ECEAE3] dark:border-[#1E2128] text-sm">
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <dt className="text-[#5C5F66] dark:text-[#9699A0]">Chaînes en direct</dt>
                  <dd className="font-mono-num font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    {builtinChannelCount} chaînes vérifiées
                  </dd>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <dt className="text-[#5C5F66] dark:text-[#9699A0]">Bouquets inclus</dt>
                  <dd className="text-right font-medium text-[#121316] dark:text-[#F3F2EE]">
                    Sénégal, Sport, Info, Cinéma
                  </dd>
                </div>
                <div className="py-3 flex items-baseline justify-between gap-4">
                  <dt className="text-[#5C5F66] dark:text-[#9699A0]">Films &amp; Séries VOD</dt>
                  <dd className="font-mono-num font-semibold text-[#121316] dark:text-[#F3F2EE]">
                    {builtinVodCount} programmes
                  </dd>
                </div>
              </dl>
            </div>

            <div className="mt-7">
              <button
                ref={!hasSavedXtream ? primaryTvButtonRef : undefined}
                type="button"
                onClick={() => onEnterAppCatalog(rememberChoice)}
                className="w-full min-h-[48px] px-5 py-3 bg-[#D9381E] hover:bg-[#B82D16] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <span>Ouvrir avec l’application</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </section>

          {/* Option 2: Xtream Codes Only */}
          <section
            aria-labelledby="welcome-xtream-title"
            className="flex flex-col justify-between bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#242830] p-5 sm:p-6"
          >
            <div>
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#ECEAE3] dark:border-[#1E2128]">
                <span className="font-mono-num text-xs font-semibold text-[#5C5F66] dark:text-[#9699A0]">
                  02. Mode exclusif
                </span>
                <KeyRound className="w-4 h-4 text-[#5C5F66] dark:text-[#9699A0]" aria-hidden="true" />
              </div>

              <h2
                id="welcome-xtream-title"
                className="mt-5 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#121316] dark:text-[#F3F2EE]"
              >
                Mon code Xtream uniquement
              </h2>
              <p className="mt-2 text-sm text-[#5C5F66] dark:text-[#9EA2AC] leading-relaxed">
                Connectez votre abonnement Xtream Codes pour afficher uniquement vos chaînes, films et séries sans le catalogue intégré.
              </p>

              {hasSavedXtream && (
                <div className="mt-5 space-y-2.5">
                  <p className="text-xs font-medium text-[#5C5F66] dark:text-[#9699A0]">
                    Comptes Xtream enregistrés sur cet appareil
                  </p>
                  <div className="divide-y divide-[#ECEAE3] dark:divide-[#1E2128] border border-[#DDDCD5] dark:border-[#2A2D34]">
                    {xtreamSources.map((src, srcIdx) => {
                      const count = xtreamChannelCounts[src.id] ?? src.channelCount;
                      const exp = formatXtreamExpiration(src.xtreamExpDate);
                      const canRefresh = refreshableSourceIds.has(src.id);
                      const isRefreshing = refreshingSourceId === src.id;

                      return (
                        <div
                          key={src.id}
                          className="bg-[#FAF9F6] dark:bg-[#0D0F12]"
                        >
                          <button
                            ref={srcIdx === 0 ? primaryTvButtonRef : undefined}
                            type="button"
                            onClick={() => onEnterSavedXtreamOnly(src.id, rememberChoice)}
                            className="w-full px-4 py-3.5 min-h-[48px] hover:bg-[#ECEAE3] dark:hover:bg-[#181B21] text-left flex items-center justify-between gap-3 transition-colors"
                          >
                            <div className="min-w-0">
                              <span className="block text-sm font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">
                                Ouvrir uniquement « {src.name} »
                              </span>
                              <span className="block text-xs font-mono-num text-[#5C5F66] dark:text-[#9699A0] mt-0.5 truncate">
                                {count} chaîne{count > 1 ? 's' : ''}
                                {src.xtreamVodCount
                                  ? ` · ${src.xtreamVodCount} film${src.xtreamVodCount > 1 ? 's' : ''}`
                                  : ''}
                                {src.xtreamSeriesCount
                                  ? ` · ${src.xtreamSeriesCount} série${src.xtreamSeriesCount > 1 ? 's' : ''}`
                                  : ''}
                              </span>
                              <span
                                className={`block text-[11px] font-mono-num mt-0.5 ${
                                  exp.state === 'expired'
                                    ? 'text-[#D9381E] font-semibold'
                                    : exp.state === 'expiring'
                                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {exp.label}
                              </span>
                            </div>
                            <ArrowRight className="w-4 h-4 text-[#D9381E] shrink-0" />
                          </button>

                          {canRefresh && (
                            <div className="px-4 py-2 border-t border-[#ECEAE3] dark:border-[#1B1E24] flex items-center justify-between gap-2 text-[11px]">
                              <button
                                type="button"
                                disabled={isRefreshing}
                                onClick={() => void onRefreshXtreamSource(src.id)}
                                className="inline-flex items-center gap-1.5 font-semibold text-[#121316] dark:text-[#F3F2EE] hover:text-[#D9381E] disabled:opacity-60 transition-colors"
                              >
                                <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                                <span>{isRefreshing ? 'Actualisation…' : 'Actualiser les chaînes & VOD'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onForgetLocalXtreamCreds(src.id)}
                                className="inline-flex items-center gap-1 text-[#7E828C] hover:text-[#D9381E] transition-colors"
                                title="Effacer le mot de passe mémorisé sur cet appareil"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Oublier accès</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowNewXtreamForm((v) => !v);
                      setErrorMsg('');
                    }}
                    className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:text-[#D9381E] inline-flex items-center gap-1.5 pt-1 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {showNewXtreamForm
                        ? 'Masquer le formulaire'
                        : 'Connecter un autre code Xtream'}
                    </span>
                  </button>
                </div>
              )}

              {showNewXtreamForm && (
                <form onSubmit={handleSubmitXtream} className="mt-5 space-y-3.5" noValidate>
                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 font-medium"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="welcome-xt-server"
                        className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1"
                      >
                        URL du serveur (ou collez un lien M3U Xtream complet)
                      </label>
                      <input
                        id="welcome-xt-server"
                        type="text"
                        value={xtreamServer}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const parsed = parseXtreamUrlCredentials(raw);
                          if (parsed) {
                            setXtreamServer(parsed.serverUrl);
                            setXtreamUser(parsed.username);
                            setXtreamPass(parsed.password);
                            setErrorMsg('');
                          } else {
                            setXtreamServer(raw);
                          }
                        }}
                        placeholder="http://serveur.exemple:8080"
                        className="w-full h-11 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="welcome-xt-user"
                        className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1"
                      >
                        Identifiant
                      </label>
                      <input
                        id="welcome-xt-user"
                        type="text"
                        value={xtreamUser}
                        onChange={(e) => setXtreamUser(e.target.value)}
                        placeholder="Nom d’utilisateur"
                        className="w-full h-11 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="welcome-xt-pass"
                        className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1"
                      >
                        Mot de passe
                      </label>
                      <input
                        id="welcome-xt-pass"
                        type="password"
                        value={xtreamPass}
                        onChange={(e) => setXtreamPass(e.target.value)}
                        placeholder="••••••••"
                        className="w-full h-11 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="welcome-xt-name"
                        className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1"
                      >
                        Nom du profil (optionnel)
                      </label>
                      <input
                        id="welcome-xt-name"
                        type="text"
                        value={xtreamName}
                        onChange={(e) => setXtreamName(e.target.value)}
                        placeholder="Ex. Mon Abonnement TV"
                        className="w-full h-11 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[#5C5F66] dark:text-[#9EA2AC] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberLocalCreds}
                      onChange={(e) => setRememberLocalCreds(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#D9381E] shrink-0"
                    />
                    <span>
                      Mémoriser sur cet appareil pour actualiser en 1 clic (stocké uniquement en local, jamais dans le cloud).
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[48px] px-5 py-3 bg-[#121316] dark:bg-[#F3F2EE] hover:opacity-90 text-white dark:text-[#08090B] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-60 whitespace-nowrap"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Connexion au serveur Xtream…</span>
                      </>
                    ) : (
                      <>
                        <span>Se connecter et voir uniquement mon Xtream</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>

        {/* House Ads / Nos Applications Showcase (Semetrique, Olio, Ovalko) */}
        <PromoShowcaseSection
          config={promoShowcase}
          onOpenPromoEditor={onOpenPromoSettings}
        />

        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#DDDCD5] dark:border-[#1E2128]">
          <label className="inline-flex items-center gap-2.5 text-xs font-medium text-[#121316] dark:text-[#E5E7EB] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberChoice}
              onChange={(e) => setRememberChoice(e.target.checked)}
              className="w-4 h-4 accent-[#D9381E]"
            />
            <span>Ouvrir directement mon choix au prochain lancement</span>
          </label>
          <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">
            Bouton Accueil (ou Retour sur Fire TV) pour revenir sur cet écran à tout moment.
          </p>
        </div>
      </main>
    </div>
  );
};
