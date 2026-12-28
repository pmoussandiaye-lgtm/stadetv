import React, { useState } from 'react';
import { ArrowDown, ArrowUp, FolderPlus, Play, Star, Trash2 } from 'lucide-react';
import type { FavoriteFolder, SportsChannel } from '../types/iptv';

interface FavoritesViewProps {
  channels: SportsChannel[];
  folders: FavoriteFolder[];
  onCreateFolder: (name: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onAddChannelToFolder: (folderId: string, channelId: string) => void;
  onRemoveChannelFromFolder: (folderId: string, channelId: string) => void;
  onMoveChannelInFolder: (folderId: string, channelId: string, direction: 'up' | 'down') => void;
  onWatchChannel: (channel: SportsChannel) => void;
}

export const FavoritesView: React.FC<FavoritesViewProps> = ({
  channels,
  folders,
  onCreateFolder,
  onDeleteFolder,
  onAddChannelToFolder,
  onRemoveChannelFromFolder,
  onMoveChannelInFolder,
  onWatchChannel,
}) => {
  const [activeFolderId, setActiveFolderId] = useState<string>(folders[0]?.id || 'default');
  const [newFolderName, setNewFolderName] = useState('');
  const [folderError, setFolderError] = useState('');
  const [channelToAdd, setChannelToAdd] = useState('');

  const activeFolder = folders.find((f) => f.id === activeFolderId) || folders[0];
  const channelMap = new Map(channels.map((c) => [c.id, c]));
  const folderChannels = (activeFolder?.channelIds || [])
    .map((id) => channelMap.get(id))
    .filter((c): c is SportsChannel => Boolean(c));

  const availableToAdd = channels.filter((c) => !activeFolder?.channelIds.includes(c.id));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setFolderError('Veuillez saisir un nom pour la liste de favoris.');
      return;
    }
    setFolderError('');
    onCreateFolder(trimmed);
    setNewFolderName('');
  };

  const handleAddSelected = () => {
    if (!activeFolder || !channelToAdd) return;
    onAddChannelToFolder(activeFolder.id, channelToAdd);
    setChannelToAdd('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold uppercase tracking-wide text-[#121316] dark:text-[#F3F2EE]">
          Listes &amp; Favoris Personnalisables
        </h1>
        <p className="text-xs sm:text-sm text-[#5C5F66] dark:text-[#8E929B] mt-1">
          Classez vos chaînes Sport, Actualités, Cinéma ou Documentaires dans vos propres bouquets et personnalisez leur ordre.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5 items-start">
        {/* Custom Lists Sidebar */}
        <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316]">
          <div className="px-4 py-3 border-b border-[#DDDCD5] dark:border-[#22252A] bg-[#F8F7F4] dark:bg-[#0B0C0E]">
            <h2 className="font-display text-sm font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
              Mes Bouquets ({folders.length})
            </h2>
          </div>

          <div className="divide-y divide-[#ECEAE3] dark:divide-[#1D2026]">
            {folders.map((folder) => {
              const selected = activeFolder?.id === folder.id;
              return (
                <div key={folder.id} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => setActiveFolderId(folder.id)}
                    className={`flex-1 flex items-center justify-between px-4 py-3 min-h-[44px] text-xs font-semibold transition-colors text-left ${
                      selected
                        ? 'bg-[#121316] dark:bg-[#F3F2EE] text-white dark:text-[#08090B]'
                        : 'text-[#121316] dark:text-[#E5E7EB] hover:bg-[#F8F7F4] dark:hover:bg-[#181B20]'
                    }`}
                  >
                    <span className="truncate">{folder.name}</span>
                    <span className="font-mono-num text-[11px] opacity-75">{folder.channelIds.length}</span>
                  </button>
                  {folder.id !== 'default' && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteFolder(folder.id);
                        if (activeFolderId === folder.id) {
                          setActiveFolderId('default');
                        }
                      }}
                      aria-label={`Supprimer la liste ${folder.name}`}
                      className="min-w-[40px] min-h-[44px] flex items-center justify-center border-l border-[#ECEAE3] dark:border-[#1D2026] text-[#7E828C] hover:text-[#D9381E]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleCreate} className="p-4 border-t border-[#DDDCD5] dark:border-[#22252A] space-y-2 bg-[#F8F7F4] dark:bg-[#0B0C0E]">
            <label htmlFor="new-fav-folder" className="block text-[11px] font-semibold uppercase tracking-wider text-[#5C5F66] dark:text-[#8E929B]">
              Nouveau bouquet favori
            </label>
            <div className="flex gap-2">
              <input
                id="new-fav-folder"
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Ex. Soirée Cinéma"
                className="flex-1 min-w-0 h-9 px-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E]"
              />
              <button
                type="submit"
                aria-label="Créer la liste de favoris"
                className="px-3 h-9 bg-[#121316] dark:bg-[#F3F2EE] hover:bg-[#2A2D34] dark:hover:bg-[#E2E0D8] text-white dark:text-[#08090B] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Créer
              </button>
            </div>
            {folderError && <p className="text-xs text-[#D9381E]">{folderError}</p>}
          </form>
        </div>

        {/* Active Folder Channels */}
        <div className="border border-[#DDDCD5] dark:border-[#22252A] bg-white dark:bg-[#111316] overflow-hidden">
          <div className="p-4 border-b border-[#DDDCD5] dark:border-[#22252A] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8F7F4] dark:bg-[#0B0C0E]">
            <div>
              <h2 className="font-display text-lg font-semibold uppercase tracking-wider text-[#121316] dark:text-[#F3F2EE]">
                {activeFolder?.name || 'Mes Favoris'}
              </h2>
              <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] font-mono-num">
                {folderChannels.length} chaîne{folderChannels.length > 1 ? 's' : ''}
              </p>
            </div>

            {activeFolder && availableToAdd.length > 0 && (
              <div className="flex items-center gap-2">
                <label htmlFor="add-channel-select" className="sr-only">
                  Ajouter une chaîne à cette liste
                </label>
                <select
                  id="add-channel-select"
                  value={channelToAdd}
                  onChange={(e) => setChannelToAdd(e.target.value)}
                  className="h-9 px-3 text-xs border border-[#DDDCD5] dark:border-[#2A2D34] bg-white dark:bg-[#111316] text-[#121316] dark:text-[#F3F2EE] focus:outline-none focus:border-[#D9381E] max-w-[240px]"
                >
                  <option value="">Ajouter une chaîne...</option>
                  {availableToAdd.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} ({ch.category} · {ch.country})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleAddSelected}
                  disabled={!channelToAdd}
                  className="px-3.5 h-9 bg-[#121316] dark:bg-[#F3F2EE] hover:bg-[#2A2D34] dark:hover:bg-[#E2E0D8] text-white dark:text-[#08090B] text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
                >
                  Ajouter
                </button>
              </div>
            )}
          </div>

          {folderChannels.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Star className="w-6 h-6 text-[#7E828C] mx-auto" />
              <p className="text-sm font-medium text-[#121316] dark:text-[#F3F2EE]">
                Ce bouquet ne contient encore aucune chaîne.
              </p>
              <p className="text-xs text-[#5C5F66] dark:text-[#8E929B]">
                Sélectionnez une chaîne ci-dessus ou cliquez sur l’étoile dans le répertoire Direct.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#ECEAE3] dark:divide-[#1D2026]">
              {folderChannels.map((ch, idx) => (
                <div
                  key={ch.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F8F7F4] dark:hover:bg-[#16191E]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-mono-num text-[#7E828C] w-6">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="w-9 h-9 bg-[#F3F2EE] dark:bg-[#1C1F26] border border-[#DDDCD5] dark:border-[#2C3038] flex items-center justify-center font-display text-xs font-bold text-[#121316] dark:text-[#F3F2EE] shrink-0">
                      {ch.shortCode}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#121316] dark:text-[#F3F2EE] truncate">{ch.name}</p>
                      <p className="text-xs text-[#5C5F66] dark:text-[#8E929B] truncate">
                        {ch.country} · {ch.category}
                        {ch.sport ? ` · ${ch.sport}` : ''} · {ch.quality}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onMoveChannelInFolder(activeFolder.id, ch.id, 'up')}
                      disabled={idx === 0}
                      aria-label={`Monter ${ch.name}`}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center text-[#5C5F66] dark:text-[#8E929B] hover:bg-[#ECEAE3] dark:hover:bg-[#22262D] disabled:opacity-30"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveChannelInFolder(activeFolder.id, ch.id, 'down')}
                      disabled={idx === folderChannels.length - 1}
                      aria-label={`Descendre ${ch.name}`}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center text-[#5C5F66] dark:text-[#8E929B] hover:bg-[#ECEAE3] dark:hover:bg-[#22262D] disabled:opacity-30"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onWatchChannel(ch)}
                      className="px-3 h-9 bg-[#121316] dark:bg-[#F3F2EE] hover:bg-[#D9381E] dark:hover:bg-[#D9381E] text-white dark:text-[#08090B] dark:hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 ml-1 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Lire
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveChannelFromFolder(activeFolder.id, ch.id)}
                      aria-label={`Retirer ${ch.name} de ${activeFolder.name}`}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center text-[#7E828C] hover:text-[#D9381E]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
