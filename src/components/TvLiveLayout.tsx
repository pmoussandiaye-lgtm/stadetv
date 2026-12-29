import React, { useEffect, useMemo, useRef } from 'react';
import { Clock, EyeOff, Globe, Layers, Play, RefreshCw, Search, Star, X } from 'lucide-react';
import type { EpgProgram, ReplayItem, SportsChannel, TvCategory } from '../types/iptv';
import type { CountrySummary, TvBrowseMode } from '../utils/iptvFeatures';
import { formatHourMinute, getCurrentProgramForChannel } from '../utils/epgEngine';
import type { ChannelWatermarkConfig } from '../utils/channelBranding';
import type { ProPlayerSettings } from '../utils/proSettings';
import { VideoPlayer, type VideoPlayerHandle } from './VideoPlayer';

interface TvLiveLayoutProps {
  channels: SportsChannel[];
  activeChannel: SportsChannel | null;
  activeChannelIndex: number;
  activeReplay: ReplayItem | null;
  epgPrograms: EpgProgram[];
  currentProgram?: EpgProgram;
  nextProgram?: EpgProgram;
  favoriteIds: Set<string>;
  browseMode: TvBrowseMode;
  countries: CountrySummary[];
  selectedCountry: string;
  categories: TvCategory[];
  selectedCategory: TvCategory;
  allGroups: string[];
  selectedGroup: string;
  catalogMode: 'all' | 'xtream_only';
  activeXtreamName?: string;
  activeXtreamExpLabel?: string | null;
  canRefreshXtream?: boolean;
  isRefreshingXtream?: boolean;
  replayProgressSeconds: number;
  onSelectBrowseMode: (mode: TvBrowseMode) => void;
  onSelectCountry: (country: string) => void;
  onSelectCategory: (cat: TvCategory) => void;
  onSelectGroup: (group: string) => void;
  onSelectChannel: (channel: SportsChannel) => void;
  onToggleFavorite: (channelId: string) => void;
  onPrevChannel: () => void;
  onNextChannel: () => void;
  onVerifyChannel: (channel: SportsChannel) => void;
  onExitReplay: () => void;
  onSaveReplayProgress: (replayId: string, seconds: number) => void;
  onRefreshXtream?: () => void;
  onOpenWelcome: () => void;
  onEnterAppCatalog: () => void;
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
  watermarkConfig?: ChannelWatermarkConfig;
  proSettings?: ProPlayerSettings;
  recentChannels?: SportsChannel[];
  recallChannel?: SportsChannel | null;
  onRecallChannel?: () => void;
  hiddenCountryCount?: number;
  onOpenSettings?: () => void;
  onOpenCast?: (currentTime: number) => void;
}

export const TvLiveLayout: React.FC<TvLiveLayoutProps> = ({
  channels,
  activeChannel,
  activeChannelIndex,
  activeReplay,
  epgPrograms,
  currentProgram,
  nextProgram,
  favoriteIds,
  browseMode,
  countries,
  selectedCountry,
  categories,
  selectedCategory,
  allGroups,
  selectedGroup,
  catalogMode,
  activeXtreamName,
  activeXtreamExpLabel,
  canRefreshXtream = false,
  isRefreshingXtream = false,
  replayProgressSeconds,
  onSelectBrowseMode,
  onSelectCountry,
  onSelectCategory,
  onSelectGroup,
  onSelectChannel,
  onToggleFavorite,
  onPrevChannel,
  onNextChannel,
  onVerifyChannel,
  onExitReplay,
  onSaveReplayProgress,
  onRefreshXtream,
  onOpenWelcome,
  onEnterAppCatalog,
  searchQuery = '',
  onSearchQueryChange,
  watermarkConfig,
  proSettings,
  recentChannels = [],
  recallChannel = null,
  onRecallChannel,
  hiddenCountryCount = 0,
  onOpenSettings,
  onOpenCast,
}) => {
  const playerControlRef = useRef<VideoPlayerHandle | null>(null);
  const groupListRef = useRef<HTMLDivElement | null>(null);
  const channelListRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const didInitialFocusRef = useRef(false);

  // Use provider bouquets when present (Xtream / M3U) in category mode, otherwise TV categories
  const useProviderGroups = allGroups.length > 0;
  const secondaryModeLabel = useProviderGroups ? 'Bouquets' : 'Catég.';

  const countryCountMap = useMemo(() => {
    const map = new Map<string, { code: string; count: number }>();
    for (const item of countries) {
      map.set(item.country, { code: item.countryCode, count: item.count });
    }
    return map;
  }, [countries]);

  const totalCountriesChannelCount = useMemo(
    () => countries.reduce((acc, item) => acc + item.count, 0),
    [countries]
  );

  const filterTabs = useMemo<Array<{ value: string; label: string; count?: number; isRecent?: boolean }>>(() => {
    if (browseMode === 'country') {
      return [
        { value: 'Tous', label: 'Tous', count: totalCountriesChannelCount },
        ...(recentChannels.length > 0
          ? [{ value: '__RECENT__', label: 'Récents', count: recentChannels.length, isRecent: true }]
          : []),
        ...countries.map((c) => ({
          value: c.country,
          label: c.country,
          count: c.count,
        })),
      ];
    }
    if (useProviderGroups) {
      return ['Tous', ...allGroups].map((g) => ({ value: g, label: g }));
    }
    return categories.map((c) => ({ value: c, label: c }));
  }, [browseMode, countries, totalCountriesChannelCount, recentChannels.length, useProviderGroups, allGroups, categories]);

  // Reset group list scroll when switching between Pays and Catégories/Bouquets
  useEffect(() => {
    groupListRef.current?.scrollTo({ top: 0 });
  }, [browseMode]);

  // Reset channel list scroll to top whenever filter or search changes
  useEffect(() => {
    channelListRef.current?.scrollTo({ top: 0 });
  }, [browseMode, selectedCountry, selectedCategory, selectedGroup, searchQuery]);

  // Auto-focus active channel when entering TV Live view so Fire TV remote works immediately
  useEffect(() => {
    if (didInitialFocusRef.current || channels.length === 0) return;
    const container = channelListRef.current;
    if (!container) return;

    const targetEl =
      container.querySelector<HTMLButtonElement>('[data-tv-active="true"]') ||
      container.querySelector<HTMLButtonElement>('[data-tv-zone="channels"]');

    if (targetEl) {
      didInitialFocusRef.current = true;
      window.requestAnimationFrame(() => {
        targetEl.focus({ preventScroll: true });
        targetEl.scrollIntoView({ block: 'nearest' });
      });
    }
  }, [channels.length]);

  const handleChannelActivate = (ch: SportsChannel) => {
    if (!activeReplay && activeChannel?.id === ch.id) {
      // Smarters IPTV UX: pressing OK on the currently playing channel expands fullscreen
      playerControlRef.current?.toggleFullscreen();
      return;
    }
    onSelectChannel(ch);
  };

  if (
    catalogMode === 'xtream_only' &&
    channels.length === 0 &&
    selectedCountry === 'Tous' &&
    selectedGroup === 'Tous' &&
    selectedCategory === 'Tous'
  ) {
    return (
      <section className="h-full flex items-center justify-center p-6 bg-[#08090B] text-[#F3F2EE]">
        <div className="max-w-lg w-full border border-[#242830] bg-[#111316] p-7 text-center space-y-4">
          <h2 className="font-display text-2xl font-semibold uppercase tracking-wide">
            Aucune chaîne en direct sur ce compte Xtream
          </h2>
          <p className="text-sm text-[#9699A0]">
            Revenez à l’accueil pour connecter un autre code Xtream ou ouvrir les chaînes gratuites intégrées.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              data-tv-zone="player"
              data-tv-index={0}
              onClick={onOpenWelcome}
              className="px-5 py-3 min-h-[48px] bg-[#D9381E] hover:bg-[#B82D16] text-white text-sm font-semibold"
            >
              Retour à l’accueil (Na ga def)
            </button>
            <button
              type="button"
              data-tv-zone="player"
              data-tv-index={1}
              onClick={onEnterAppCatalog}
              className="px-5 py-3 min-h-[48px] border border-[#2A2D34] bg-[#181B20] text-[#F3F2EE] text-sm font-semibold"
            >
              Catalogue intégré
            </button>
          </div>
        </div>
      </section>
    );
  }

  const isFav = activeChannel ? favoriteIds.has(activeChannel.id) : false;
  const chNum = String(activeChannel?.number || activeChannelIndex + 1).padStart(2, '0');
  const hasSearch = searchQuery.trim().length > 0;
  const isRecentTab = browseMode === 'country' && selectedCountry === '__RECENT__' && !hasSearch;
  const displayedChannels = isRecentTab ? recentChannels : channels;
  const showCountryDividers =
    hasSearch || (browseMode === 'country' && selectedCountry === 'Tous');
  const activeFilterHeading = hasSearch
    ? `Recherche : « ${searchQuery.trim()} »`
    : isRecentTab
      ? 'Récemment regardées'
      : browseMode === 'country'
        ? selectedCountry === 'Tous'
          ? 'Tous les pays'
          : selectedCountry
        : useProviderGroups
          ? selectedGroup === 'Tous'
            ? 'Tous les bouquets'
            : selectedGroup
          : selectedCategory === 'Tous'
            ? 'Toutes catégories'
            : selectedCategory;

  return (
    <div
      data-testid="tv-smarters-layout"
      className="h-[calc(100vh-52px)] w-full flex flex-col-reverse sm:flex-row bg-[#08090B] text-[#F3F2EE] overflow-hidden"
    >
      {/* LEFT TWO VERTICAL COLUMNS (IPTV Smarters Pro style: Col 1 Countries/Categories, Col 2 Channels) */}
      <div className="w-full sm:w-auto h-[54%] sm:h-full flex flex-row border-t sm:border-t-0 sm:border-r border-[#22252A] bg-[#0D0F12] shrink-0 overflow-hidden">
        {/* COLUMN 1: Vertical Countries / Categories / Bouquets */}
        <aside
          aria-label={
            browseMode === 'country'
              ? 'Liste des pays'
              : useProviderGroups
                ? 'Liste des bouquets'
                : 'Liste des catégories'
          }
          className="w-[41%] sm:w-[168px] lg:w-[196px] xl:w-[216px] h-full flex flex-col border-r border-[#22252A] bg-[#0B0D10] shrink-0"
        >
          {/* Compact 2-Button Mode Switch (Pays | Catég. / Bouquets) */}
          <div
            role="group"
            aria-label="Trier les chaînes"
            className="p-1.5 border-b border-[#22252A] bg-[#111316] grid grid-cols-2 gap-1 shrink-0"
          >
            <button
              type="button"
              data-tv-zone="mode"
              data-tv-index={0}
              aria-pressed={browseMode === 'country'}
              onClick={() => onSelectBrowseMode('country')}
              className={`h-8 px-1.5 text-[11px] font-semibold border inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                browseMode === 'country'
                  ? 'border-[#D9381E] bg-[#D9381E]/20 text-white'
                  : 'border-[#262A32] bg-[#16191F] text-[#A4A8B2] hover:text-white'
              }`}
            >
              <Globe className="w-3 h-3 text-[#F04E32] shrink-0" />
              <span>Pays</span>
            </button>

            <button
              type="button"
              data-tv-zone="mode"
              data-tv-index={1}
              aria-pressed={browseMode === 'category'}
              onClick={() => onSelectBrowseMode('category')}
              className={`h-8 px-1.5 text-[11px] font-semibold border inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                browseMode === 'category'
                  ? 'border-[#D9381E] bg-[#D9381E]/20 text-white'
                  : 'border-[#262A32] bg-[#16191F] text-[#A4A8B2] hover:text-white'
              }`}
            >
              <Layers className="w-3 h-3 shrink-0" />
              <span className="truncate">{secondaryModeLabel}</span>
            </button>
          </div>

          {/* Vertical Scrollable Countries / Categories List */}
          <div
            ref={groupListRef}
            role="tablist"
            aria-orientation="vertical"
            aria-label={
              browseMode === 'country'
                ? 'Filtrer par pays'
                : useProviderGroups
                  ? 'Bouquets fournisseur'
                  : 'Catégories TV'
            }
            className="flex-1 overflow-y-auto divide-y divide-[#171A20] thin-scrollbar"
          >
            {filterTabs.map((item, idx) => {
              const isSelected =
                browseMode === 'country'
                  ? selectedCountry === item.value
                  : useProviderGroups
                    ? selectedGroup === item.value
                    : selectedCategory === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-tv-zone="groups"
                  data-tv-index={idx}
                  data-tv-active-group={isSelected ? 'true' : undefined}
                  onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest' })}
                  onClick={() => {
                    if (browseMode === 'country') {
                      onSelectCountry(item.value);
                    } else if (useProviderGroups) {
                      onSelectGroup(item.value);
                    } else {
                      onSelectCategory(item.value as TvCategory);
                    }
                  }}
                  className={`w-full min-h-[40px] px-2.5 py-2 text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-[#D9381E] text-white'
                      : 'bg-transparent text-[#C8CBD2] hover:bg-[#15181F] hover:text-white'
                  }`}
                >
                  <span className="truncate inline-flex items-center gap-1.5">
                    {item.isRecent && (
                      <Clock className={`w-3 h-3 shrink-0 ${isSelected ? 'text-white' : 'text-[#FF5A36]'}`} />
                    )}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`text-[10px] font-mono-num shrink-0 ${
                        isSelected ? 'text-white/90' : 'text-[#7E828C]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {hiddenCountryCount > 0 && onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="shrink-0 px-2.5 py-2 border-t border-[#22252A] bg-[#111316] hover:bg-[#181B22] text-[10px] text-[#9699A0] hover:text-white flex items-center justify-between gap-1.5 transition-colors"
            >
              <span className="inline-flex items-center gap-1 truncate">
                <EyeOff className="w-3 h-3 text-[#FF5A36] shrink-0" />
                <span className="truncate">{hiddenCountryCount} pays masqué(s)</span>
              </span>
              <span className="text-[#FF5A36] font-semibold shrink-0">Gérer</span>
            </button>
          )}
        </aside>

        {/* COLUMN 2: Vertical Numbered Channel List */}
        <aside
          aria-label="Liste des chaînes TV"
          className="w-[59%] sm:w-[228px] lg:w-[268px] xl:w-[300px] h-full flex flex-col bg-[#0D0F12] shrink-0"
        >
          {/* Active Country / Category Header */}
          <div className="h-[40px] px-2.5 border-b border-[#22252A] bg-[#111316] flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-semibold text-[#F3F2EE] truncate">
              {catalogMode === 'xtream_only' && activeXtreamName && activeFilterHeading === 'Tous les pays'
                ? activeXtreamName
                : activeFilterHeading}
            </span>
            <span className="text-[11px] font-mono-num text-[#8E929B] shrink-0">
              {displayedChannels.length} ch.
            </span>
          </div>

          {/* Fast Live Channel Search Bar */}
          {onSearchQueryChange && (
            <div className="px-2 py-1.5 border-b border-[#22252A] bg-[#0B0D10] shrink-0">
              <div className="relative flex items-center">
                <Search
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-[#7E828C] absolute left-2.5 pointer-events-none"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => onSearchQueryChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      onSearchQueryChange('');
                      e.currentTarget.blur();
                    } else if (e.key === 'ArrowDown') {
                      const firstChannel = channelListRef.current?.querySelector<HTMLButtonElement>(
                        '[data-tv-zone="channels"]'
                      );
                      if (firstChannel) {
                        e.preventDefault();
                        firstChannel.focus({ preventScroll: true });
                      }
                    } else if (e.key === 'Enter' && displayedChannels.length > 0) {
                      e.preventDefault();
                      onSelectChannel(displayedChannels[0]);
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Rechercher une chaîne..."
                  aria-label="Rechercher une chaîne TV en direct"
                  data-testid="live-channel-search-input"
                  className="w-full h-8 pl-8 pr-7 bg-[#13161C] border border-[#262A32] focus:border-[#D9381E] text-xs text-[#F3F2EE] placeholder:text-[#7E828C] focus:outline-none transition-colors"
                />
                {hasSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      onSearchQueryChange('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Effacer la recherche"
                    data-testid="live-channel-search-clear"
                    className="absolute right-1 w-6 h-6 flex items-center justify-center text-[#9699A0] hover:text-white transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Single-button-per-row Channel List for 100% reliable Fire TV D-pad */}
          <div
            ref={channelListRef}
            className="flex-1 overflow-y-auto divide-y divide-[#1A1D23] thin-scrollbar"
          >
            {displayedChannels.length === 0 ? (
              <div className="p-5 text-center space-y-3">
                <p className="text-xs text-[#9699A0]">
                  {hasSearch
                    ? `Aucune chaîne trouvée pour « ${searchQuery.trim()} ».`
                    : 'Aucune chaîne dans cette sélection.'}
                </p>
                <button
                  type="button"
                  data-tv-zone="channels"
                  data-tv-index={0}
                  onClick={() => {
                    onSearchQueryChange?.('');
                    onSelectCountry('Tous');
                    onSelectGroup('Tous');
                    onSelectCategory('Tous');
                  }}
                  className="px-3.5 py-2 bg-[#D9381E] text-white text-xs font-semibold"
                >
                  {hasSearch ? 'Effacer la recherche' : 'Toutes les chaînes'}
                </button>
              </div>
            ) : (
              displayedChannels.map((ch, idx) => {
                const isActive = !activeReplay && ch.id === activeChannel?.id;
                const isRowFav = favoriteIds.has(ch.id);
                const liveProg = getCurrentProgramForChannel(epgPrograms, ch.id);
                const numLabel = String(ch.number || idx + 1).padStart(2, '0');
                const countryLabel = ch.country?.trim() || 'International';
                const prevCountryLabel =
                  idx > 0 ? displayedChannels[idx - 1].country?.trim() || 'International' : null;
                const showHeader = showCountryDividers && countryLabel !== prevCountryLabel;
                const countryMeta = countryCountMap.get(countryLabel);

                return (
                  <React.Fragment key={ch.id}>
                    {showHeader && (
                      <div
                        data-testid={`country-divider-${countryLabel}`}
                        className="px-2.5 py-1 bg-[#13161C] border-t border-[#22262E] flex items-center justify-between gap-2 select-none"
                      >
                        <span className="font-display text-[10px] font-bold uppercase tracking-wider text-[#F04E32] truncate">
                          {countryLabel}
                        </span>
                        <span className="text-[10px] font-mono-num text-[#8E929B] shrink-0">
                          {countryMeta ? `${countryMeta.code} · ${countryMeta.count}` : ch.countryCode}
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      data-tv-zone="channels"
                      data-tv-index={idx}
                      data-tv-active={isActive ? 'true' : undefined}
                      aria-current={isActive ? 'true' : undefined}
                      onFocus={(e) => e.currentTarget.scrollIntoView({ block: 'nearest' })}
                      onClick={() => handleChannelActivate(ch)}
                      className={`w-full min-h-[48px] px-2.5 py-2 text-left flex items-center gap-2.5 transition-colors ${
                        isActive
                          ? 'bg-[#1D2129] text-white'
                          : 'bg-transparent text-[#D8DBE2] hover:bg-[#15181E]'
                      }`}
                    >
                      <span
                        className={`w-6 text-[11px] font-mono-num shrink-0 flex items-center justify-center ${
                          isActive ? 'text-[#F04E32] font-bold' : 'text-[#7E828C]'
                        }`}
                      >
                        {isActive ? <Play className="w-3.5 h-3.5 fill-current" /> : numLabel}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`text-[13px] font-semibold truncate ${
                              isActive ? 'text-white' : 'text-[#EAECEF]'
                            }`}
                          >
                            {ch.name}
                          </span>
                          <span className="text-[10px] font-mono-num text-[#8E929B] shrink-0">
                            {ch.quality}
                          </span>
                        </div>

                        <p className="text-[11px] text-[#8E929B] truncate mt-0.5">
                          {liveProg ? liveProg.title : `${ch.groupTitle || ch.category} · ${countryLabel}`}
                        </p>
                      </div>

                      {isRowFav && (
                        <Star
                          aria-hidden="true"
                          className="w-3 h-3 text-amber-400 fill-current shrink-0"
                        />
                      )}
                    </button>
                  </React.Fragment>
                );
              })
            )}
          </div>
        </aside>
      </div>

      {/* COLUMN 3 (RIGHT): Live TV Screen + Clean Broadcast Action Dock */}
      <section
        aria-label="Écran TV en direct"
        className="flex-1 min-w-0 h-[46%] sm:h-full flex flex-col bg-[#08090B]"
      >
        {/* Video Viewport */}
        <div className="flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden">
          <VideoPlayer
            channel={activeChannel}
            channelIndex={activeChannelIndex}
            replayItem={activeReplay}
            currentProgram={currentProgram}
            nextProgram={nextProgram}
            isFavorite={isFav}
            onToggleFavorite={onToggleFavorite}
            onPrevChannel={onPrevChannel}
            onNextChannel={onNextChannel}
            onVerifyChannel={onVerifyChannel}
            onExitReplay={onExitReplay}
            replayProgressSeconds={replayProgressSeconds}
            onSaveReplayProgress={onSaveReplayProgress}
            tvMode={true}
            compactTv={true}
            watermarkConfig={watermarkConfig}
            proSettings={proSettings}
            recallChannel={recallChannel}
            onRecallChannel={onRecallChannel}
            onOpenCast={onOpenCast}
            controlRef={playerControlRef}
          />
        </div>

        {/* Slim 1-Line Broadcast Info & EPG Footer (all controls live directly inside the VideoPlayer) */}
        <div
          data-testid="tv-channel-info-bar"
          className="shrink-0 border-t border-[#22252A] bg-[#111316] px-3 py-2 flex items-center justify-between gap-3 min-h-[44px]"
        >
          <div className="flex items-baseline gap-2 min-w-0 flex-1">
            <span className="font-mono-num text-xs font-bold text-[#F04E32] shrink-0">
              {activeReplay ? 'VOD' : chNum}
            </span>
            <h1 className="font-display text-base sm:text-lg font-semibold uppercase tracking-wide text-[#F3F2EE] truncate">
              {activeReplay
                ? activeReplay.title
                : activeChannel?.name || 'Sélectionnez une chaîne'}
            </h1>
            {activeReplay ? (
              <span className="hidden md:inline text-[11px] text-[#9699A0] truncate">
                · {activeReplay.competition} · {activeReplay.durationMinutes} min
              </span>
            ) : (
              activeChannel && (
                <span className="hidden md:inline text-[11px] text-[#9699A0] truncate">
                  · {activeChannel.groupTitle || activeChannel.category} · {activeChannel.country} ·{' '}
                  <span className="font-mono-num">{activeChannel.quality}</span>
                </span>
              )
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0 max-w-[48%]">
            {(currentProgram || nextProgram || (activeXtreamExpLabel && catalogMode === 'xtream_only')) && (
              <span className="hidden lg:inline text-[11px] text-[#9699A0] truncate">
                {currentProgram
                  ? `${currentProgram.title} (${formatHourMinute(currentProgram.startIso)}–${formatHourMinute(currentProgram.endIso)})`
                  : nextProgram
                    ? `À suivre : ${nextProgram.title}`
                    : activeXtreamExpLabel}
              </span>
            )}

            {!activeReplay && canRefreshXtream && onRefreshXtream && (
              <button
                type="button"
                disabled={isRefreshingXtream}
                onClick={onRefreshXtream}
                className="px-2.5 h-7 border border-[#2C3038] bg-[#181B21] hover:bg-[#22262F] text-[#D2D5DC] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${isRefreshingXtream ? 'animate-spin' : ''}`} />
                <span>Actualiser</span>
              </button>
            )}

            <span className="hidden xl:inline text-[10px] font-mono-num text-[#7E828C] whitespace-nowrap">
              Haut/Bas Liste · Gauche {browseMode === 'country' ? 'Pays' : secondaryModeLabel} · Droite Lecteur
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};
