import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Cast,
  Check,
  FolderPlus,
  Info,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X
} from 'lucide-react';
import { MediaItem } from '../data/imdbCatalog';
import { CustomList, WatchProgressEntry } from '../../server';

interface MediaQuickActionsSheetProps {
  item: MediaItem;
  lists: CustomList[];
  watchProgress?: WatchProgressEntry;
  isTvMode?: boolean;
  onClose: () => void;
  onPlay: (item: MediaItem, season?: number, episode?: number) => void;
  onPlayFromStart?: (item: MediaItem, season?: number, episode?: number) => void;
  onOpenDetails: (item: MediaItem) => void;
  onToggleItemInList: (listId: string, imdbId: string) => void;
  onCreateListAndAdd: (name: string, imdbId: string) => void;
  onRemoveFromContinueWatching: (imdbId: string) => void;
  onSendToTv?: (item: MediaItem, season?: number, episode?: number) => void;
}

export const MediaQuickActionsSheet: React.FC<MediaQuickActionsSheetProps> = ({
  item,
  lists,
  watchProgress,
  isTvMode = false,
  onClose,
  onPlay,
  onPlayFromStart,
  onOpenDetails,
  onToggleItemInList,
  onCreateListAndAdd,
  onRemoveFromContinueWatching,
  onSendToTv
}) => {
  const [showNewListInput, setShowNewListInput] = useState<boolean>(false);
  const [newListName, setNewListName] = useState<string>('');

  useEffect(() => {
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // Ignore selection error
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newListName.trim();
    if (!cleaned) return;
    onCreateListAndAdd(cleaned, item.imdbId);
    setNewListName('');
    setShowNewListInput(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Opciones para ${item.title}`}
      onClick={onClose}
      onContextMenu={e => {
        const target = e.target as HTMLElement | null;
        if (target?.tagName !== 'INPUT' && target?.tagName !== 'TEXTAREA') {
          e.preventDefault();
        }
      }}
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 select-none no-touch-callout"
    >
      <div
        onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#11141E] border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-3">
          <span className="w-10 h-1.5 rounded-full bg-slate-700" />
        </div>

        {/* Media Summary Header */}
        <div className="p-5 border-b border-slate-800/90 flex items-center gap-3.5">
          {item.posterUrl ? (
            <img
              src={item.posterUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="w-12 aspect-[2/3] rounded-lg object-cover border border-white/10 shrink-0"
            />
          ) : null}
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-base font-bold text-white truncate">
              {item.title}
            </h3>
            <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums mt-0.5">
              <span>{item.year.slice(0, 4)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
              <span aria-hidden="true">·</span>
              <span>{item.type === 'series' ? 'Serie' : 'Película'}</span>
            </div>
            {watchProgress && (
              <p className="text-[11px] font-mono text-amber-300 mt-1 tabular-nums">
                En progreso ·{' '}
                {watchProgress.type === 'series' && watchProgress.season && watchProgress.episode
                  ? `T${watchProgress.season}:E${watchProgress.episode} · `
                  : ''}
                {watchProgress.progressPercent}%
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar menú"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Actions */}
        <div className="p-5 overflow-y-auto flex flex-col gap-5">
          {/* Quick Play & Details Row */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              autoFocus={isTvMode}
              data-tv-autofocus="true"
              onClick={() => {
                onClose();
                onPlay(item, watchProgress?.season, watchProgress?.episode);
              }}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{watchProgress ? 'Continuar' : 'Reproducir'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDetails(item);
              }}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
            >
              <Info className="w-4 h-4 text-amber-400" />
              <span>Ver Ficha</span>
            </button>
          </div>

          {watchProgress && onPlayFromStart && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onPlayFromStart(item, watchProgress.season, watchProgress.episode);
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
            >
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <span>Ver desde 0:00</span>
            </button>
          )}

          {onSendToTv && !isTvMode && (
            <button
              type="button"
              onClick={() => {
                onSendToTv(item, watchProgress?.season, watchProgress?.episode);
                onClose();
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-200 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
            >
              <Cast className="w-4 h-4 text-amber-400" />
              <span>Enviar a mi TV (Fire Stick)</span>
            </button>
          )}

          {/* Remove from Continue Watching (if present in progress) */}
          {watchProgress && (
            <button
              type="button"
              onClick={() => {
                onRemoveFromContinueWatching(item.imdbId);
                onClose();
              }}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-rose-950/60 hover:bg-rose-950/90 border border-rose-700/70 text-rose-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-400"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>Quitar de «Continuar Viendo»</span>
            </button>
          )}

          {/* Add / Remove across Custom Lists */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-amber-400" />
                <span>Guardar o quitar de tus Listas</span>
              </span>
              <button
                type="button"
                onClick={() => setShowNewListInput(prev => !prev)}
                className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Nueva lista</span>
              </button>
            </div>

            {showNewListInput && (
              <form onSubmit={handleCreateSubmit} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newListName}
                  onChange={e => setNewListName(e.target.value)}
                  placeholder="Nombre de la nueva lista..."
                  autoFocus
                  className="flex-1 min-h-[42px] px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap"
                >
                  Crear y añadir
                </button>
              </form>
            )}

            <div className="flex flex-col gap-2">
              {lists.map(list => {
                const isMember = list.itemIds.includes(item.imdbId);
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => onToggleItemInList(list.id, item.imdbId)}
                    className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                      isMember
                        ? 'bg-amber-500/15 border-amber-400/70 text-white'
                        : 'bg-slate-950/70 hover:bg-slate-900 border-slate-800 text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{list.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {list.itemIds.length} {list.itemIds.length === 1 ? 'título' : 'títulos'}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold flex items-center gap-1 shrink-0 ${
                        isMember ? 'text-amber-300' : 'text-slate-400'
                      }`}
                    >
                      {isMember ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Guardado</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          <span>Agregar</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
