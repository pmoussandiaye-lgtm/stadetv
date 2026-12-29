import React, { useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, Clock, Play, RotateCcw } from 'lucide-react';
import type { EpgProgram, MatchAlert, SportsChannel, TvCategory } from '../types/iptv';
import { computeProgramMetrics, formatHourMinute } from '../utils/epgEngine';
import { clampEpgOffsetHours, formatEpgOffsetLabel } from '../utils/proSettings';

interface EpgGuideViewProps {
  channels: SportsChannel[];
  programs: EpgProgram[];
  onRequestPrograms: (channels: SportsChannel[]) => void;
  alerts: MatchAlert[];
  onWatchChannel: (channel: SportsChannel) => void;
  onPlayProgramReplay: (program: EpgProgram, channel: SportsChannel) => void;
  onToggleProgramAlert: (program: EpgProgram, channel: SportsChannel) => void;
  epgOffsetHours?: number;
  onChangeEpgOffset?: (hours: number) => void;
  autoSwitchOnReminder?: boolean;
  onToggleAutoSwitchReminder?: (enabled: boolean) => void;
}

const EPG_CATEGORIES: TvCategory[] = [
  'Tous',
  'Islamique',
  'Sport',
  'Actualités',
  'Cinéma & Séries',
  'Documentaires',
  'Divertissement',
  'Musique',
  'Jeunesse',
];

export const EpgGuideView: React.FC<EpgGuideViewProps> = ({
  channels,
  programs,
  onRequestPrograms,
  alerts,
  onWatchChannel,
  onPlayProgramReplay,
  onToggleProgramAlert,
  epgOffsetHours = 0,
  onChangeEpgOffset,
  autoSwitchOnReminder = true,
  onToggleAutoSwitchReminder,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<TvCategory>('Tous');
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);

  // Build 8 hourly slots starting 2 hours ago
  const timeSlots = useMemo(() => {
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() - 2);
    return Array.from({ length: 8 }, (_, idx) => new Date(start.getTime() + idx * 3600000));
  }, [now]);

  const windowStartMs = timeSlots[0].getTime();
  const windowEndMs = timeSlots[timeSlots.length - 1].getTime() + 3600000;
  const totalWindowMs = windowEndMs - windowStartMs;
  const nowLinePercent = Math.min(100, Math.max(0, ((now.getTime() - windowStartMs) / totalWindowMs) * 100));

  const filteredChannels = useMemo(() => {
    if (categoryFilter === 'Tous') return channels.slice(0, 24);
    return channels.filter((c) => c.category === categoryFilter).slice(0, 24);
  }, [channels, categoryFilter]);

  useEffect(() => {
    onRequestPrograms(filteredChannels);
  }, [filteredChannels, onRequestPrograms]);

  const alertTargetIds = useMemo(() => new Set(alerts.map((a) => a.targetId)), [alerts]);

  const selectedProgram = useMemo(() => {
    if (selectedProgramId) {
      const match = programs.find((p) => p.id === selectedProgramId);
      if (match) return match;
    }
    const visibleIds = new Set(filteredChannels.map((c) => c.id));
    const visiblePrograms = programs.filter((p) => visibleIds.has(p.channelId));
    const firstLive = visiblePrograms.find((p) => computeProgramMetrics(p, now).status === 'live');
    return firstLive || visiblePrograms[0] || null;
  }, [programs, filteredChannels, selectedProgramId, now]);

  const selectedChannel = useMemo(
    () => (selectedProgram ? channels.find((c) => c.id === selectedProgram.channelId) || null : null),
    [channels, selectedProgram]
  );

  const selectedMetrics = selectedProgram ? computeProgramMetrics(selectedProgram, now) : null;
  const selectedHasAlert = selectedProgram ? alertTargetIds.has(selectedProgram.id) : false;

  if (channels.length === 0) {
    return (
      <div className="p-10 text-center border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]">
        <h1 className="font-display text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
          Guide TV
        </h1>
        <p className="mt-2 text-sm text-[#5C5F66] dark:text-[#8E929B]">
          Connectez votre compte Xtream Codes pour afficher les programmes réels de vos chaînes. Les chaînes gratuites intégrées ne publient pas de guide.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Category Underline Bar */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
              Guide des Programmes TV (EPG)
            </h1>
            <p className="text-xs sm:text-sm text-[#5C5F66] dark:text-[#8E929B] mt-1">
              Programmes réels fournis par votre abonnement Xtream Codes : regardez le direct ou activez un rappel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onChangeEpgOffset && (
              <div className="inline-flex items-center border border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#15181F] text-xs">
                <span className="px-2 py-1.5 text-[#5C5F66] dark:text-[#9699A0] inline-flex items-center gap-1 border-r border-[#DDDCD5] dark:border-[#2A2D34]">
                  <Clock className="w-3 h-3 text-[#FF5A36]" />
                  <span>EPG</span>
                </span>
                <button
                  type="button"
                  onClick={() => onChangeEpgOffset(clampEpgOffsetHours(epgOffsetHours - 1))}
                  aria-label="Décaler le guide TV de -1 heure"
                  className="px-2 py-1.5 font-mono-num hover:bg-[#ECEAE3] dark:hover:bg-[#222630] text-[#121316] dark:text-white"
                >
                  -1h
                </button>
                <span className="px-2 py-1.5 font-mono-num font-semibold text-[#121316] dark:text-[#F3F2EE]">
                  {formatEpgOffsetLabel(epgOffsetHours)}
                </span>
                <button
                  type="button"
                  onClick={() => onChangeEpgOffset(clampEpgOffsetHours(epgOffsetHours + 1))}
                  aria-label="Décaler le guide TV de +1 heure"
                  className="px-2 py-1.5 font-mono-num hover:bg-[#ECEAE3] dark:hover:bg-[#222630] text-[#121316] dark:text-white"
                >
                  +1h
                </button>
              </div>
            )}

            {onToggleAutoSwitchReminder && (
              <button
                type="button"
                aria-pressed={autoSwitchOnReminder}
                onClick={() => onToggleAutoSwitchReminder(!autoSwitchOnReminder)}
                className={`px-2.5 py-1.5 border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  autoSwitchOnReminder
                    ? 'border-[#D9381E] bg-[#D9381E]/15 text-[#121316] dark:text-white'
                    : 'border-[#DDDCD5] dark:border-[#2A2D34] bg-[#F8F7F4] dark:bg-[#15181F] text-[#5C5F66] dark:text-[#9699A0]'
                }`}
              >
                <BellRing className="w-3.5 h-3.5 text-[#FF5A36]" />
                <span>Bascule auto ({alerts.length})</span>
              </button>
            )}

            <span className="text-xs font-mono-num text-[#5C5F66] dark:text-[#8E929B] shrink-0">
              {now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        </div>

        <div
          className="flex items-center gap-5 overflow-x-auto thin-scrollbar border-b border-[#DDDCD5] dark:border-[#22252A]"
          role="tablist"
          aria-label="Filtrer le guide TV par catégorie"
        >
          {EPG_CATEGORIES.map((cat) => {
            const active = categoryFilter === cat;
            const count = cat === 'Tous' ? channels.length : channels.filter((c) => c.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCategoryFilter(cat);
                  setSelectedProgramId(null);
                }}
                className={`relative pb-2.5 pt-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-baseline gap-1.5 ${
                  active
                    ? 'text-[#121316] dark:text-[#F3F2EE] font-semibold'
                    : 'text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-[#F3F2EE]'
                }`}
              >
                <span>{cat}</span>
                <span className="text-[10px] font-mono-num opacity-70">{count}</span>
                {active && <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-0.5 bg-[#D9381E]" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Program Inspector Bar */}
      {selectedProgram && selectedChannel && selectedMetrics && (
        <div className="p-4 sm:p-5 border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C5F66] dark:text-[#8E929B]">
              <span className="font-mono-num font-semibold text-[#121316] dark:text-[#F3F2EE]">
                {String(selectedChannel.number ?? 1).padStart(2, '0')}
              </span>
              <span className="font-semibold text-[#121316] dark:text-[#F3F2EE]">{selectedChannel.name}</span>
              <span aria-hidden="true">/</span>
              <span>{selectedChannel.category}</span>
              <span aria-hidden="true">/</span>
              <span>{selectedProgram.competition}</span>
              <span aria-hidden="true">/</span>
              <span className="font-mono-num">
                {formatHourMinute(selectedProgram.startIso)} – {formatHourMinute(selectedProgram.endIso)}
              </span>
              <span aria-hidden="true">/</span>
              <span
                className={
                  selectedMetrics.status === 'live'
                    ? 'text-[#D9381E] font-semibold'
                    : selectedMetrics.status === 'past'
                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                      : 'text-[#5C5F66] dark:text-[#9699A0]'
                }
              >
                {selectedMetrics.status === 'live'
                  ? `En cours (${selectedMetrics.remainingMinutes} min restantes)`
                  : selectedMetrics.status === 'past'
                    ? 'Terminé'
                    : 'À venir'}
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
              {selectedProgram.title}
            </h2>
            <p className="text-xs sm:text-sm text-[#5C5F66] dark:text-[#9699A0] max-w-3xl">
              {selectedProgram.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {selectedMetrics.status === 'live' && (
              <button
                type="button"
                onClick={() => onWatchChannel(selectedChannel)}
                className="px-4 py-2.5 min-h-[42px] bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] hover:bg-[#2A2D34] dark:hover:bg-[#E2E0D8] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Regarder en direct
              </button>
            )}

            {selectedMetrics.status === 'past' && selectedProgram.replayStreamUrl && (
              <button
                type="button"
                onClick={() => onPlayProgramReplay(selectedProgram, selectedChannel)}
                className="px-4 py-2.5 min-h-[42px] bg-[#D9381E] hover:bg-[#B82D16] text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Voir en Replay
              </button>
            )}

            {selectedMetrics.status !== 'past' && (
              <button
                type="button"
                onClick={() => onToggleProgramAlert(selectedProgram, selectedChannel)}
                aria-pressed={selectedHasAlert}
                className={`px-4 py-2.5 min-h-[42px] border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
                  selectedHasAlert
                    ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-600'
                    : 'border-[#DDDCD5] dark:border-[#2C3038] bg-[#F8F7F4] dark:bg-[#181B20] text-[#121316] dark:text-[#E5E7EB] hover:bg-[#ECEAE3] dark:hover:bg-[#22262D]'
                }`}
              >
                {selectedHasAlert ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                {selectedHasAlert ? 'Alerte activée' : 'Activer l’alerte'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Horizontal Scrollable EPG Timeline Grid */}
      <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] overflow-x-auto thin-scrollbar">
        <div className="min-w-[960px]">
          {/* Time Header Row */}
          <div className="grid grid-cols-[230px_1fr] border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0B0C0E]">
            <div className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B] border-r border-[#DDDCD5] dark:border-[#22252A]">
              Chaînes ({filteredChannels.length})
            </div>
            <div className="relative grid grid-cols-8">
              {timeSlots.map((slot) => (
                <div
                  key={slot.toISOString()}
                  className="px-3 py-3 text-xs font-mono-num font-medium text-[#5C5F66] dark:text-[#9699A0] border-r border-[#DDDCD5]/70 dark:border-[#22252A]/70 last:border-r-0"
                >
                  {slot.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                </div>
              ))}
              {/* Current Time Marker Header */}
              <div
                aria-hidden="true"
                className="absolute top-0 bottom-0 w-0.5 bg-[#D9381E] z-20 pointer-events-none"
                style={{ left: `${nowLinePercent}%` }}
              />
            </div>
          </div>

          {/* Channel Timeline Rows */}
          <div className="divide-y divide-[#ECEAE3] dark:divide-[#1D2026]">
            {filteredChannels.map((ch, idx) => {
              const chProgs = programs.filter((p) => p.channelId === ch.id);
              const chNumber = String(ch.number ?? idx + 1).padStart(2, '0');
              return (
                <div key={ch.id} className="grid grid-cols-[230px_1fr]">
                  {/* Channel Label Column */}
                  <button
                    type="button"
                    onClick={() => onWatchChannel(ch)}
                    className="flex items-center gap-2.5 px-3.5 py-3 text-left border-r border-[#DDDCD5] dark:border-[#22252A] hover:bg-[#F8F7F4] dark:hover:bg-[#171A1F] transition-colors"
                  >
                    <span className="font-mono-num text-xs text-[#7E828C] w-6 shrink-0">{chNumber}</span>
                    <span className="w-8 h-8 bg-[#F3F2EE] dark:bg-[#1C1F26] border border-[#DDDCD5] dark:border-[#2C3038] text-[11px] font-display font-bold flex items-center justify-center text-[#121316] dark:text-[#F3F2EE] shrink-0">
                      {ch.shortCode}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">
                        {ch.name}
                      </span>
                      <span className="block text-[11px] text-[#5C5F66] dark:text-[#8E929B] truncate">
                        {ch.country} · {ch.sport || ch.category}
                      </span>
                    </span>
                  </button>

                  {/* Programs Timeline Track */}
                  <div className="relative h-16">
                    {/* Current Time Vertical Hairline */}
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 w-0.5 bg-[#D9381E]/85 z-20 pointer-events-none"
                      style={{ left: `${nowLinePercent}%` }}
                    />

                    {chProgs.length === 0 && (
                      <span className="absolute inset-0 flex items-center px-4 text-xs text-[#5C5F66] dark:text-[#8E929B]">
                        Programme non communiqué
                      </span>
                    )}
                    {chProgs.map((prog) => {
                      const pStart = Math.max(windowStartMs, new Date(prog.startIso).getTime());
                      const pEnd = Math.min(windowEndMs, new Date(prog.endIso).getTime());
                      if (pEnd <= windowStartMs || pStart >= windowEndMs) return null;

                      const leftPct = ((pStart - windowStartMs) / totalWindowMs) * 100;
                      const widthPct = Math.max(4, ((pEnd - pStart) / totalWindowMs) * 100);
                      const metrics = computeProgramMetrics(prog, now);
                      const isSelected = selectedProgram?.id === prog.id;
                      const hasAlert = alertTargetIds.has(prog.id);

                      return (
                        <button
                          key={prog.id}
                          type="button"
                          onClick={() => setSelectedProgramId(prog.id)}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                          className={`absolute top-1.5 bottom-1.5 px-2.5 py-1.5 text-left border overflow-hidden transition-colors ${
                            isSelected
                              ? 'border-[#121316] dark:border-[#F3F2EE] bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B] z-10'
                              : metrics.status === 'live'
                                ? 'border-[#D9381E]/50 bg-[#FDF3F1] dark:bg-[#1E1413] text-[#121316] dark:text-[#F3F2EE] hover:border-[#D9381E]'
                                : 'border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0D0F12] text-[#121316] dark:text-[#E5E7EB] hover:bg-[#ECEAE3] dark:hover:bg-[#181B20]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold truncate">{prog.title}</span>
                            {hasAlert && (
                              <BellRing
                                className={`w-3 h-3 shrink-0 ${
                                  isSelected ? 'text-emerald-400 dark:text-emerald-700' : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              />
                            )}
                          </div>
                          <div
                            className={`text-[11px] font-mono-num truncate mt-0.5 ${
                              isSelected
                                ? 'text-white/75 dark:text-[#08090B]/75'
                                : 'text-[#5C5F66] dark:text-[#8E929B]'
                            }`}
                          >
                            {formatHourMinute(prog.startIso)} – {formatHourMinute(prog.endIso)}
                            {metrics.status === 'live' ? ' · Direct' : metrics.status === 'past' ? ' · Terminé' : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
