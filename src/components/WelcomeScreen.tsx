import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Cast,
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
  Users,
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
  onOpenCast: () => void;
  onOpenWatch: () => void;
  castActive?: boolean;
  castRoomCode?: string;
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
  onOpenCast,
  onOpenWatch,
  castActive = false,
  castRoomCode = '',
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

  const hasConfiguredPromo = Boolean(
    promoShowcase.enabled &&
      promoShowcase.apps.some((app) => app.enabled && app.url.trim().length > 0)
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F4F0] dark:bg-[#090B0E] text-[#121316] dark:text-[#F3F2EE]">
      <header className="h-14 border-b border-[#E4E2DB] dark:border-[#1B1E24] bg-white/90 dark:bg-[#090B0E]/90">
        <div className="h-full max-w-4xl mx-auto px-5 flex items-center justify-between gap-4">
          <span className="font-display text-xl font-bold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE] whitespace-nowrap shrink-0 inline-flex items-center gap-2">
            <XalamBrandMark className="w-5 h-5 shrink-0" />
            <span className="inline-flex items-baseline gap-1">
              <span>Xalam</span>
              <span className="text-[#FF5A36]">Pro</span>
            </span>
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="welcome-open-cast-btn"
              onClick={onOpenCast}
              aria-label="Cast TV"
              className={`px-3 h-9 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                castActive
                  ? 'bg-[#D9381E]/15 text-[#D9381E] dark:text-[#FF5A36]'
                  : 'text-[#4B4E56] dark:text-[#B5B9C2] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Cast className="w-4 h-4" />
              <span className="hidden sm:inline">{castActive && castRoomCode ? `Cast ${castRoomCode}` : 'Cast TV'}</span>
            </button>
            <button
              type="button"
              data-testid="welcome-open-watch-btn"
              onClick={onOpenWatch}
              aria-label="Regarder ensemble à distance"
              title="Regarder ensemble à distance"
              className="px-3 h-9 text-xs font-medium text-[#4B4E56] dark:text-[#B5B9C2] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Users className="w-4 h-4" />
              <span className="hidden sm:inline">Ensemble</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Paramètres"
              className="px-3 h-9 text-xs font-medium text-[#4B4E56] dark:text-[#B5B9C2] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Settings className="w-4 h-4" />
              <span className="hidden sm:inline">Paramètres</span>
            </button>
            <button
              type="button"
              onClick={onCycleTheme}
              aria-label="Changer le thème"
              title="Basculer le thème (Auto / Sombre / Clair)"
              className="w-9 h-9 text-[#4B4E56] dark:text-[#B5B9C2] hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center transition-colors"
            >
              {themeMode === 'dark' ? (
                <Moon className="w-4 h-4 text-[#D9381E]" />
              ) : themeMode === 'light' ? (
                <Sun className="w-4 h-4 text-amber-600" />
              ) : (
                <Monitor className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-5 py-6 sm:py-8 flex flex-col justify-center">
        <div className="mb-6">
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#121316] dark:text-[#F3F2EE] leading-none">
            Na ga def !
          </h1>
          <p className="mt-1.5 text-sm text-[#5C5F66] dark:text-[#9699A0]">
            Choisissez votre mode de visionnage.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
          {/* Option 1: App built-in catalog */}
          <section
            aria-labelledby="welcome-app-title"
            className="flex flex-col justify-between bg-white dark:bg-[#111419] border border-[#E2E0D8] dark:border-[#1E222A] p-6"
          >
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#D9381E]">
                <Radio className="w-4 h-4" aria-hidden="true" />
                <span>Accès direct gratuit</span>
              </div>

              <h2
                id="welcome-app-title"
                className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#121316] dark:text-[#F3F2EE]"
              >
                Chaînes de l’application
              </h2>
              <p className="mt-2 text-sm text-[#5C5F66] dark:text-[#9EA2AC] leading-relaxed">
                Regardez directement les chaînes TV classées par pays (Sénégal, Afrique, France, Sport, Info) ainsi que les films et séries gratuits.
              </p>
              <p className="mt-4 text-xs font-mono-num text-[#747882] dark:text-[#8A8F9A]">
                {builtinChannelCount} chaînes en direct · {builtinVodCount} titres VOD
              </p>
            </div>

            <div className="mt-6">
              <button
                ref={!hasSavedXtream ? primaryTvButtonRef : undefined}
                type="button"
                onClick={() => onEnterAppCatalog(rememberChoice)}
                className="w-full h-11 px-4 bg-[#D9381E] hover:bg-[#B82D16] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <span>Regarder la TV</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </section>

          {/* Option 2: Xtream Codes Only */}
          <section
            aria-labelledby="welcome-xtream-title"
            className="flex flex-col justify-between bg-white dark:bg-[#111419] border border-[#E2E0D8] dark:border-[#1E222A] p-6"
          >
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#5C5F66] dark:text-[#9699A0]">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>Abonnement personnel</span>
              </div>

              <h2
                id="welcome-xtream-title"
                className="mt-3 font-display text-2xl font-semibold tracking-tight text-[#121316] dark:text-[#F3F2EE]"
              >
                Mon code Xtream
              </h2>
              <p className="mt-1.5 text-sm text-[#5C5F66] dark:text-[#9EA2AC] leading-relaxed">
                Afficher uniquement vos chaînes, films et séries.
              </p>

              {hasSavedXtream && (
                <div className="mt-3 space-y-2">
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
                <form onSubmit={handleSubmitXtream} className="mt-3 space-y-2.5" noValidate>
                  {errorMsg && (
                    <div
                      role="alert"
                      className="p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 font-medium"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div>
                      <label
                        htmlFor="welcome-xt-server"
                        className="block text-[11px] font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-0.5"
                      >
                        Serveur (ou lien M3U Xtream complet)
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
                        className="w-full h-9 px-2.5 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label
                          htmlFor="welcome-xt-user"
                          className="block text-[11px] font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-0.5"
                        >
                          Identifiant
                        </label>
                        <input
                          id="welcome-xt-user"
                          type="text"
                          value={xtreamUser}
                          onChange={(e) => setXtreamUser(e.target.value)}
                          placeholder="Utilisateur"
                          className="w-full h-9 px-2.5 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="welcome-xt-pass"
                          className="block text-[11px] font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-0.5"
                        >
                          Mot de passe
                        </label>
                        <input
                          id="welcome-xt-pass"
                          type="password"
                          value={xtreamPass}
                          onChange={(e) => setXtreamPass(e.target.value)}
                          placeholder="••••••••"
                          className="w-full h-9 px-2.5 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="welcome-xt-name"
                          className="block text-[11px] font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-0.5"
                        >
                          Profil (opt.)
                        </label>
                        <input
                          id="welcome-xt-name"
                          type="text"
                          value={xtreamName}
                          onChange={(e) => setXtreamName(e.target.value)}
                          placeholder="Mon TV"
                          className="w-full h-9 px-2.5 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                        />
                      </div>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-[#5C5F66] dark:text-[#9EA2AC] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberLocalCreds}
                      onChange={(e) => setRememberLocalCreds(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#D9381E] shrink-0"
                    />
                    <span>
                      Mémoriser en local pour actualiser en 1 clic
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-10 px-4 bg-[#121316] dark:bg-[#F3F2EE] hover:opacity-90 text-white dark:text-[#08090B] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-60 whitespace-nowrap"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>Connexion au serveur Xtream…</span>
                      </>
                    ) : (
                      <>
                        <span>Se connecter avec mon Xtream</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </section>
        </div>

        {/* Only show custom partner apps showcase when the user configured real links */}
        {hasConfiguredPromo && (
          <PromoShowcaseSection
            config={promoShowcase}
            onOpenPromoEditor={onOpenPromoSettings}
          />
        )}

        <div className="mt-6 flex items-center justify-between gap-3 pt-4 border-t border-[#E4E2DB] dark:border-[#1B1E24]">
          <label className="inline-flex items-center gap-2 text-xs text-[#5C5F66] dark:text-[#9EA2AC] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberChoice}
              onChange={(e) => setRememberChoice(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#D9381E]"
            />
            <span>Ouvrir directement mon choix au prochain lancement</span>
          </label>
        </div>
      </main>
    </div>
  );
};
