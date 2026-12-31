import React, { useEffect, useMemo, useRef } from 'react';
import { Clock, EyeOff, Play, RefreshCw, Search, Star, X } from 'lucide-react';
import type { EpgProgram, ReplayItem, SportsChannel, TvCategory } from '../types/iptv';
import type { CountrySummary, TvBrowseMode } from '../utils/iptvFeatures';
import { computeProgramMetrics, formatHourMinute, getCurrentProgramForChannel } from '../utils/epgEngine';
import { useGrowingCount } from '../utils/tvLocalDialog';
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
  onSaveReplayProgress: (replayId: string, seconds: number, duration: number) => void;
  nextEpisode?: ReplayItem | null;
  onPlayNextEpisode?: () => void;
  onQuickSelect: (channel: SportsChannel) => void;
  onNeedGuide: (channels: SportsChannel[]) => void;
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
  nextEpisode = null,
  onPlayNextEpisode,
  onQuickSelect,
  onNeedGuide,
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

  // Always keep clean Pays + Catégories navigation instead of messy raw provider M3U group-title bouquets
  const useProviderGroups = false;
  const secondaryModeLabel = 'Genres';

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
  const activeRow = displayedChannels.findIndex((c) => c.id === activeChannel?.id);
  const [rowCount, reachRow] = useGrowingCount(
    displayedChannels.length,
    `${browseMode}|${selectedCountry}|${selectedCategory}|${selectedGroup}|${searchQuery}|${catalogMode}`,
    100,
    activeRow + 40
  );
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
      className="h-[calc(100vh-52px)] w-full flex flex-col-reverse sm:flex-row sm:gap-3 sm:px-3 sm:pb-3 bg-[#0A0C0F] text-[#F3F2EE] overflow-hidden"
    >
      {/* LEFT TWO VERTICAL COLUMNS (IPTV Smarters Pro style: Col 1 Countries/Categories, Col 2 Channels) */}
      <div className="w-full sm:w-auto h-[54%] sm:h-full flex flex-row sm:gap-3 shrink-0 overflow-hidden">
        {/* COLUMN 1: Vertical Countries / Categories / Bouquets */}
        <aside
          aria-label={
            browseMode === 'country'
              ? 'Liste des pays'
              : useProviderGroups
                ? 'Liste des bouquets'
                : 'Liste des catégories'
          }
          className="w-[38%] sm:w-[164px] lg:w-[210px] xl:w-[240px] h-full flex flex-col bg-[#0E1116] shrink-0"
        >
          {/* Compact 2-Button Mode Switch (Pays | Catég. / Bouquets) */}
          <div
            role="group"
            aria-label="Trier les chaînes"
            className="grid grid-cols-2 shrink-0"
          >
            <button
              type="button"
              data-tv-zone="mode"
              data-tv-index={0}
              aria-pressed={browseMode === 'country'}
              onClick={() => onSelectBrowseMode('country')}
              className={`h-11 px-1.5 text-sm font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                browseMode === 'country'
                  ? 'bg-[#F3F2EE] text-[#08090B]'
                  : 'bg-[#171B22] text-[#B5B9C2] hover:text-white'
              }`}
            >
                            <span>Pays</span>
            </button>

            <button
              type="button"
              data-tv-zone="mode"
              data-tv-index={1}
              aria-pressed={browseMode === 'category'}
              onClick={() => onSelectBrowseMode('category')}
              className={`h-11 px-1.5 text-sm font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                browseMode === 'category'
                  ? 'bg-[#F3F2EE] text-[#08090B]'
                  : 'bg-[#171B22] text-[#B5B9C2] hover:text-white'
              }`}
            >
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
            className="flex-1 overflow-y-auto thin-scrollbar"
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
                  className={`w-full min-h-[44px] px-3 py-2 text-left text-sm font-medium flex items-center justify-between gap-2 transition-colors ${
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
                      className={`text-xs font-mono-num shrink-0 ${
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
          className="w-[62%] sm:w-[260px] lg:w-[320px] xl:w-[380px] h-full flex flex-col bg-[#0E1116] shrink-0"
        >
          {/* Active Country / Category Header */}
          <div className="h-11 px-3 flex items-center justify-between gap-2 shrink-0">
            <span className="text-sm font-semibold text-[#F3F2EE] truncate">
              {catalogMode === 'xtream_only' && activeXtreamName && activeFilterHeading === 'Tous les pays'
                ? activeXtreamName
                : activeFilterHeading}
            </span>
            <span className="text-xs font-mono-num text-[#9BA0AB] shrink-0">
              {displayedChannels.length}
            </span>
          </div>

          {/* Fast Live Channel Search Bar */}
          {onSearchQueryChange && (
            <div className="px-2 pb-2 shrink-0">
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
                    } else if (e.key === 'Enter' && hasSearch && displayedChannels.length > 0) {
                      e.preventDefault();
                      onSelectChannel(displayedChannels[0]);
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Rechercher"
                  aria-label="Rechercher une chaîne TV en direct"
                  data-testid="live-channel-search-input"
                  className="w-full h-10 pl-9 pr-8 bg-[#171B22] text-sm text-[#F3F2EE] placeholder:text-[#7E828C] focus:outline-none transition-colors"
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
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollTop + el.clientHeight > el.scrollHeight - 600) reachRow(rowCount);
            }}
            className="flex-1 overflow-y-auto thin-scrollbar"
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
              displayedChannels.slice(0, rowCount).map((ch, idx) => {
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
                        className="px-3 pt-3 pb-1 flex items-center justify-between gap-2 select-none"
                      >
                        <span className="text-xs font-semibold text-[#FF5A36] truncate">
                          {countryLabel}
                        </span>
                        <span className="text-xs font-mono-num text-[#9BA0AB] shrink-0">
                          {countryMeta ? countryMeta.count : ""}
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      data-tv-zone="channels"
                      data-tv-index={idx}
                      data-tv-active={isActive ? 'true' : undefined}
                      aria-current={isActive ? 'true' : undefined}
                      onFocus={(e) => {
                        reachRow(idx);
                        e.currentTarget.scrollIntoView({ block: 'nearest' });
                      }}
                      onClick={() => handleChannelActivate(ch)}
                      className={`w-full min-h-[56px] px-3 py-2 text-left flex items-center gap-2.5 transition-colors ${
                        isActive
                          ? 'bg-[#232833] text-white'
                          : 'bg-transparent text-[#D8DBE2] hover:bg-[#15181E]'
                      }`}
                    >
                      <span
                        className={`min-w-8 text-xs font-mono-num shrink-0 flex items-center justify-center ${
                          isActive ? 'text-[#F04E32] font-bold' : 'text-[#7E828C]'
                        }`}
                      >
                        {isActive ? <Play className="w-3.5 h-3.5 fill-current" /> : numLabel}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={`text-[15px] font-medium truncate ${
                              isActive ? 'text-white' : 'text-[#EAECEF]'
                            }`}
                          >
                            {ch.name}
                          </span>
                          <span className="text-[11px] font-mono-num text-[#8E929B] shrink-0">
                            {ch.quality}
                          </span>
                        </div>

                        <p className="text-xs text-[#9BA0AB] truncate mt-0.5">
                          {liveProg ? liveProg.title : `${ch.category} · ${countryLabel}`}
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

      {/* Right: preview on top, what is on now underneath */}
      <section aria-label="Écran TV en direct" className="flex-1 min-w-0 h-[46%] sm:h-full flex flex-col sm:gap-3">
        <div className="flex-1 sm:flex-none sm:aspect-video min-h-0 sm:max-h-[72%] bg-black overflow-hidden">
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
            nextEpisode={nextEpisode}
            onPlayNextEpisode={onPlayNextEpisode}
            quickChannels={channels}
            epgPrograms={epgPrograms}
            onQuickSelect={onQuickSelect}
            onNeedGuide={onNeedGuide}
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

        <div data-testid="tv-channel-info-bar" className="sm:flex-1 min-h-0 overflow-hidden bg-[#0E1116] px-4 py-2 sm:py-3 flex flex-col gap-2">
          <div className="flex items-baseline gap-3 min-w-0">
            {!activeReplay && <span className="font-mono-num text-base font-semibold text-[#FF5A36] shrink-0">{chNum}</span>}
            <h1 className="font-display text-xl font-semibold truncate">
              {activeReplay ? activeReplay.title : activeChannel?.name || 'Choisissez une chaîne'}
            </h1>
            {isFav && !activeReplay && <Star aria-label="Favori" className="w-4 h-4 text-amber-400 fill-current shrink-0 self-center" />}
            <span className="text-sm text-[#9BA0AB] truncate">
              {activeReplay ? activeReplay.competition : activeChannel ? `${activeChannel.country} · ${activeChannel.quality}` : ''}
            </span>
          </div>

          {!activeReplay && currentProgram && (
            <div className="hidden sm:block">
              <p className="text-sm truncate">
                <span className="font-mono-num text-[#9BA0AB] mr-2">
                  {formatHourMinute(currentProgram.startIso)} – {formatHourMinute(currentProgram.endIso)}
                </span>
                {currentProgram.title}
              </p>
              <div className="mt-1.5 h-1 bg-[#232833]">
                <div className="h-full bg-[#D9381E]" style={{ width: `${computeProgramMetrics(currentProgram).progressPercent}%` }} />
              </div>
            </div>
          )}
          {!activeReplay && nextProgram && (
            <p className="hidden sm:block text-sm text-[#9BA0AB] truncate">
              <span className="font-mono-num mr-2">{formatHourMinute(nextProgram.startIso)}</span>
              {nextProgram.title}
            </p>
          )}

          <div className="hidden sm:flex mt-auto items-center justify-between gap-3 text-sm text-[#9BA0AB]">
            <span className="truncate">OK : aperçu · OK encore : plein écran</span>
            {!activeReplay && canRefreshXtream && onRefreshXtream && (
              <button
                type="button"
                disabled={isRefreshingXtream}
                onClick={onRefreshXtream}
                className="h-9 px-3 bg-[#171B22] text-[#E5E7EB] inline-flex items-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshingXtream ? 'animate-spin' : ''}`} />
                {isRefreshingXtream ? 'Actualisation…' : 'Actualiser'}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
