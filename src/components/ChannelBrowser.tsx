import React from 'react';
import { Check, Folder, Globe, Play, RefreshCw, Search, Star } from 'lucide-react';
import type { EpgProgram, SportCategory, SportsChannel, TvCategory } from '../types/iptv';
import { getCurrentProgramForChannel } from '../utils/epgEngine';

const SPORTS_LIST: SportCategory[] = [
  'Tous',
  'Football',
  'Basketball',
  'Tennis',
  'Sports Mécaniques',
  'Combat',
  'Extrême & Glisse',
  'Multisports',
];

interface ChannelBrowserProps {
  channels: SportsChannel[];
  allCountries: string[];
  allGroups?: string[];
  activeChannelId: string | null;
  favoriteIds: Set<string>;
  epgPrograms: EpgProgram[];
  searchQuery: string;
  selectedCategory: TvCategory;
  selectedSport: SportCategory;
  selectedCountry: string;
  selectedGroup?: string;
  verifiedOnly: boolean;
  isBatchVerifying: boolean;
  onSearchChange: (q: string) => void;
  onSportChange: (sport: SportCategory) => void;
  onCountryChange: (country: string) => void;
  onGroupChange?: (group: string) => void;
  onToggleVerifiedOnly: () => void;
  onBatchVerify: () => void;
  onSelectChannel: (channel: SportsChannel) => void;
  onToggleFavorite: (channelId: string) => void;
  onResetFilters: () => void;
}

export const ChannelBrowser: React.FC<ChannelBrowserProps> = ({
  channels,
  allCountries,
  allGroups = [],
  activeChannelId,
  favoriteIds,
  epgPrograms,
  searchQuery,
  selectedCategory,
  selectedSport,
  selectedCountry,
  selectedGroup = 'Tous',
  verifiedOnly,
  isBatchVerifying,
  onSearchChange,
  onSportChange,
  onCountryChange,
  onGroupChange,
  onToggleVerifiedOnly,
  onBatchVerify,
  onSelectChannel,
  onToggleFavorite,
  onResetFilters,
}) => {
  const showSportSubFilter = selectedCategory === 'Sport';

  return (
    <section
      aria-label="Zapping et répertoire des chaînes"
      className="flex flex-col border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]"
    >
      {/* Decoder Rail Header */}
      <div className="p-3.5 border-b border-[#DDDCD5] dark:border-[#22252A] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="font-display text-base font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE] truncate">
              {selectedCategory === 'Tous' ? 'Toutes les chaînes' : selectedCategory}
            </h2>
            <span className="text-xs font-mono-num text-[#5C5F66] dark:text-[#8E929B]">
              {channels.length}
            </span>
          </div>

          <button
            type="button"
            onClick={onBatchVerify}
            disabled={isBatchVerifying || channels.length === 0}
            className="px-2.5 py-1.5 min-h-[34px] text-[11px] font-medium border border-[#DDDCD5] dark:border-[#2C3038] bg-[#F8F7F4] dark:bg-[#181B20] text-[#121316] dark:text-[#E5E7EB] hover:bg-[#ECEAE3] dark:hover:bg-[#22262D] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isBatchVerifying ? 'animate-spin' : ''}`} />
            {isBatchVerifying ? 'Test...' : 'Vérifier'}
          </button>
        </div>

        {/* Search & Country Controls */}
        <div className="space-y-2">
          <div className="relative">
            <label htmlFor="channel-search" className="sr-only">
              Rechercher une chaîne TV
            </label>
            <Search className="w-3.5 h-3.5 text-[#7E828C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="channel-search"
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Rechercher une chaîne, un pays, un thème..."
              className="w-full h-9 pl-8 pr-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] placeholder:text-[#7E828C] focus:outline-none focus:border-[#D9381E]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-2">
            <div className="relative">
              <label htmlFor="country-filter" className="sr-only">
                Filtrer par pays
              </label>
              <Globe className="w-3.5 h-3.5 text-[#7E828C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="country-filter"
                value={selectedCountry}
                onChange={(e) => onCountryChange(e.target.value)}
                className="w-full h-9 pl-8 pr-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
              >
                <option value="Tous">Tous les pays ({allCountries.length})</option>
                {allCountries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </select>
            </div>

            {allGroups.length > 0 && onGroupChange && (
              <div className="relative">
                <label htmlFor="group-filter" className="sr-only">
                  Filtrer par bouquet fournisseur
                </label>
                <Folder className="w-3.5 h-3.5 text-[#7E828C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="group-filter"
                  value={selectedGroup}
                  onChange={(e) => onGroupChange(e.target.value)}
                  className="w-full h-9 pl-8 pr-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                >
                  <option value="Tous">Tous les bouquets ({allGroups.length})</option>
                  {allGroups.map((grp) => (
                    <option key={grp} value={grp}>
                      {grp}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {showSportSubFilter && (
              <div>
                <label htmlFor="sport-subfilter" className="sr-only">
                  Filtrer par discipline sportive
                </label>
                <select
                  id="sport-subfilter"
                  value={selectedSport}
                  onChange={(e) => onSportChange(e.target.value as SportCategory)}
                  className="w-full h-9 px-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#0B0C0E] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
                >
                  {SPORTS_LIST.map((sp) => (
                    <option key={sp} value={sp}>
                      {sp === 'Tous' ? 'Toutes les disciplines sportives' : sp}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Verified Toggle */}
        <div className="flex items-center justify-between text-[11px] pt-0.5">
          <label className="inline-flex items-center gap-2 cursor-pointer text-[#5C5F66] dark:text-[#9699A0] select-none">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={onToggleVerifiedOnly}
              className="w-3.5 h-3.5 accent-[#D9381E] cursor-pointer"
            />
            <span>Flux vérifiés uniquement</span>
          </label>

          {(selectedSport !== 'Tous' || selectedCountry !== 'Tous' || selectedGroup !== 'Tous' || searchQuery || verifiedOnly || selectedCategory !== 'Tous') && (
            <button
              type="button"
              onClick={onResetFilters}
              className="text-[#D9381E] font-medium hover:underline whitespace-nowrap"
            >
              Tout afficher
            </button>
          )}
        </div>
      </div>

      {/* Numbered TV Zapping List */}
      <div className="divide-y divide-[#ECEAE3] dark:divide-[#1C1F25] max-h-[580px] overflow-y-auto thin-scrollbar">
        {channels.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className="text-xs text-[#5C5F66] dark:text-[#9699A0]">
              Aucune chaîne trouvée pour ces critères.
            </p>
            <button
              type="button"
              onClick={onResetFilters}
              className="px-3.5 py-2 text-xs font-semibold bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#0B0C0E]"
            >
              Réinitialiser les filtres
            </button>
          </div>
        ) : (
          channels.map((ch, idx) => {
            const isActive = ch.id === activeChannelId;
            const isFav = favoriteIds.has(ch.id);
            const liveProg = getCurrentProgramForChannel(epgPrograms, ch.id);
            const chNum = String(ch.number || idx + 1).padStart(2, '0');

            return (
              <div
                key={ch.id}
                className={`flex items-center gap-2 px-3.5 py-2.5 transition-colors ${
                  isActive
                    ? 'bg-[#121316] text-white dark:bg-[#1E2229] dark:text-[#F3F2EE]'
                    : 'hover:bg-[#F6F5F1] dark:hover:bg-[#16191F]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectChannel(ch)}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left focus-visible:outline-none"
                >
                  <span
                    className={`w-6 text-xs font-mono-num shrink-0 ${
                      isActive ? 'text-[#F04E32] font-semibold' : 'text-[#7E828C]'
                    }`}
                  >
                    {isActive ? <Play className="w-3.5 h-3.5 fill-current" /> : chNum}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-[13px] font-semibold truncate ${
                          isActive ? 'text-white' : 'text-[#121316] dark:text-[#F3F2EE]'
                        }`}
                      >
                        {ch.name}
                      </span>
                      <span
                        className={`text-[10px] font-mono-num shrink-0 ${
                          isActive ? 'text-white/70' : 'text-[#7E828C]'
                        }`}
                      >
                        {ch.quality}
                      </span>
                    </div>

                    <div
                      className={`flex items-center gap-1.5 text-[11px] truncate mt-0.5 ${
                        isActive ? 'text-white/75' : 'text-[#5C5F66] dark:text-[#8E929B]'
                      }`}
                    >
                      <span>{ch.category === 'Sport' && ch.sport ? ch.sport : ch.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{ch.country}</span>
                      {ch.status === 'verified' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-0.5 ${
                              isActive ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            <Check className="w-3 h-3" />
                            OK
                          </span>
                        </>
                      )}
                      {ch.status === 'offline' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#D9381E]">HS</span>
                        </>
                      )}
                    </div>

                    {liveProg && (
                      <p
                        className={`text-[11px] truncate mt-0.5 ${
                          isActive ? 'text-white/65' : 'text-[#7E828C]'
                        }`}
                      >
                        {liveProg.title}
                      </p>
                    )}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(ch.id)}
                  aria-label={isFav ? `Retirer ${ch.name} des favoris` : `Ajouter ${ch.name} aux favoris`}
                  aria-pressed={isFav}
                  className={`min-w-[36px] min-h-[36px] flex items-center justify-center transition-colors shrink-0 ${
                    isFav
                      ? 'text-amber-500'
                      : isActive
                        ? 'text-white/45 hover:text-white'
                        : 'text-[#9A9EA7] hover:text-[#121316] dark:hover:text-white'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-current' : ''}`} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
