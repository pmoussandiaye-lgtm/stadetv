import React, { useState } from 'react';
import { Check, FileCode2, Globe, KeyRound, Link2, Loader2, Trash2, Upload, X } from 'lucide-react';
import type { PlaylistSource, SportsChannel, TvCategory, VodMovieItem, VodSeriesItem } from '../types/iptv';
import {
  buildXtreamLiveStreamUrl,
  classifyCountry,
  classifySport,
  classifyTvCategory,
  makeShortCode,
  parseM3uPlaylist,
  pickBackdropKey,
} from '../utils/m3uParser';
import { buildXtreamVodStreamUrl } from '../utils/iptvFeatures';
import { sanitizeSafeMediaUrl, validateExternalHttpUrl } from '../utils/urlSecurity';

export interface XtreamVodImportPayload {
  sourceId: string;
  movies: VodMovieItem[];
  series: VodSeriesItem[];
  sessionCreds: { serverUrl: string; username: string; password: string };
}

interface SourcesPanelProps {
  sources: PlaylistSource[];
  onImportChannels: (
    source: PlaylistSource,
    channels: SportsChannel[],
    vodPayload?: XtreamVodImportPayload
  ) => void;
  onRemoveSource: (sourceId: string) => void;
  onClose?: () => void;
  isModal?: boolean;
}

type SourceTab = 'm3u-url' | 'm3u-paste' | 'xtream' | 'iptv-org';

const IPTV_ORG_CATEGORY_PACKS: Array<{ key: string; label: string; category?: Exclude<TvCategory, 'Tous'> }> = [
  { key: 'sports', label: 'Sport Mondial', category: 'Sport' },
  { key: 'news', label: 'Actualités', category: 'Actualités' },
  { key: 'movies', label: 'Cinéma & Séries', category: 'Cinéma & Séries' },
  { key: 'documentary', label: 'Documentaires', category: 'Documentaires' },
  { key: 'entertainment', label: 'Divertissement', category: 'Divertissement' },
  { key: 'music', label: 'Musique', category: 'Musique' },
  { key: 'kids', label: 'Jeunesse', category: 'Jeunesse' },
];

const IPTV_ORG_COUNTRY_PACKS: Array<{ key: string; label: string }> = [
  { key: 'sn', label: 'Sénégal' },
  { key: 'fr', label: 'France' },
  { key: 'ci', label: 'Côte d’Ivoire' },
  { key: 'cm', label: 'Cameroun' },
  { key: 'ma', label: 'Maroc' },
  { key: 'tn', label: 'Tunisie' },
  { key: 'dz', label: 'Algérie' },
  { key: 'cd', label: 'RD Congo' },
  { key: 'be', label: 'Belgique' },
  { key: 'ch', label: 'Suisse' },
  { key: 'ca', label: 'Canada' },
  { key: 'es', label: 'Espagne' },
  { key: 'it', label: 'Italie' },
  { key: 'de', label: 'Allemagne' },
  { key: 'us', label: 'États-Unis' },
  { key: 'br', label: 'Brésil' },
  { key: 'qa', label: 'Qatar' },
  { key: 'ae', label: 'Émirats' },
  { key: 'tr', label: 'Turquie' },
  { key: 'kr', label: 'Corée du Sud' },
];

export const SourcesPanel: React.FC<SourcesPanelProps> = ({
  sources,
  onImportChannels,
  onRemoveSource,
  onClose,
  isModal = false,
}) => {
  const [activeTab, setActiveTab] = useState<SourceTab>('m3u-url');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [m3uName, setM3uName] = useState('');
  const [m3uUrl, setM3uUrl] = useState('');
  const [sportsOnly, setSportsOnly] = useState(false);

  const [pasteName, setPasteName] = useState('');
  const [pasteContent, setPasteContent] = useState('');

  const [xtreamName, setXtreamName] = useState('');
  const [xtreamServer, setXtreamServer] = useState('');
  const [xtreamUser, setXtreamUser] = useState('');
  const [xtreamPass, setXtreamPass] = useState('');

  const clearFeedback = () => {
    setErrorMsg('');
    setSuccessMsg('');
  };

  const handleImportM3uUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const urlCheck = validateExternalHttpUrl(m3uUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      setErrorMsg(urlCheck.reason || 'Veuillez saisir une URL M3U valide (http:// ou https://).');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(`/api/m3u?url=${encodeURIComponent(urlCheck.normalizedUrl)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Échec du téléchargement de la playlist M3U.');
      }

      const sourceId = `m3u-${Date.now()}`;
      const label = m3uName.trim() || 'Playlist M3U';
      const parsed = parseM3uPlaylist(data.content || '', {
        sourceId,
        sourceName: label,
        sportsOnly,
      });

      if (parsed.length === 0) {
        setErrorMsg('Aucun flux valide (#EXTINF + URL) trouvé dans cette playlist.');
        return;
      }

      const newSource: PlaylistSource = {
        id: sourceId,
        name: label,
        type: 'm3u-url',
        url: urlCheck.normalizedUrl,
        channelCount: parsed.length,
        addedAt: new Date().toISOString(),
        lastSyncAt: new Date().toISOString(),
        status: 'active',
      };
      onImportChannels(newSource, parsed);
      setSuccessMsg(`${parsed.length} chaîne(s) importée(s) et classées depuis « ${label} ».`);
      setM3uName('');
      setM3uUrl('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de l’import M3U.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportM3uPaste = (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!pasteContent.trim()) {
      setErrorMsg('Veuillez coller le contenu d’une playlist M3U ou charger un fichier .m3u.');
      return;
    }

    const sourceId = `paste-${Date.now()}`;
    const label = pasteName.trim() || 'Ma Liste M3U Locale';
    const parsed = parseM3uPlaylist(pasteContent, {
      sourceId,
      sourceName: label,
      sportsOnly: false,
    });

    if (parsed.length === 0) {
      setErrorMsg('Aucun flux valide (http:// ou https://) détecté dans le texte collé.');
      return;
    }

    const newSource: PlaylistSource = {
      id: sourceId,
      name: label,
      type: 'm3u-paste',
      channelCount: parsed.length,
      addedAt: new Date().toISOString(),
      lastSyncAt: new Date().toISOString(),
      status: 'active',
    };
    onImportChannels(newSource, parsed);
    setSuccessMsg(`${parsed.length} chaîne(s) ajoutée(s) depuis « ${label} ».`);
    setPasteName('');
    setPasteContent('');
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPasteContent(reader.result);
        if (!pasteName) {
          setPasteName(file.name.replace(/\.(m3u8?|txt)$/i, ''));
        }
      }
    };
    reader.readAsText(file);
  };

  const handleConnectXtream = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!xtreamServer.trim() || !xtreamUser.trim() || !xtreamPass.trim()) {
      setErrorMsg('Tous les champs Xtream Codes (Serveur, Identifiant, Mot de passe) sont requis.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/xtream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverUrl: xtreamServer.trim(),
          username: xtreamUser.trim(),
          password: xtreamPass,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Connexion Xtream Codes refusée.');
      }

      const sourceId = `xtream-${Date.now()}`;
      const label = xtreamName.trim() || `Xtream (${xtreamUser.trim()})`;
      const creds = { serverUrl: xtreamServer.trim(), username: xtreamUser.trim(), password: xtreamPass };

      const mappedChannels: SportsChannel[] = (data.streams || []).map(
        (s: { streamId: number; name: string; icon?: string; epgId?: string; categoryName?: string; catchupDays?: number }, idx: number) => {
          const probe = `${s.name} ${s.categoryName || ''}`;
          const category = classifyTvCategory(probe);
          const sport = category === 'Sport' ? classifySport(probe) : undefined;
          const { country, code } = classifyCountry(probe);
          return {
            id: `${sourceId}-${s.streamId || idx}`,
            name: s.name,
            shortCode: makeShortCode(s.name),
            country,
            countryCode: code,
            category,
            sport,
            streamUrl: buildXtreamLiveStreamUrl(creds, s.streamId, 'm3u8'),
            logoUrl: sanitizeSafeMediaUrl(s.icon),
            backdropKey: pickBackdropKey(category, sport),
            quality: /4K|UHD/i.test(s.name) ? '4K' : /1080|FHD/i.test(s.name) ? '1080p' : 'HD',
            language: 'Multi',
            isFreePublic: false,
            catchupDays: s.catchupDays || 0,
            tvgId: s.epgId || undefined,
            sourceId,
            sourceName: label,
            status: 'untested',
            description: `${s.categoryName || category} — Connecté via Xtream Codes`,
          };
        }
      );

      const mappedVodMovies: VodMovieItem[] = (data.vodStreams || []).map(
        (v: { streamId: number; name: string; icon?: string; rating?: string; categoryName?: string; containerExtension?: string }, idx: number) => ({
          id: `${sourceId}-vod-${v.streamId || idx}`,
          title: v.name,
          categoryName: v.categoryName || 'Films VOD',
          durationMinutes: 95,
          rating: v.rating || undefined,
          quality: /4K|UHD/i.test(v.name) ? '4K' : /1080|FHD/i.test(v.name) ? '1080p' : 'HD',
          language: 'Multi',
          synopsis: `${v.categoryName || 'Film VOD'} — Importé depuis ${label}`,
          streamUrl: buildXtreamVodStreamUrl(creds, v.streamId, v.containerExtension || 'mp4'),
          posterUrl: sanitizeSafeMediaUrl(v.icon),
          backdropKey: 'motorsport',
          sourceId,
          sourceName: label,
        })
      );

      const mappedSeries: VodSeriesItem[] = (data.series || []).map(
        (s: { seriesId: number; name: string; cover?: string; plot?: string; rating?: string; releaseDate?: string; categoryName?: string }, idx: number) => ({
          id: `${sourceId}-series-${s.seriesId || idx}`,
          seriesId: s.seriesId,
          title: s.name,
          categoryName: s.categoryName || 'Séries VOD',
          year: s.releaseDate ? String(s.releaseDate).slice(0, 4) : undefined,
          rating: s.rating || undefined,
          language: 'Multi',
          synopsis: s.plot || `${s.categoryName || 'Série VOD'} — Importée depuis ${label}`,
          posterUrl: sanitizeSafeMediaUrl(s.cover),
          backdropKey: 'tennis',
          sourceId,
          sourceName: label,
          episodes: [],
          xtreamSourceId: sourceId,
        })
      );

      if (mappedChannels.length === 0 && mappedVodMovies.length === 0 && mappedSeries.length === 0) {
        setErrorMsg('Connexion réussie, mais aucun flux direct ou VOD trouvé sur ce compte Xtream.');
        return;
      }

      const newSource: PlaylistSource = {
        id: sourceId,
        name: label,
        type: 'xtream',
        xtreamServer: xtreamServer.trim(),
        xtreamUsername: xtreamUser.trim(),
        channelCount: mappedChannels.length,
        addedAt: new Date().toISOString(),
        lastSyncAt: new Date().toISOString(),
        status: 'active',
      };
      onImportChannels(newSource, mappedChannels, {
        sourceId,
        movies: mappedVodMovies,
        series: mappedSeries,
        sessionCreds: creds,
      });
      setSuccessMsg(
        `Compte Xtream connecté : ${mappedChannels.length} chaîne(s), ${mappedVodMovies.length} film(s) VOD et ${mappedSeries.length} série(s).`
      );
      setXtreamPass('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de joindre le serveur Xtream.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadIptvOrgPack = async (pack: { key: string; label: string; category?: Exclude<TvCategory, 'Tous'> }) => {
    clearFeedback();
    setBusy(true);
    try {
      const res = await fetch(`/api/iptv-org-sports?category=${encodeURIComponent(pack.key)}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Catalogue IPTV-Org indisponible.');
      }

      const sourceId = `iptv-org-${pack.key}`;
      const parsed = parseM3uPlaylist(data.content || '', {
        sourceId,
        sourceName: `IPTV-Org · ${pack.label}`,
        sportsOnly: false,
        defaultCategory: pack.category,
        maxChannels: 80,
      });

      if (parsed.length === 0) {
        setErrorMsg('Aucune chaîne récupérée depuis ce pack IPTV-Org.');
        return;
      }

      const newSource: PlaylistSource = {
        id: sourceId,
        name: `IPTV-Org · ${pack.label}`,
        type: 'iptv-org',
        channelCount: parsed.length,
        addedAt: new Date().toISOString(),
        lastSyncAt: new Date().toISOString(),
        status: 'active',
      };
      onImportChannels(newSource, parsed);
      setSuccessMsg(`${parsed.length} chaînes importées depuis « IPTV-Org · ${pack.label} ».`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau IPTV-Org.');
    } finally {
      setBusy(false);
    }
  };

  const wrapperClass = isModal
    ? 'bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#2A2D34] w-full max-w-3xl max-h-[90vh] overflow-y-auto thin-scrollbar shadow-2xl'
    : 'bg-white dark:bg-[#111316] border border-[#DDDCD5] dark:border-[#22252A]';

  return (
    <div className={wrapperClass}>
      <div className="flex items-center justify-between gap-4 p-5 border-b border-[#DDDCD5] dark:border-[#22252A]">
        <div>
          <h2 className="font-display text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
            Sources M3U &amp; Codes Xtream
          </h2>
          <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
            Ajoutez vos playlists M3U, comptes Xtream Codes ou importez des bouquets gratuits IPTV-Org par catégorie.
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre des sources"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-[#5C5F66] hover:bg-[#F3F2EE] dark:hover:bg-[#1C1F25]"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="p-5 space-y-5">
        {/* Clean Editorial Tab Strip */}
        <div className="flex items-center gap-6 border-b border-[#DDDCD5] dark:border-[#22252A] overflow-x-auto thin-scrollbar" role="tablist">
          {[
            { id: 'm3u-url' as const, label: 'Lien M3U', icon: Link2 },
            { id: 'm3u-paste' as const, label: 'Coller / Fichier', icon: FileCode2 },
            { id: 'xtream' as const, label: 'Xtream Codes', icon: KeyRound },
            { id: 'iptv-org' as const, label: 'Bouquets IPTV-Org', icon: Globe },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  clearFeedback();
                }}
                className={`flex items-center gap-2 pb-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 -mb-px ${
                  active
                    ? 'border-[#D9381E] text-[#121316] dark:text-[#F3F2EE]'
                    : 'border-transparent text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-[#F3F2EE]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <div role="alert" className="p-3.5 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-300 font-medium">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div role="status" className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-800 dark:text-emerald-300 font-medium flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Tab 1: M3U URL */}
        {activeTab === 'm3u-url' && (
          <form onSubmit={handleImportM3uUrl} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="m3u-name" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  Nom de la playlist
                </label>
                <input
                  id="m3u-name"
                  type="text"
                  value={m3uName}
                  onChange={(e) => setM3uName(e.target.value)}
                  placeholder="Ex. Mon Bouquet TV Complet"
                  className="w-full h-10 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>
              <div>
                <label htmlFor="m3u-url" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  URL du fichier M3U / M3U8
                </label>
                <input
                  id="m3u-url"
                  type="url"
                  value={m3uUrl}
                  onChange={(e) => setM3uUrl(e.target.value)}
                  placeholder="https://exemple.org/playlist.m3u"
                  className="w-full h-10 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#5C5F66] dark:text-[#9699A0] cursor-pointer">
              <input
                type="checkbox"
                checked={sportsOnly}
                onChange={(e) => setSportsOnly(e.target.checked)}
                className="w-4 h-4 accent-[#D9381E]"
              />
              <span>Importer uniquement les chaînes sportives (sinon toutes les catégories sont classées automatiquement)</span>
            </label>

            <div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 min-h-[42px] bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#0B0C0E] hover:opacity-90 text-xs font-semibold transition-opacity inline-flex items-center gap-2 disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Importer la playlist M3U
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Paste or Upload M3U */}
        {activeTab === 'm3u-paste' && (
          <form onSubmit={handleImportM3uPaste} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
              <div className="flex-1">
                <label htmlFor="paste-name" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  Nom de la source locale
                </label>
                <input
                  id="paste-name"
                  type="text"
                  value={pasteName}
                  onChange={(e) => setPasteName(e.target.value)}
                  placeholder="Ex. Bouquet Europe & Cinéma"
                  className="w-full h-10 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>
              <label className="px-4 h-10 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#181B20] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:bg-[#ECEAE3] dark:hover:bg-[#22262D] cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap">
                <Upload className="w-4 h-4" />
                <span>Charger fichier .m3u</span>
                <input type="file" accept=".m3u,.m3u8,.txt" onChange={handleFileUpload} className="sr-only" />
              </label>
            </div>

            <div>
              <label htmlFor="paste-content" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                Contenu M3U (#EXTM3U / #EXTINF)
              </label>
              <textarea
                id="paste-content"
                rows={5}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder={`#EXTM3U\n#EXTINF:-1 tvg-country="FR" group-title="News",France 24 HD\nhttps://live.france24.com/hls/live/2037179/F24_FR_HI_HLS/master_5000.m3u8`}
                className="w-full p-3 text-xs font-mono border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
              />
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 min-h-[42px] bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#0B0C0E] hover:opacity-90 text-xs font-semibold transition-opacity"
            >
              Analyser et ajouter les chaînes
            </button>
          </form>
        )}

        {/* Tab 3: Xtream Codes */}
        {activeTab === 'xtream' && (
          <form onSubmit={handleConnectXtream} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="xt-name" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  Nom du profil
                </label>
                <input
                  id="xt-name"
                  type="text"
                  value={xtreamName}
                  onChange={(e) => setXtreamName(e.target.value)}
                  placeholder="Ex. Mon Abonnement IPTV"
                  className="w-full h-10 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>
              <div>
                <label htmlFor="xt-server" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  URL du serveur (avec port)
                </label>
                <input
                  id="xt-server"
                  type="text"
                  value={xtreamServer}
                  onChange={(e) => setXtreamServer(e.target.value)}
                  placeholder="http://serveur-iptv.exemple:8080"
                  className="w-full h-10 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>
              <div>
                <label htmlFor="xt-user" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  Nom d’utilisateur
                </label>
                <input
                  id="xt-user"
                  type="text"
                  value={xtreamUser}
                  onChange={(e) => setXtreamUser(e.target.value)}
                  placeholder="Identifiant Xtream"
                  className="w-full h-10 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>
              <div>
                <label htmlFor="xt-pass" className="block text-xs font-medium text-[#5C5F66] dark:text-[#B0B3BA] mb-1.5">
                  Mot de passe
                </label>
                <input
                  id="xt-pass"
                  type="password"
                  value={xtreamPass}
                  onChange={(e) => setXtreamPass(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-10 px-3 text-sm border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                />
              </div>
            </div>

            <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">
              Les chaînes Xtream importées sont classées automatiquement par catégorie (Sport, Info, Cinéma, Documentaires, Musique, Jeunesse).
            </p>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 min-h-[42px] bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#0B0C0E] hover:opacity-90 text-xs font-semibold transition-opacity inline-flex items-center gap-2 disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Connecter le compte Xtream Codes
            </button>
          </form>
        )}

        {/* Tab 4: Multi-Category & Country IPTV-Org Packs (GitHub) */}
        {activeTab === 'iptv-org' && (
          <div className="space-y-5">
            <p className="text-xs text-[#5C5F66] dark:text-[#9699A0]">
              Importez en un clic des chaînes publiques gratuites depuis le dépôt GitHub officiel IPTV-Org, par thématique ou par pays (Sénégal, Afrique, Europe, Monde) :
            </p>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                Par thématique
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {IPTV_ORG_CATEGORY_PACKS.map((pack) => (
                  <button
                    key={pack.key}
                    type="button"
                    disabled={busy}
                    onClick={() => handleLoadIptvOrgPack(pack)}
                    className="px-3 py-2.5 min-h-[42px] border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] hover:border-[#D9381E] text-left transition-colors disabled:opacity-50"
                  >
                    <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE]">
                      {pack.label}
                    </span>
                    <span className="block text-[10px] font-mono-num text-[#7E828C] mt-0.5">
                      Importer →
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                Par pays (GitHub IPTV-Org)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
                {IPTV_ORG_COUNTRY_PACKS.map((pack) => (
                  <button
                    key={pack.key}
                    type="button"
                    disabled={busy}
                    onClick={() => handleLoadIptvOrgPack(pack)}
                    className="px-3 py-2 min-h-[38px] border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] hover:border-[#D9381E] text-left transition-colors disabled:opacity-50 flex items-center justify-between gap-1"
                  >
                    <span className="text-xs font-medium text-[#121316] dark:text-[#F3F2EE] truncate">
                      {pack.label}
                    </span>
                    <span className="text-[10px] font-mono-num uppercase text-[#7E828C] shrink-0">
                      {pack.key}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] border-t border-[#ECEAE3] dark:border-[#1F2228] pt-3">
              Pour vos abonnements payants personnels (Canal+, beIN, etc.), ajoutez votre lien M3U ou vos identifiants Xtream Codes dans les onglets dédiés.
            </p>
          </div>
        )}

        {/* Active Sources List */}
        <div className="pt-4 border-t border-[#DDDCD5] dark:border-[#22252A] space-y-2.5">
          <h3 className="text-xs font-semibold text-[#5C5F66] dark:text-[#9699A0]">
            Sources enregistrées ({sources.length})
          </h3>
          <div className="divide-y divide-[#ECEAE3] dark:divide-[#1C1F25] border border-[#DDDCD5] dark:border-[#22252A]">
            {sources.map((src) => (
              <div key={src.id} className="flex items-center justify-between gap-3 px-4 py-3 bg-[#FAF9F6] dark:bg-[#0D0F12]">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">{src.name}</p>
                  <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] font-mono-num">
                    {src.channelCount} chaînes · {src.type === 'builtin' ? 'Intégré' : src.type === 'xtream' ? 'Xtream Codes' : src.type === 'iptv-org' ? 'IPTV-Org' : 'Playlist M3U'}
                  </p>
                </div>
                {src.type !== 'builtin' && (
                  <button
                    type="button"
                    onClick={() => onRemoveSource(src.id)}
                    aria-label={`Supprimer la source ${src.name}`}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#7E828C] hover:text-[#D9381E] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
