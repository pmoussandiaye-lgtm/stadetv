import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { EpgProgram, SportsChannel } from '../types/iptv';
import { getCurrentProgramForChannel } from '../utils/epgEngine';
import { ChannelLogo } from './ChannelLogo';

interface QuickChannelListProps {
  channels: SportsChannel[];
  activeId?: string;
  epgPrograms: EpgProgram[];
  onNeedGuide: (channels: SportsChannel[]) => void;
  onSelect: (channel: SportsChannel) => void;
  onClose: () => void;
}

const ROW = 58;

/** Channel list over the picture. Only the visible rows are drawn, so thousands of channels stay fluid. */
export const QuickChannelList: React.FC<QuickChannelListProps> = ({ channels, activeId, epgPrograms, onNeedGuide, onSelect, onClose }) => {
  const [index, setIndex] = useState(() => Math.max(0, channels.findIndex((c) => c.id === activeId)));
  const [top, setTop] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = index * ROW - el.clientHeight / 2 + ROW / 2;
    setTop(el.scrollTop);
    rowRef.current?.focus({ preventScroll: true });
  }, [index]);

  const first = Math.max(0, Math.floor(top / ROW) - 3);
  const last = Math.min(channels.length - 1, first + Math.ceil(window.innerHeight / ROW) + 6);
  const rows: number[] = [];
  for (let i = first; i <= last; i++) rows.push(i);
  if (index < first || index > last) rows.push(index);

  useEffect(() => {
    const id = window.setTimeout(() => onNeedGuide(channels.slice(first, last + 1)), 350);
    return () => window.clearTimeout(id);
  }, [channels, first, last, onNeedGuide]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[e.key];
    if (step) setIndex((i) => Math.max(0, Math.min(channels.length - 1, i + step)));
    else if (e.key === 'ArrowRight') onClose();
    else if (e.key !== 'ArrowLeft') return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      role="dialog"
      aria-label="Liste des chaînes"
      data-local-dialog="true"
      data-testid="quick-channel-list"
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 left-0 z-40 w-[360px] max-w-[88vw] bg-[#0A0C0F]/95 text-[#F3F2EE] flex flex-col"
    >
      <h2 className="shrink-0 px-4 pt-4 pb-2 flex items-baseline justify-between text-base font-semibold">
        Chaînes <span className="text-xs font-normal text-[#9BA0AB]">{channels.length.toLocaleString('fr-CA')}</span>
      </h2>
      <div ref={listRef} onScroll={(e) => setTop(e.currentTarget.scrollTop)} className="flex-1 min-h-0 overflow-y-auto thin-scrollbar">
        <div className="relative" style={{ height: channels.length * ROW }}>
          {rows.map((i) => {
            const ch = channels[i];
            const active = ch.id === activeId;
            const prog = getCurrentProgramForChannel(epgPrograms, ch.id);
            return (
              <button
                key={ch.id}
                ref={i === index ? rowRef : undefined}
                type="button"
                tabIndex={i === index ? 0 : -1}
                aria-current={active ? 'true' : undefined}
                onClick={() => {
                  if (!active) onSelect(ch);
                  onClose();
                }}
                style={{ top: i * ROW, height: ROW - 4 }}
                className={`absolute left-2 w-[calc(100%-16px)] px-3 text-left flex items-center gap-3 ${active ? 'bg-[#D9381E]/25' : 'hover:bg-[#171B22]'}`}
              >
                <span className="w-8 shrink-0 text-xs font-mono-num text-[#9BA0AB]">{ch.number ?? i + 1}</span>
                <ChannelLogo channel={ch} className="w-11 h-8 text-xs" />
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] font-medium truncate">{ch.name}</span>
                  <span className="block text-xs text-[#9BA0AB] truncate">{prog ? prog.title : ch.category}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="shrink-0 px-4 py-2.5 text-xs text-[#9BA0AB]">OK : regarder · Droite : fermer</p>
    </div>
  );
};
