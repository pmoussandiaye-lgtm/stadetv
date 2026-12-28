import React, { useMemo, useState } from 'react';
import { Bell, BellRing, Play, RefreshCw, Trash2 } from 'lucide-react';
import type { LiveMatchScore, MatchAlert, SportCategory } from '../types/iptv';

interface LiveScoresViewProps {
  matches: LiveMatchScore[];
  alerts: MatchAlert[];
  isLoading: boolean;
  lastUpdated: string | null;
  onRefreshScores: () => void;
  onToggleMatchAlert: (match: LiveMatchScore) => void;
  onRemoveAlert: (alertId: string) => void;
  onTriggerTestAlert: () => void;
  onWatchMatchChannel: (channelId: string) => void;
}

const SCORE_SPORTS: SportCategory[] = ['Tous', 'Football', 'Basketball', 'Tennis', 'Sports Mécaniques'];

export const LiveScoresView: React.FC<LiveScoresViewProps> = ({
  matches,
  alerts,
  isLoading,
  lastUpdated,
  onRefreshScores,
  onToggleMatchAlert,
  onRemoveAlert,
  onTriggerTestAlert,
  onWatchMatchChannel,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'live' | 'upcoming' | 'finished'>('all');
  const [sportFilter, setSportFilter] = useState<SportCategory>('Tous');

  const alertTargetIds = useMemo(() => new Set(alerts.map((a) => a.targetId)), [alerts]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (sportFilter !== 'Tous' && m.sport !== sportFilter) return false;
      return true;
    });
  }, [matches, statusFilter, sportFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
            Scores en Temps Réel &amp; Alertes Matchs
          </h1>
          <p className="text-xs sm:text-sm text-[#5C5F66] dark:text-[#8E929B] mt-1">
            Suivez les résultats en direct, programmez vos rappels coup d’envoi et basculez vers la chaîne diffuseuse.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onTriggerTestAlert}
            className="px-3.5 py-2 min-h-[40px] border border-[#DDDCD5] dark:border-[#2C3038] bg-white dark:bg-[#111316] text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] hover:bg-[#ECEAE3] dark:hover:bg-[#1C1F26] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <BellRing className="w-3.5 h-3.5 text-[#D9381E]" />
            Tester une alerte
          </button>

          <button
            type="button"
            onClick={onRefreshScores}
            disabled={isLoading}
            className="px-4 py-2 min-h-[40px] bg-[#121316] dark:bg-[#F3F2EE] hover:bg-[#2A2D34] dark:hover:bg-[#E2E0D8] text-white dark:text-[#08090B] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Actualiser les scores
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#DDDCD5] dark:border-[#22252A] pb-0">
        <div
          className="flex items-center gap-5 overflow-x-auto thin-scrollbar"
          role="tablist"
          aria-label="Filtrer par statut de match"
        >
          {[
            { id: 'all' as const, label: 'Tous' },
            { id: 'live' as const, label: 'En direct' },
            { id: 'upcoming' as const, label: 'À venir' },
            { id: 'finished' as const, label: 'Terminés' },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab.id)}
                className={`relative pb-2.5 pt-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'text-[#121316] dark:text-[#F3F2EE] font-semibold'
                    : 'text-[#5C5F66] dark:text-[#8E929B] hover:text-[#121316] dark:hover:text-[#F3F2EE]'
                }`}
              >
                {tab.label}
                {active && <span aria-hidden="true" className="absolute bottom-0 inset-x-0 h-0.5 bg-[#D9381E]" />}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 pb-2 overflow-x-auto thin-scrollbar">
          {SCORE_SPORTS.map((sp) => {
            const active = sportFilter === sp;
            return (
              <button
                key={sp}
                type="button"
                onClick={() => setSportFilter(sp)}
                className={`px-3 py-1 min-h-[30px] text-xs font-medium border transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#121316] dark:border-[#F3F2EE] bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B]'
                    : 'border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] text-[#5C5F66] dark:text-[#9699A0] hover:text-[#121316] dark:hover:text-[#F3F2EE]'
                }`}
              >
                {sp}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Grid: Scoreboard + Active Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5 items-start">
        {/* Match List */}
        <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0B0C0E] flex items-center justify-between text-[11px] font-mono-num text-[#5C5F66] dark:text-[#8E929B]">
            <span>
              {filteredMatches.length} RENCONTRE{filteredMatches.length > 1 ? 'S' : ''}
            </span>
            {lastUpdated && (
              <span>
                MAJ {new Date(lastUpdated).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>

          {filteredMatches.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5C5F66] dark:text-[#8E929B]">
              Aucun match pour ce filtre.
            </div>
          ) : (
            <div className="divide-y divide-[#ECEAE3] dark:divide-[#1D2026]">
              {filteredMatches.map((m) => {
                const hasAlert = alertTargetIds.has(m.id);
                return (
                  <div
                    key={m.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F8F7F4] dark:hover:bg-[#16191E] transition-colors"
                  >
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5C5F66] dark:text-[#8E929B]">
                        <span
                          className={
                            m.status === 'live'
                              ? 'font-mono-num font-semibold text-[#D9381E]'
                              : m.status === 'upcoming'
                                ? 'font-mono-num font-medium text-amber-700 dark:text-amber-400'
                                : 'font-mono-num text-[#7E828C]'
                          }
                        >
                          {m.status === 'live' ? `DIRECT ${m.clock}` : m.clock}
                        </span>
                        <span aria-hidden="true">/</span>
                        <span className="font-medium text-[#121316] dark:text-[#E5E7EB]">{m.league}</span>
                        <span aria-hidden="true">/</span>
                        <span>{m.country}</span>
                        {m.venue && (
                          <>
                            <span aria-hidden="true">/</span>
                            <span className="truncate">{m.venue}</span>
                          </>
                        )}
                      </div>

                      {/* Teams & Tabular Broadcast Scoreboard */}
                      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 max-w-xl">
                        <span className="text-sm sm:text-base font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">
                          {m.homeTeam}
                        </span>
                        <span className="px-3 py-1 bg-[#F3F2EE] dark:bg-[#08090B] border border-[#DDDCD5] dark:border-[#2C3038] font-mono-num text-sm sm:text-base font-bold text-[#121316] dark:text-[#F3F2EE] whitespace-nowrap">
                          {m.homeScore} — {m.awayScore}
                        </span>
                        <span className="text-sm sm:text-base font-semibold text-[#121316] dark:text-[#F3F2EE] truncate text-right">
                          {m.awayTeam}
                        </span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      {m.channelId && (
                        <button
                          type="button"
                          onClick={() => onWatchMatchChannel(m.channelId!)}
                          className="px-3 py-2 min-h-[38px] bg-[#121316] dark:bg-[#F3F2EE] hover:bg-[#D9381E] dark:hover:bg-[#D9381E] text-white dark:text-[#08090B] dark:hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Regarder
                        </button>
                      )}

                      {m.status !== 'finished' && (
                        <button
                          type="button"
                          onClick={() => onToggleMatchAlert(m)}
                          aria-label={
                            hasAlert
                              ? `Désactiver l'alerte pour ${m.homeTeam} contre ${m.awayTeam}`
                              : `Activer l'alerte pour ${m.homeTeam} contre ${m.awayTeam}`
                          }
                          aria-pressed={hasAlert}
                          className={`px-3 py-2 min-h-[38px] border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                            hasAlert
                              ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-600'
                              : 'border-[#DDDCD5] dark:border-[#2C3038] text-[#121316] dark:text-[#E5E7EB] hover:bg-[#ECEAE3] dark:hover:bg-[#22262D]'
                          }`}
                        >
                          {hasAlert ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
                          {hasAlert ? 'Alerte active' : 'M’alerter'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Alerts Sidebar Panel */}
        <aside className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] overflow-hidden">
          <div className="p-4 border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0B0C0E]">
            <h2 className="font-display text-base font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
              Mes Alertes Direct ({alerts.length})
            </h2>
            <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] mt-0.5">
              Rappels actifs pour vos matchs et programmes favoris.
            </p>
          </div>

          {alerts.length === 0 ? (
            <div className="p-6 text-center space-y-2">
              <Bell className="w-5 h-5 text-[#7E828C] mx-auto" />
              <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">
                Aucune alerte programmée. Cliquez sur « M’alerter » sur un match ou dans le Guide TV.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEAE3] dark:divide-[#1D2026]">
              {alerts.map((al) => (
                <div key={al.id} className="p-3.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">{al.title}</p>
                    <p className="text-[11px] text-[#5C5F66] dark:text-[#8E929B] mt-0.5 truncate">{al.subtitle}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveAlert(al.id)}
                    aria-label={`Supprimer l'alerte ${al.title}`}
                    className="min-w-[34px] min-h-[34px] flex items-center justify-center text-[#7E828C] hover:text-[#D9381E] shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
