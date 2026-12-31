import { resolveCastApiUrl } from '../utils/castHelpers';
import React, { useState } from 'react';
import { Check, Download, FileCode2, Globe, Image as ImageIcon, KeyRound, Link2, Loader2, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import type { PlaylistSource, SportsChannel, TvCategory } from '../types/iptv';
import { parseM3uPlaylist } from '../utils/m3uParser';
import { validateExternalHttpUrl } from '../utils/urlSecurity';
import { connectXtreamAccount, type XtreamVodImportPayload } from '../utils/xtreamImport';
import { parseXtreamUrlCredentials } from '../utils/iptvFeatures';
import {
  DEFAULT_WATERMARK_CONFIG,
  WATERMARK_POSITION_LABELS,
  WATERMARK_SIZE_LABELS,
  isSafeLogoDataUrl,
  type ChannelWatermarkConfig,
  type WatermarkPosition,
  type WatermarkSize,
} from '../utils/channelBranding';
import { XalamWatermark } from './XalamWatermark';

export type { XtreamVodImportPayload };

interface SourcesPanelProps {
  sources: PlaylistSource[];
  onImportChannels: (
    source: PlaylistSource,
    channels: SportsChannel[],
    vodPayload?: XtreamVodImportPayload
  ) => void;
  onRemoveSource: (sourceId: string) => void;
  watermarkConfig?: ChannelWatermarkConfig;
  onChangeWatermarkConfig?: (next: ChannelWatermarkConfig) => void;
  onClose?: () => void;
  isModal?: boolean;
}

type SourceTab = 'm3u-url' | 'm3u-paste' | 'xtream' | 'iptv-org' | 'branding';

const IPTV_ORG_CATEGORY_PACKS: Array<{ key: string; label: string; category?: Exclude<TvCategory, 'Tous'> }> = [
  { key: 'sports', label: 'Sport Mondial', category: 'Sport' },
  { key: 'fra', label: 'Francophone (GitHub)' },
  { key: 'religious', label: 'Islamique & Religion', category: 'Islamique' },
  { key: 'news', label: 'Actualités', category: 'Actualités' },
  { key: 'movies', label: 'Cinéma & Séries', category: 'Cinéma & Séries' },
  { key: 'documentary', label: 'Documentaires', category: 'Documentaires' },
  { key: 'entertainment', label: 'Divertissement', category: 'Divertissement' },
  { key: 'music', label: 'Musique', category: 'Musique' },
  { key: 'kids', label: 'Jeunesse', category: 'Jeunesse' },
];

const IPTV_ORG_COUNTRY_PACKS: Array<{ key: string; label: string }> = [
  { key: 'sn', label: 'Sénégal' },
  { key: 'sa', label: 'Arabie Saoudite' },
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
  watermarkConfig = DEFAULT_WATERMARK_CONFIG,
  onChangeWatermarkConfig,
  onClose,
  isModal = false,
}) => {
  const [activeTab, setActiveTab] = useState<SourceTab>('xtream');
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

  const detectedXtreamInM3u = parseXtreamUrlCredentials(m3uUrl);

  const handleXtreamServerChange = (value: string) => {
    const parsed = parseXtreamUrlCredentials(value);
    if (parsed) {
      setXtreamServer(parsed.serverUrl);
      setXtreamUser(parsed.username);
      setXtreamPass(parsed.password);
      setErrorMsg('');
      setSuccessMsg('Identifiants Xtream extraits automatiquement du lien collé.');
      return;
    }
    setXtreamServer(value);
  };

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
      const res = await fetch(resolveCastApiUrl(`/api/m3u?url=${encodeURIComponent(urlCheck.normalizedUrl)}`));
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

    setBusy(true);
    try {
      const result = await connectXtreamAccount({
        name: xtreamName,
        serverUrl: xtreamServer,
        username: xtreamUser,
        password: xtreamPass,
      });
      onImportChannels(result.source, result.channels, result.vodPayload);
      setSuccessMsg(
        `Compte Xtream connecté : ${result.channels.length} chaîne(s), ${result.vodPayload.movies.length} film(s) VOD et ${result.vodPayload.series.length} série(s).`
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
      const res = await fetch(resolveCastApiUrl(`/api/iptv-org-sports?category=${encodeURIComponent(pack.key)}`));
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
        defaultCountry: pack.key === 'sn' ? { country: 'Sénégal', code: 'SN' } : undefined,
        maxChannels: 600,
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

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    clearFeedback();
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onChangeWatermarkConfig) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Veuillez choisir un fichier image (PNG, SVG, WebP ou JPG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (file.type === 'image/svg+xml') {
        if (!isSafeLogoDataUrl(rawDataUrl)) {
          setErrorMsg('Ce fichier SVG est trop volumineux (max 350 Ko).');
          return;
        }
        onChangeWatermarkConfig({
          ...watermarkConfig,
          enabled: true,
          customLogoDataUrl: rawDataUrl,
        });
        setSuccessMsg('Votre logo Xalam personnalisé est maintenant affiché sur toutes les chaînes.');
        return;
      }

      const img = new window.Image();
      img.onload = () => {
        const maxWidth = 320;
        const maxHeight = 160;
        const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setErrorMsg('Impossible de traiter cette image.');
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/png');
        if (!isSafeLogoDataUrl(compressed)) {
          setErrorMsg('Image trop volumineuse après compression. Essayez un PNG plus léger.');
          return;
        }
        onChangeWatermarkConfig({
          ...watermarkConfig,
          enabled: true,
          customLogoDataUrl: compressed,
        });
        setSuccessMsg('Votre logo Xalam personnalisé est maintenant affiché sur toutes les chaînes.');
      };
      img.onerror = () => {
        setErrorMsg('Impossible de lire ce fichier image.');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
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
            { id: 'xtream' as const, label: 'Xtream Codes', icon: KeyRound },
            { id: 'm3u-url' as const, label: 'Lien M3U', icon: Link2 },
            { id: 'm3u-paste' as const, label: 'Coller / Fichier', icon: FileCode2 },
            { id: 'iptv-org' as const, label: 'Bouquets IPTV-Org', icon: Globe },
            ...(onChangeWatermarkConfig
              ? [{ id: 'branding' as const, label: 'Logo Xalam', icon: ImageIcon }]
              : []),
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

            {detectedXtreamInM3u && (
              <div className="p-3 border border-[#D9381E]/50 bg-[#D9381E]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-xs text-[#121316] dark:text-[#F3F2EE]">
                  Lien <strong>Xtream Codes</strong> détecté — connectez-le directement pour obtenir aussi vos films VOD, séries et EPG.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setXtreamServer(detectedXtreamInM3u.serverUrl);
                    setXtreamUser(detectedXtreamInM3u.username);
                    setXtreamPass(detectedXtreamInM3u.password);
                    if (m3uName.trim() && !xtreamName.trim()) {
                      setXtreamName(m3uName.trim());
                    }
                    setActiveTab('xtream');
                    setSuccessMsg('Identifiants Xtream remplis automatiquement. Cliquez sur Connecter.');
                  }}
                  className="px-3 py-1.5 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Remplir en Xtream →
                </button>
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-[#5C5F66] dark:text-[#9699A0] cursor-pointer">
              <input
                type="checkbox"
                checked={sportsOnly}
                onChange={(e) => setSportsOnly(e.target.checked)}
                className="w-4 h-4 accent-[#D9381E]"
              />
              <span>Importer uniquement les chaînes sportives (déduplication automatique active)</span>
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
                  URL du serveur (ou collez un lien M3U Xtream complet)
                </label>
                <input
                  id="xt-server"
                  type="text"
                  value={xtreamServer}
                  onChange={(e) => handleXtreamServerChange(e.target.value)}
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
              Astuce : collez directement un lien <code className="font-mono">get.php?username=...&amp;password=...</code> dans le champ Serveur pour remplir les 3 champs automatiquement. Les doublons 4K/FHD/HD/Backup sont fusionnés automatiquement.
            </p>

            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2.5 min-h-[42px] bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold transition-colors inline-flex items-center gap-2 disabled:opacity-60"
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

        {/* Tab 5: Xalam Logo Watermark Across All Channels */}
        {activeTab === 'branding' && onChangeWatermarkConfig && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#121316] dark:text-[#F3F2EE]">
                  Logo Xalam en incrustation sur toutes les chaînes
                </h3>
                <p className="text-xs text-[#5C5F66] dark:text-[#9699A0] mt-0.5">
                  Votre logo apparaît en permanence sur chaque chaîne TV (direct, plein écran et mosaïque).
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={watermarkConfig.enabled}
                  onChange={(e) =>
                    onChangeWatermarkConfig({ ...watermarkConfig, enabled: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#D9381E]"
                />
                <span>Afficher sur les chaînes</span>
              </label>
            </div>

            {/* Live Preview Screen */}
            <div className="relative w-full max-w-md aspect-video bg-[#08090B] border border-[#2A2D34] overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-[#161A22] via-[#0C0E13] to-[#1A1314]" />
              <div className="absolute inset-x-0 top-0 px-3 py-2 flex items-center gap-2 text-[11px] text-white/80 bg-gradient-to-b from-black/75 to-transparent">
                <span className="font-mono-num font-semibold text-[#F04E32]">EN DIRECT</span>
                <span className="text-white/30">|</span>
                <span className="font-mono-num text-white/70">01</span>
                <span className="truncate">Aperçu Chaîne TV</span>
              </div>
              <XalamWatermark
                config={watermarkConfig}
                hasTopBar={true}
                hasBottomControls={false}
              />
              <div className="absolute inset-x-0 bottom-0 px-3 py-2 text-[10px] font-mono-num text-white/50 bg-gradient-to-t from-black/80 to-transparent">
                Aperçu en temps réel · {WATERMARK_POSITION_LABELS[watermarkConfig.position]}
              </div>
            </div>

            {/* Upload Custom Logo Image, Download Transparent PNG, or Reset */}
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="px-4 h-10 bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-2 transition-colors">
                <Upload className="w-4 h-4" />
                <span>Importer un autre logo (PNG / SVG)</span>
                <input
                  type="file"
                  accept="image/png,image/svg+xml,image/webp,image/jpeg"
                  onChange={handleLogoFileUpload}
                  className="sr-only"
                />
              </label>

              <a
                href="/xalam-logo-transparent.png"
                download="xalam-logo-transparent.png"
                className="px-3.5 h-10 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:border-[#D9381E] inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger PNG transparent</span>
              </a>

              {watermarkConfig.customLogoDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeWatermarkConfig({ ...watermarkConfig, customLogoDataUrl: null });
                    setSuccessMsg('Logo Xalam Pro transparent par défaut restauré.');
                  }}
                  className="px-3.5 h-10 border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:border-[#D9381E] inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Logo transparent par défaut</span>
                </button>
              )}
            </div>

            {/* Position, Size & Opacity Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Position
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['top-right', 'top-left', 'bottom-right', 'bottom-left'] as WatermarkPosition[]).map(
                    (pos) => (
                      <button
                        key={pos}
                        type="button"
                        aria-pressed={watermarkConfig.position === pos}
                        onClick={() => onChangeWatermarkConfig({ ...watermarkConfig, position: pos })}
                        className={`px-2 py-2 text-[11px] font-semibold border transition-colors ${
                          watermarkConfig.position === pos
                            ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                            : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                        }`}
                      >
                        {WATERMARK_POSITION_LABELS[pos]}
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Taille
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['sm', 'md', 'lg'] as WatermarkSize[]).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      aria-pressed={watermarkConfig.size === sz}
                      onClick={() => onChangeWatermarkConfig({ ...watermarkConfig, size: sz })}
                      className={`px-2 py-2 text-[11px] font-semibold border transition-colors ${
                        watermarkConfig.size === sz
                          ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                          : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                      }`}
                    >
                      {WATERMARK_SIZE_LABELS[sz]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
                  Opacité
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0.5, 0.72, 0.88, 1].map((op) => (
                    <button
                      key={op}
                      type="button"
                      aria-pressed={Math.abs(watermarkConfig.opacity - op) < 0.05}
                      onClick={() => onChangeWatermarkConfig({ ...watermarkConfig, opacity: op })}
                      className={`px-1.5 py-2 text-[11px] font-mono-num font-semibold border transition-colors ${
                        Math.abs(watermarkConfig.opacity - op) < 0.05
                          ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                          : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#16191F] text-[#5C5F66] dark:text-[#9699A0]'
                      }`}
                    >
                      {Math.round(op * 100)}%
                    </button>
                  ))}
                </div>
              </div>
            </div>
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
