import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ListPlus, Pencil, Plus, Star, Trash2, X } from 'lucide-react';
import type { EpgProgram, FavoriteFolder, SportsChannel } from '../types/iptv';
import { getCurrentProgramForChannel } from '../utils/epgEngine';
import { useTvLocalDialog } from '../utils/tvLocalDialog';
import { ChannelLogo } from './ChannelLogo';
import { QuickChannelList } from './QuickChannelList';

interface FavoritesViewProps {
  channels: SportsChannel[];
  folders: FavoriteFolder[];
  epgPrograms: EpgProgram[];
  /** Favourites kept in another source (free channels or another subscription) */
  elsewhereCount: number;
  onNeedGuide: (channels: SportsChannel[]) => void;
  onCreateFolder: (name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onAddChannelToFolder: (folderId: string, channelId: string) => void;
  onRemoveChannelFromFolder: (folderId: string, channelId: string) => void;
  onMoveChannelInFolder: (folderId: string, channelId: string, beforeId: string) => void;
  onWatchChannel: (channel: SportsChannel) => void;
}

/** Where the viewer was, so Back from a channel returns to the same card. */
let last = { folderId: 'default', channelId: '' };
const action = 'h-11 px-4 text-sm font-semibold inline-flex items-center gap-2 bg-[#171B22] hover:bg-[#1E232C] text-[#F3F2EE]';

/** Favourites first: OK plays a channel. Sorting and extra lists stay behind "Modifier". */
export const FavoritesView: React.FC<FavoritesViewProps> = ({
  channels,
  folders,
  epgPrograms,
  elsewhereCount,
  onNeedGuide,
  onCreateFolder,
  onDeleteFolder,
  onAddChannelToFolder,
  onRemoveChannelFromFolder,
  onMoveChannelInFolder,
  onWatchChannel,
}) => {
  const [folderId, setFolderId] = useState(last.folderId);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);

  const byId = new Map(channels.map((c) => [c.id, c]));
  const available = (f: FavoriteFolder) => f.channelIds.map((id) => byId.get(id)).filter((c): c is SportsChannel => Boolean(c));
  // A list with nothing to watch in the current source only shows up while editing
  const tabs = folders.filter((f) => f.id === 'default' || f.id === folderId || editing || available(f).length > 0);
  const folder = folders.find((f) => f.id === folderId) || folders[0];
  const shown = folder ? available(folder) : [];
  const selected = shown.find((c) => c.id === selectedId) || null;
  const position = selected ? shown.indexOf(selected) : -1;
  const shownKey = shown.map((c) => c.id).join();

  useTvLocalDialog(adding, () => setAdding(false));
  useTvLocalDialog(selected !== null, () => setSelectedId(null));

  useEffect(() => {
    onNeedGuide(shown.slice(0, 48));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey, onNeedGuide]);

  // The remote needs a starting point on arrival and each time a dialog closes
  const dialogOpen = adding || selected !== null;
  useEffect(() => {
    if (dialogOpen) return;
    const id = window.setTimeout(() => {
      if (rootRef.current?.contains(document.activeElement)) return;
      const root = rootRef.current;
      (root?.querySelector<HTMLElement>('[data-fav-last="true"]') || root?.querySelector<HTMLElement>('[data-tv-card]') || root?.querySelector<HTMLElement>('[data-fav-add]'))?.focus();
    }, 60);
    return () => window.clearTimeout(id);
  }, [dialogOpen]);

  if (!folder) return null;

  return (
    <div ref={rootRef} className="space-y-4 text-[#F3F2EE]">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold mr-auto">Favoris</h1>
        <button type="button" data-fav-add onClick={() => setAdding(true)} className={action}>
          <Plus className="w-4 h-4 text-[#FF5A36]" /> Ajouter des chaînes
        </button>
        {(shown.length > 0 || folders.length > 1 || editing) && (
          <button type="button" aria-pressed={editing} onClick={() => setEditing((v) => !v)} className={`${action} ${editing ? '!bg-[#F3F2EE] !text-[#08090B]' : ''}`}>
            {editing ? <Check className="w-4 h-4" /> : <Pencil className="w-4 h-4" />} {editing ? 'Terminé' : 'Modifier'}
          </button>
        )}
      </div>

      {tabs.length > 1 && (
        <div role="tablist" aria-label="Listes" data-tv-row className="flex gap-2 overflow-x-auto thin-scrollbar p-1 -m-1">
          {tabs.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={f.id === folder.id}
              onClick={() => setFolderId(f.id)}
              className={`h-11 px-4 shrink-0 text-sm font-medium ${f.id === folder.id ? 'bg-[#D9381E] text-white' : 'bg-[#12151B] text-[#C8CBD2] hover:bg-[#1A1E26]'}`}
            >
              {f.name} <span className="ml-1 opacity-80">{available(f).length}</span>
            </button>
          ))}
        </div>
      )}

      {editing && <p className="text-sm text-[#C8CBD2]">Choisissez une chaîne pour la déplacer, la ranger dans une liste ou la retirer.</p>}

      {shown.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <Star aria-hidden="true" className="w-10 h-10 mx-auto text-[#FF5A36]" />
          <p className="text-lg font-semibold">{folder.id === 'default' ? 'Pas encore de favoris' : 'Cette liste est vide'}</p>
          <p className="text-sm text-[#C8CBD2] max-w-md mx-auto">
            Choisissez « Ajouter des chaînes ». Vous pouvez aussi appuyer sur OK pendant une chaîne, puis sur l’étoile.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(165px,1fr))] gap-3">
          {shown.map((ch) => {
            const prog = getCurrentProgramForChannel(epgPrograms, ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                data-tv-card="true"
                data-testid="favorite-card"
                data-fav-last={last.channelId === ch.id ? 'true' : undefined}
                onClick={() => {
                  if (editing) return setSelectedId(ch.id);
                  last = { folderId: folder.id, channelId: ch.id };
                  onWatchChannel(ch);
                }}
                className="h-[124px] text-left bg-[#12151B] hover:bg-[#1A1E26] flex flex-col overflow-hidden"
              >
                <span className="relative flex-1 min-h-0 w-full flex items-center justify-center p-3 bg-[#1A1E26]">
                  <ChannelLogo channel={ch} className="w-full h-full text-2xl" />
                  {editing && <Pencil aria-hidden="true" className="absolute top-2 right-2 w-4 h-4 text-[#C8CBD2]" />}
                </span>
                <span className="block w-full px-3 py-2">
                  <span className="block text-sm font-medium truncate">{ch.name}</span>
                  <span className="block text-xs text-[#9BA0AB] truncate">{prog ? prog.title : ch.category}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {folder.id === 'default' && elsewhereCount > 0 && (
        <p className="text-sm text-[#9BA0AB]">
          {elsewhereCount > 1 ? `${elsewhereCount} autres favoris sont` : '1 autre favori est'} dans une autre source. Changez de source depuis l’accueil pour {elsewhereCount > 1 ? 'les' : 'le'} voir.
        </p>
      )}

      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            onCreateFolder(newName.trim());
            setNewName('');
          }}
          className="flex flex-wrap gap-3 pt-2"
        >
          <input
            aria-label="Nom de la nouvelle liste"
            placeholder="Nouvelle liste, ex. Sport du samedi"
            maxLength={30}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="h-11 w-[280px] max-w-full px-3 text-sm border border-[#2A2D34] bg-[#0B0C0E] placeholder:text-[#7E828C] focus:outline-none"
          />
          <button type="submit" disabled={!newName.trim()} className={`${action} disabled:opacity-40`}>
            <ListPlus className="w-4 h-4" /> Créer la liste
          </button>
          {folder.id !== 'default' && (
            <button
              type="button"
              onClick={() => {
                onDeleteFolder(folder.id);
                setFolderId('default');
              }}
              className={`${action} !text-amber-400`}
            >
              <Trash2 className="w-4 h-4" /> Supprimer « {folder.name} »
            </button>
          )}
        </form>
      )}

      {adding && (
        <div className="fixed inset-0 z-50 bg-black/60" onClick={(e) => e.target === e.currentTarget && setAdding(false)}>
          <QuickChannelList
            title={folder.id === 'default' ? 'Ajouter aux favoris' : `Ajouter à « ${folder.name} »`}
            channels={channels}
            selectedIds={new Set(folder.channelIds)}
            epgPrograms={epgPrograms}
            onNeedGuide={onNeedGuide}
            onSelect={(ch) => (folder.channelIds.includes(ch.id) ? onRemoveChannelFromFolder : onAddChannelToFolder)(folder.id, ch.id)}
            onClose={() => setAdding(false)}
          />
        </div>
      )}

      {selected && (
        <div role="dialog" aria-label={selected.name} data-local-dialog="true" className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0F1217] p-5 space-y-4">
            <div className="flex items-center gap-3">
              <h2 className="flex-1 min-w-0 truncate text-lg font-semibold">{selected.name}</h2>
              <button type="button" aria-label="Fermer" onClick={() => setSelectedId(null)} className="w-11 h-11 inline-flex items-center justify-center bg-[#171B22]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" disabled={position <= 0} onClick={() => onMoveChannelInFolder(folder.id, selected.id, shown[position - 1].id)} className={`${action} justify-center disabled:opacity-40`}>
                <ArrowLeft className="w-4 h-4" /> Avancer
              </button>
              <button
                type="button"
                disabled={position >= shown.length - 1}
                onClick={() => onMoveChannelInFolder(folder.id, shown[position + 1].id, selected.id)}
                className={`${action} justify-center disabled:opacity-40`}
              >
                Reculer <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            {folders
              .filter((f) => f.id !== folder.id)
              .map((f) => {
                const inside = f.channelIds.includes(selected.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={inside}
                    onClick={() => (inside ? onRemoveChannelFromFolder : onAddChannelToFolder)(f.id, selected.id)}
                    className={`${action} w-full justify-between`}
                  >
                    <span className="truncate">Aussi dans « {f.name} »</span>
                    {inside ? <Check className="w-4 h-4 text-[#FF5A36]" /> : <Plus className="w-4 h-4" />}
                  </button>
                );
              })}
            <button
              type="button"
              onClick={() => {
                onRemoveChannelFromFolder(folder.id, selected.id);
                setSelectedId(null);
              }}
              className={`${action} w-full justify-center !text-amber-400`}
            >
              <Trash2 className="w-4 h-4" /> Retirer de « {folder.name} »
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
