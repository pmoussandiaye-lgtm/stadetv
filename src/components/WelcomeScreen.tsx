import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Cast,
  Check,
  Film,
  KeyRound,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Settings,
  Star,
  Trash2,
  Tv,
  Tv2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AutoLaunchMode, PlaylistSource, SportsChannel } from '../types/iptv';
import { formatXtreamExpiration, parseXtreamUrlCredentials } from '../utils/iptvFeatures';
import { connectXtreamAccount, type XtreamVodImportPayload } from '../utils/xtreamImport';
import type { PromoShowcaseConfig } from '../utils/promoApps';
import { useTvLocalDialog } from '../utils/tvLocalDialog';
import { XalamBrandMark } from './XalamWatermark';
import { PromoShowcaseSection } from './PromoShowcaseSection';
import { TvClock } from './TvClock';
import type { ViewerProfile } from '../utils/viewing';

export type HomeTarget = 'live' | 'movies' | 'series' | 'epg' | 'multiview' | 'favorites';

interface WelcomeScreenProps {
  builtinChannelCount: number;
  builtinMovieCount: number;
  builtinSeriesCount: number;
  xtreamSources: PlaylistSource[];
  xtreamChannelCounts: Record<string, number>;
  /** Subscription in use, or null for the free channels */
  activeSourceId: string | null;
  lastChannel: SportsChannel | null;
  refreshableSourceIds: Set<string>;
  refreshingSourceId: string | null;
  autoLaunchMode: AutoLaunchMode;
  promoShowcase: PromoShowcaseConfig;
  castActive?: boolean;
  castRoomCode?: string;
  profile: ViewerProfile;
  /** What a kids profile can really open */
  kidsCounts: { channels: number; movies: number; series: number } | null;
  profileColor: string;
  onOpenProfiles: () => void;
  /** "Continuer", "Vos chaînes" and "En ce moment", or null when there is nothing to propose yet */
  rows: React.ReactNode | null;
  onOpenPromoSettings: () => void;
  onOpenSettings: () => void;
  onOpenCast: () => void;
  onOpenWatch: () => void;
  onOpenTarget: (target: HomeTarget, sourceId: string | null) => void;
  onSelectSource: (sourceId: string | null) => void;
  onToggleAutoLaunch: (enabled: boolean) => void;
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

const plural = (n: number, word: string) => `${n.toLocaleString('fr-CA')} ${word}${n > 1 ? 's' : ''}`;
const input =
  'w-full h-11 px-3 text-sm border border-[#2A2D34] bg-[#0B0C0E] text-[#F3F2EE] placeholder:text-[#7E828C] focus:outline-none focus:border-[#D9381E]';

export const WelcomeScreen: React.FC<WelcomeScreenProps> = (props) => {
  const { xtreamSources, activeSourceId, autoLaunchMode, promoShowcase, profile, rows } = props;
  const kids = profile.kids;
  const compact = rows !== null;
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [rememberCreds, setRememberCreds] = useState(true);
  const [form, setForm] = useState({ server: '', user: '', pass: '', name: '' });
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const liveTileRef = useRef<HTMLButtonElement | null>(null);

  useTvLocalDialog(accountsOpen, () => setAccountsOpen(false));
  useEffect(() => {
    window.requestAnimationFrame(() => liveTileRef.current?.focus());
  }, []);

  const active = xtreamSources.find((s) => s.id === activeSourceId) || null;
  const channelCount = props.kidsCounts ? props.kidsCounts.channels : active ? props.xtreamChannelCounts[active.id] ?? active.channelCount : props.builtinChannelCount;
  const movieCount = props.kidsCounts ? props.kidsCounts.movies : active ? active.xtreamVodCount || 0 : props.builtinMovieCount;
  const seriesCount = props.kidsCounts ? props.kidsCounts.series : active ? active.xtreamSeriesCount || 0 : props.builtinSeriesCount;
  const expiration = active ? formatXtreamExpiration(active.xtreamExpDate) : null;
  const open = (target: HomeTarget) => () => props.onOpenTarget(target, active ? active.id : null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      const result = await connectXtreamAccount({
        name: form.name,
        serverUrl: form.server,
        username: form.user,
        password: form.pass,
      });
      setForm({ server: '', user: '', pass: '', name: '' });
      props.onConnectXtreamOnly(result.source, result.channels, result.vodPayload, rememberCreds, autoLaunchMode !== 'ask');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de joindre le serveur Xtream.');
    } finally {
      setBusy(false);
    }
  };

  const handleServerChange = (raw: string) => {
    const parsed = parseXtreamUrlCredentials(raw);
    setForm((f) => (parsed ? { ...f, server: parsed.serverUrl, user: parsed.username, pass: parsed.password } : { ...f, server: raw }));
  };

  const mainTiles: Array<{ id: HomeTarget; label: string; detail: string; Icon: LucideIcon }> = [
    { id: 'live', label: 'TV en direct', detail: plural(channelCount, 'chaîne'), Icon: Tv },
    { id: 'movies', label: 'Films', detail: plural(movieCount, 'film'), Icon: Film },
    { id: 'series', label: 'Séries', detail: plural(seriesCount, 'série'), Icon: Tv2 },
  ];
  const smallTiles: Array<{ id: string; label: string; Icon: LucideIcon; onClick: () => void; on?: boolean }> = [
    { id: 'epg', label: 'Guide TV', Icon: CalendarDays, onClick: open('epg') },
    { id: 'favorites', label: 'Favoris', Icon: Star, onClick: open('favorites') },
    { id: 'multiview', label: 'Multi-écran', Icon: LayoutGrid, onClick: open('multiview') },
    {
      id: 'cast',
      label: props.castActive && props.castRoomCode ? `Cast ${props.castRoomCode}` : 'Cast TV',
      Icon: Cast,
      onClick: props.onOpenCast,
      on: props.castActive,
    },
    { id: 'watch', label: 'Ensemble', Icon: Users, onClick: props.onOpenWatch },
    { id: 'settings', label: 'Paramètres', Icon: Settings, onClick: props.onOpenSettings },
  ].filter((t) => !kids || !['cast', 'watch', 'settings'].includes(t.id));

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0C0F] text-[#F3F2EE]">
      <div className="min-h-screen w-full max-w-[1600px] mx-auto px-4 sm:px-[5vw] py-5 sm:py-[4.5vh] flex flex-col gap-3 sm:gap-4">
        <header className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4">
          <span className="font-display text-2xl font-bold uppercase tracking-wider inline-flex items-center gap-2.5 whitespace-nowrap">
            <XalamBrandMark className="w-7 h-7 shrink-0" />
            <span>Xalam</span>
            <span className="text-[#FF5A36] -ml-1">Pro</span>
          </span>
          {!kids && <button
            type="button"
            data-testid="home-source-btn"
            onClick={() => {
              setErrorMsg('');
              setAccountsOpen(true);
            }}
            className="order-last sm:order-none w-full sm:w-auto h-11 px-4 bg-[#171B22] hover:bg-[#1E232C] text-sm inline-flex items-center justify-center gap-2.5 min-w-0"
          >
            <KeyRound className="w-4 h-4 text-[#FF5A36] shrink-0" />
            <span className="truncate">
              {active ? `Abonnement : ${active.name}` : xtreamSources.length > 0 ? 'Chaînes gratuites' : 'Ajouter mon abonnement Xtream'}
            </span>
            {xtreamSources.length > 0 && <span className="text-[#9BA0AB] shrink-0">Changer</span>}
          </button>}
          <button
            type="button"
            data-testid="home-profile-btn"
            aria-label={`Profil : ${profile.name}. Changer de profil`}
            onClick={props.onOpenProfiles}
            className="h-11 pl-1.5 pr-3 bg-[#171B22] hover:bg-[#1E232C] text-sm inline-flex items-center gap-2.5 min-w-0 max-w-[150px] shrink-0"
          >
            <span aria-hidden="true" style={{ backgroundColor: props.profileColor }} className="w-8 h-8 shrink-0 inline-flex items-center justify-center font-display text-base font-bold text-white">
              {profile.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="truncate">{profile.name}</span>
          </button>
          <span className="hidden sm:block">
            <TvClock withDate />
          </span>
        </header>

        <div className={`${compact ? 'sm:h-[clamp(92px,18vh,150px)]' : 'flex-1 min-h-[260px] sm:min-h-[130px] sm:max-h-[460px]'} grid grid-cols-2 sm:grid-cols-[1.5fr_1fr_1fr] gap-3 sm:gap-4`}>
          {mainTiles.map(({ id, label, detail, Icon }) => {
            const isLive = id === 'live';
            return (
              <button
                key={id}
                ref={isLive ? liveTileRef : undefined}
                type="button"
                data-tv-card="true"
                data-testid={`home-tile-${id}`}
                onClick={open(id)}
                className={`text-left flex ${compact ? 'items-center gap-4 px-4 sm:px-5 py-3' : 'p-4 sm:p-5 flex-col justify-between'} ${
                  isLive ? 'col-span-2 sm:col-span-1 bg-[#D9381E] text-white' : 'bg-[#171B22] hover:bg-[#1E232C]'
                }`}
              >
                <Icon aria-hidden="true" strokeWidth={1.5} className={`shrink-0 ${compact ? 'w-10 h-10' : isLive ? 'w-14 h-14 max-h-[13vh]' : 'w-12 h-12 max-h-[12vh]'} ${isLive ? '' : 'text-[#FF5A36]'}`} />
                <span className="min-w-0">
                  <span className="block font-display text-2xl sm:text-3xl font-semibold leading-tight">{label}</span>
                  <span className={`block text-sm mt-1 truncate ${isLive ? 'text-white/90' : 'text-[#9BA0AB]'}`}>
                    {isLive && props.lastChannel ? `Reprendre : ${props.lastChannel.name}` : detail}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className={`grid grid-cols-3 gap-3 sm:gap-4 ${kids ? '' : 'sm:grid-cols-6'}`}>
          {smallTiles.map(({ id, label, Icon, onClick, on }) => (
            <button
              key={id}
              type="button"
              data-tv-card="true"
              data-testid={id === 'cast' ? 'welcome-open-cast-btn' : id === 'watch' ? 'welcome-open-watch-btn' : `home-tile-${id}`}
              onClick={onClick}
              className={`px-2 flex items-center justify-center text-sm font-medium ${
                compact ? 'h-[52px] gap-2 flex-col sm:flex-row max-sm:h-[70px]' : 'h-[78px] sm:h-[clamp(54px,14.5vh,84px)] flex-col gap-1.5'
              } ${
                on ? 'bg-[#D9381E]/20 text-[#FF5A36]' : 'bg-[#12151B] hover:bg-[#1A1E26] text-[#D8DBE2]'
              }`}
            >
              <Icon aria-hidden="true" className={`shrink-0 ${compact ? 'w-5 h-5' : 'w-6 h-6'}`} />
              <span className="truncate max-w-full">{label}</span>
            </button>
          ))}
        </div>

        {rows}

        <footer className="flex items-center justify-between gap-3">
          <h1 className="text-sm text-[#9BA0AB]">Na ga def !</h1>
          <span className={`text-sm ${expiration && (expiration.state === 'expired' || expiration.state === 'expiring') ? 'text-amber-400' : 'text-[#9BA0AB]'}`}>
            {expiration ? expiration.label : `${plural(channelCount, 'chaîne')} gratuite${channelCount > 1 ? 's' : ''}`}
          </span>
        </footer>
      </div>

      {!kids && promoShowcase.enabled && promoShowcase.apps.some((app) => app.enabled && app.url.trim()) && (
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-[5vw] pb-8">
          <PromoShowcaseSection config={promoShowcase} onOpenPromoEditor={props.onOpenPromoSettings} />
        </div>
      )}

      {accountsOpen && (
        <div
          role="dialog"
          aria-label="Mes abonnements"
          data-local-dialog="true"
          className="fixed inset-0 z-50 overflow-y-auto bg-[#0A0C0F] px-4 sm:px-[5vw] py-5 sm:py-[4.5vh]"
        >
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl font-semibold">Que voulez-vous regarder ?</h2>
              <button
                type="button"
                aria-label="Fermer"
                onClick={() => setAccountsOpen(false)}
                className="w-11 h-11 inline-flex items-center justify-center bg-[#171B22]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
              <div className="space-y-2">
                {[null, ...xtreamSources].map((src) => {
                  const selected = (src ? src.id : null) === (active ? active.id : null);
                  const exp = src ? formatXtreamExpiration(src.xtreamExpDate) : null;
                  const refreshing = Boolean(src && props.refreshingSourceId === src.id);
                  return (
                    <div key={src ? src.id : 'free'} className="flex gap-2">
                      <button
                        type="button"
                        data-tv-autofocus={selected ? 'true' : undefined}
                        aria-pressed={selected}
                        onClick={() => {
                          props.onSelectSource(src ? src.id : null);
                          setAccountsOpen(false);
                        }}
                        className={`flex-1 min-w-0 min-h-[60px] px-4 py-2 text-left flex items-center justify-between gap-3 ${
                          selected ? 'bg-[#D9381E] text-white' : 'bg-[#171B22] hover:bg-[#1E232C]'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-base font-semibold truncate">{src ? src.name : 'Chaînes gratuites'}</span>
                          <span className={`block text-xs truncate ${selected ? 'text-white/90' : 'text-[#9BA0AB]'}`}>
                            {src
                              ? `${plural(props.xtreamChannelCounts[src.id] ?? src.channelCount, 'chaîne')} · ${exp?.label}`
                              : plural(props.builtinChannelCount, 'chaîne')}
                          </span>
                        </span>
                        {selected && <Check className="w-5 h-5 shrink-0" />}
                      </button>
                      {src && props.refreshableSourceIds.has(src.id) && (
                        <>
                          <button
                            type="button"
                            disabled={refreshing}
                            aria-label={`Actualiser ${src.name}`}
                            onClick={() => void props.onRefreshXtreamSource(src.id)}
                            className="w-12 inline-flex items-center justify-center bg-[#171B22] shrink-0"
                          >
                            <RefreshCw className={`w-5 h-5 ${refreshing ? 'animate-spin' : ''}`} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Oublier le mot de passe de ${src.name}`}
                            onClick={() => props.onForgetLocalXtreamCreds(src.id)}
                            className="w-12 inline-flex items-center justify-center bg-[#171B22] shrink-0"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
                <label className="flex items-center gap-2.5 pt-2 text-sm text-[#B5B9C2]">
                  <input
                    type="checkbox"
                    checked={autoLaunchMode !== 'ask'}
                    onChange={(e) => props.onToggleAutoLaunch(e.target.checked)}
                    className="w-5 h-5 accent-[#D9381E]"
                  />
                  Ouvrir la TV directement au démarrage
                </label>
              </div>

              <form onSubmit={handleSubmit} noValidate className="bg-[#12151B] p-4 space-y-2.5">
                <h3 className="text-base font-semibold">Ajouter un abonnement Xtream</h3>
                {errorMsg && (
                  <p role="alert" className="p-3 text-sm border border-red-900 bg-red-950/50 text-red-200">
                    {errorMsg}
                  </p>
                )}
                <input id="welcome-xt-server" aria-label="Serveur ou lien M3U complet" className={input} value={form.server} onChange={(e) => handleServerChange(e.target.value)} placeholder="Serveur : http://exemple.com:8080" />
                <div className="grid grid-cols-2 gap-2.5">
                  <input id="welcome-xt-user" aria-label="Identifiant" className={input} value={form.user} onChange={(e) => setForm((f) => ({ ...f, user: e.target.value }))} placeholder="Identifiant" />
                  <input id="welcome-xt-pass" aria-label="Mot de passe" type="password" className={input} value={form.pass} onChange={(e) => setForm((f) => ({ ...f, pass: e.target.value }))} placeholder="Mot de passe" />
                </div>
                <input id="welcome-xt-name" aria-label="Nom du profil (facultatif)" className={input} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Nom du profil (facultatif)" />
                <label className="flex items-center gap-2.5 text-sm text-[#B5B9C2]">
                  <input type="checkbox" checked={rememberCreds} onChange={(e) => setRememberCreds(e.target.checked)} className="w-5 h-5 accent-[#D9381E]" />
                  Mémoriser sur cet appareil
                </label>
                <button type="submit" disabled={busy} className="w-full h-12 bg-[#F3F2EE] text-[#08090B] text-base font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
                  {busy && <Loader2 className="w-5 h-5 animate-spin" />}
                  {busy ? 'Connexion…' : 'Se connecter'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
