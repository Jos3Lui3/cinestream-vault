import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Calendar,
  Clock,
  FolderPlus,
  MoreVertical,
  Play,
  Plus,
  Search,
  Trash2
} from 'lucide-react';
import { ALL_GENRES, MediaItem } from '../data/imdbCatalog';
import { CustomList, WatchProgressEntry } from '../../server';
import { MediaPoster } from './MediaPoster';
import { LongPressCard } from './LongPressCard';
import { UpcomingCalendarPanel } from './UpcomingCalendarPanel';

const CONTINUE_WATCHING_TAB_ID = '__continue_watching__';
const CALENDAR_TAB_ID = '__calendar__';

interface CustomListsViewProps {
  initialSection?: 'continue' | 'calendar';
  lists: CustomList[];
  catalog: MediaItem[];
  watchProgress: Record<string, WatchProgressEntry>;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number) => void;
  onSelectMediaDetail?: (item: MediaItem) => void;
  onAddMediaToCatalog: (item: MediaItem) => void;
  onCreateList: (name: string, description: string) => void;
  onDeleteList: (listId: string) => void;
  onClearList: (listId: string) => void;
  onToggleItemInList: (listId: string, imdbId: string) => void;
  onRemoveFromContinueWatching: (imdbId: string) => void;
  onOpenQuickActions: (item: MediaItem) => void;
  onOpenImdbModal: () => void;
}

export const CustomListsView: React.FC<CustomListsViewProps> = ({
  initialSection = 'continue',
  lists,
  catalog,
  watchProgress,
  onPlayMedia,
  onSelectMediaDetail,
  onAddMediaToCatalog,
  onCreateList,
  onDeleteList,
  onClearList,
  onToggleItemInList,
  onRemoveFromContinueWatching,
  onOpenQuickActions,
  onOpenImdbModal
}) => {
  const [selectedListId, setSelectedListId] = useState<string>(
    initialSection === 'calendar' ? CALENDAR_TAB_ID : CONTINUE_WATCHING_TAB_ID
  );
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [genreFilter, setGenreFilter] = useState<string>('Todos');
  const [minRatingFilter, setMinRatingFilter] = useState<number>(0);
  const [progressFilter, setProgressFilter] = useState<'all' | 'in-progress' | 'unwatched'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isCreatingList, setIsCreatingList] = useState<boolean>(false);
  const [newListName, setNewListName] = useState<string>('');
  const [newListDesc, setNewListDesc] = useState<string>('');

  useEffect(() => {
    if (initialSection === 'calendar') {
      setSelectedListId(CALENDAR_TAB_ID);
    }
  }, [initialSection]);

  const isContinueWatchingActive = selectedListId === CONTINUE_WATCHING_TAB_ID;
  const isCalendarActive = selectedListId === CALENDAR_TAB_ID;
  const activeList =
    !isContinueWatchingActive && !isCalendarActive
      ? lists.find(l => l.id === selectedListId) || lists[0]
      : undefined;

  const catalogById = useMemo(() => {
    const map = new Map<string, MediaItem>();
    for (const item of catalog) {
      map.set(item.imdbId, item);
    }
    return map;
  }, [catalog]);

  const getVisibleItemsForList = (list: CustomList): MediaItem[] => {
    const seen = new Set<string>();
    const items: MediaItem[] = [];
    for (const id of list.itemIds) {
      if (seen.has(id)) continue;
      const found = catalogById.get(id);
      if (found) {
        seen.add(id);
        items.push(found);
      }
    }
    return items;
  };

  const continueWatchingItems: MediaItem[] = useMemo(() => {
    const entries = Object.values(watchProgress || {}).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    return entries.map(entry => {
      const existing = catalogById.get(entry.imdbId);
      if (existing) return existing;
      return {
        imdbId: entry.imdbId,
        title: entry.title,
        type: entry.type,
        year: entry.year || '2024',
        imdbRating: entry.imdbRating || '8.0',
        genres: [entry.type === 'series' ? 'Serie TV' : 'Película'],
        runtime: entry.type === 'series' ? '50m / ep' : '2h 10m',
        synopsis: `Progreso guardado en ${entry.deviceLabel}.`,
        cast: 'Catálogo IMDb',
        posterUrl: entry.posterUrl || `https://images.metahub.space/poster/medium/${entry.imdbId}/img`,
        backdropUrl: `https://images.metahub.space/background/medium/${entry.imdbId}/img`,
        accentTone: 'amber'
      };
    });
  }, [watchProgress, catalogById]);

  const listItems: MediaItem[] = isContinueWatchingActive
    ? continueWatchingItems
    : activeList
    ? getVisibleItemsForList(activeList)
    : [];

  const filteredItems = listItems.filter(item => {
    if (typeFilter !== 'all' && item.type !== typeFilter) return false;
    if (genreFilter !== 'Todos' && !item.genres.includes(genreFilter)) return false;
    if (minRatingFilter > 0 && parseFloat(item.imdbRating || '0') < minRatingFilter) return false;

    if (!isContinueWatchingActive) {
      const prog = watchProgress[item.imdbId];
      if (progressFilter === 'in-progress' && (!prog || prog.progressPercent === 0)) return false;
      if (progressFilter === 'unwatched' && prog && prog.progressPercent > 0) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchImdb = item.imdbId.toLowerCase().includes(q);
      const matchCast = item.cast.toLowerCase().includes(q);
      if (!matchTitle && !matchImdb && !matchCast) return false;
    }

    return true;
  });

  // Items not yet in activeList so user can quickly add from catalog
  const availableToAdd =
    !isContinueWatchingActive && activeList
      ? catalog.filter(c => !activeList.itemIds.includes(c.imdbId))
      : [];

  const handleCreateListSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    onCreateList(
      newListName.trim(),
      newListDesc.trim() || 'Colección personalizada sincronizada con IMDb'
    );
    setNewListName('');
    setNewListDesc('');
    setIsCreatingList(false);
  };

  return (
    <div className="flex flex-col gap-8">
      {/* Header & Create List Trigger */}
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-mono tabular-nums mb-2">
            <Bookmark className="w-4 h-4" />
            <span>COLECCIONES Y CONTINUAR VIENDO · SINCRONIZACIÓN MULTI-DISPOSITIVO</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-slate-100">
            Mis Listas y Continuar Viendo
          </h2>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            Retoma tus videos en progreso, organiza tus colecciones o mantén presionado cualquier video en toda La App para agregarlo o quitarlo de tus listas al instante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenImdbModal}
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 text-amber-400" />
            <span>Importar por Enlace IMDb</span>
          </button>
          <button
            type="button"
            onClick={() => setIsCreatingList(prev => !prev)}
            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Nueva Lista Personalizada</span>
          </button>
        </div>
      </div>

      {/* Create List Inline Drawer */}
      {isCreatingList && (
        <form
          onSubmit={handleCreateListSubmit}
          className="bg-[#11141E] border border-amber-500/40 rounded-2xl p-6 flex flex-col gap-4"
        >
          <h3 className="font-display text-base font-semibold text-slate-100">
            Crear Nueva Lista Personalizada
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="custom-list-name" className="text-xs font-medium text-slate-300">
                Nombre de la Lista
              </label>
              <input
                id="custom-list-name"
                type="text"
                value={newListName}
                onChange={e => setNewListName(e.target.value)}
                placeholder="Ej. Maratón Sci-Fi 4K o Documentales Fin de Semana"
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-100"
                autoFocus
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="custom-list-desc" className="text-xs font-medium text-slate-300">
                Descripción
              </label>
              <input
                id="custom-list-desc"
                type="text"
                value={newListDesc}
                onChange={e => setNewListDesc(e.target.value)}
                placeholder="Ej. Películas con nota mayor a 8.0 para ver en el proyector"
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-100"
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setIsCreatingList(false)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-300"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
            >
              Crear Lista
            </button>
          </div>
        </form>
      )}

      {/* List Selector Tabs (Including dedicated "Continuar Viendo" category) */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setSelectedListId(CONTINUE_WATCHING_TAB_ID)}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
            isContinueWatchingActive
              ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
              : 'bg-[#11141E] hover:bg-slate-900 text-slate-200 border-slate-800'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span>Continuar Viendo</span>
          <span
            className={`font-mono tabular-nums text-xs ${
              isContinueWatchingActive ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            ({continueWatchingItems.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedListId(CALENDAR_TAB_ID)}
          className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
            isCalendarActive
              ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
              : 'bg-[#11141E] hover:bg-slate-900 text-slate-200 border-slate-800'
          }`}
        >
          <Calendar className="w-4 h-4 shrink-0" />
          <span>Calendario</span>
        </button>

        {lists.map(list => {
          const isSelected = !isContinueWatchingActive && !isCalendarActive && activeList?.id === list.id;
          const visibleCount = getVisibleItemsForList(list).length;
          return (
            <button
              key={list.id}
              type="button"
              onClick={() => setSelectedListId(list.id)}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-left transition-colors flex items-center gap-3 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                isSelected
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                  : 'bg-[#11141E] hover:bg-slate-900 text-slate-200 border-slate-800'
              }`}
            >
              <span>{list.name}</span>
              <span
                className={`font-mono tabular-nums text-xs ${
                  isSelected ? 'text-slate-900' : 'text-slate-400'
                }`}
              >
                ({visibleCount})
              </span>
            </button>
          );
        })}
      </div>

      {isCalendarActive ? (
        <UpcomingCalendarPanel
          catalog={catalog}
          lists={lists}
          watchProgress={watchProgress}
          onSelectMedia={item =>
            onSelectMediaDetail ? onSelectMediaDetail(item) : onPlayMedia(item)
          }
          onPlayMedia={onPlayMedia}
          onAddMediaToCatalog={onAddMediaToCatalog}
        />
      ) : (
        <>

      {/* Intuitive Filter Toolbar */}
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-100">
              {isContinueWatchingActive ? 'Continuar Viendo' : activeList?.name}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isContinueWatchingActive
                ? 'Todos los videos con progreso guardado en tus dispositivos. Mantén presionado cualquiera para moverlo a tus listas o quitarlo.'
                : activeList?.description}
            </p>
          </div>

          {!isContinueWatchingActive && activeList && (
            <div className="flex items-center gap-2 shrink-0">
              {listItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => onClearList(activeList.id)}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Vaciar Lista</span>
                </button>
              )}
              {lists.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteList(activeList.id);
                    setSelectedListId(CONTINUE_WATCHING_TAB_ID);
                  }}
                  className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-800/60 text-xs text-slate-400 hover:text-rose-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar Lista</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Interactive Filters Row */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Search within list */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filtrar por título, actor o código IMDb..."
              className="w-full min-h-[42px] pl-9 pr-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>

          {/* Format Segmented Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
            {(
              [
                { id: 'all', label: 'Todo' },
                { id: 'movie', label: 'Películas' },
                { id: 'series', label: 'Series TV' }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  typeFilter === tab.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Watch Progress Filter (for custom lists) */}
          {!isContinueWatchingActive && (
            <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
              {(
                [
                  { id: 'all', label: 'Cualquier Estado' },
                  { id: 'in-progress', label: 'En Progreso' },
                  { id: 'unwatched', label: 'Sin Empezar' }
                ] as const
              ).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProgressFilter(tab.id)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    progressFilter === tab.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Minimum IMDb Rating Filter */}
          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl font-mono tabular-nums">
            {(
              [
                { val: 0, label: 'IMDb Todas' },
                { val: 8.0, label: '8.0+' },
                { val: 8.5, label: '8.5+' }
              ] as const
            ).map(r => (
              <button
                key={r.val}
                type="button"
                onClick={() => setMinRatingFilter(r.val)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  minRatingFilter === r.val
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {/* Genre Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {ALL_GENRES.map(genre => (
            <button
              key={genre}
              type="button"
              onClick={() => setGenreFilter(genre)}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                genreFilter === genre
                  ? 'bg-slate-100 text-slate-950 font-semibold'
                  : 'bg-slate-950 hover:bg-slate-900 text-slate-400 border border-slate-800/80'
              }`}
            >
              {genre}
            </button>
          ))}
        </div>
      </div>

      {/* Filtered Cards Grid */}
      {filteredItems.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredItems.map(item => {
            const prog = watchProgress[item.imdbId];
            return (
              <LongPressCard
                key={item.imdbId}
                ariaLabel={`${item.title} — mantén presionado para opciones de lista`}
                onClick={() =>
                  onSelectMediaDetail
                    ? onSelectMediaDetail(item)
                    : onPlayMedia(item, prog?.season, prog?.episode)
                }
                onLongPress={() => onOpenQuickActions(item)}
                className="group bg-[#11141E] border border-slate-800/90 hover:border-amber-400/60 rounded-2xl overflow-hidden flex flex-col justify-between transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
              >
                <div className="relative">
                  <MediaPoster item={item} aspectClass="aspect-[3/4]" />
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      onOpenQuickActions(item);
                    }}
                    title="Agregar o quitar de listas"
                    aria-label={`Opciones de lista para ${item.title}`}
                    className="absolute top-2.5 right-2.5 z-10 w-9 h-9 rounded-full bg-black/75 hover:bg-black text-slate-100 border border-white/15 flex items-center justify-center backdrop-blur-xs"
                  >
                    <MoreVertical className="w-4 h-4 text-amber-400" />
                  </button>
                  {prog && prog.progressPercent > 0 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-slate-900">
                      <div
                        className="h-full bg-amber-500"
                        style={{ width: `${prog.progressPercent}%` }}
                      />
                    </div>
                  )}
                </div>

                <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
                  <div>
                    {/* Zero-Pill Unboxed Metadata Line */}
                    <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums">
                      <span className="text-amber-400 font-semibold">{item.imdbRating} IMDb</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.year}</span>
                      {prog?.type === 'series' && prog.season && prog.episode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-200">
                            T{prog.season}:E{prog.episode}
                          </span>
                        </>
                      )}
                    </div>
                    <h4 className="font-display text-base font-bold text-slate-100 mt-1 line-clamp-1">
                      {item.title}
                    </h4>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                      {isContinueWatchingActive && prog?.deviceLabel
                        ? `${prog.deviceLabel} · ${prog.progressPercent}% completado`
                        : item.synopsis}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onPlayMedia(item, prog?.season, prog?.episode);
                      }}
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>
                        {prog ? `Continuar (${prog.progressPercent}%)` : 'Reproducir'}
                      </span>
                    </button>

                    {isContinueWatchingActive ? (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onRemoveFromContinueWatching(item.imdbId);
                        }}
                        title="Quitar de Continuar Viendo"
                        aria-label={`Quitar ${item.title} de Continuar Viendo`}
                        className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-800 text-slate-400 hover:text-rose-200 flex items-center justify-center transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      activeList && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onToggleItemInList(activeList.id, item.imdbId);
                          }}
                          title="Quitar de esta lista"
                          aria-label={`Quitar ${item.title} de ${activeList.name}`}
                          className="min-h-[42px] min-w-[42px] rounded-xl bg-slate-900 hover:bg-rose-950/70 border border-slate-800 text-slate-400 hover:text-rose-200 flex items-center justify-center transition-colors shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              </LongPressCard>
            );
          })}
        </div>
      ) : (
        <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-10 text-center flex flex-col items-center gap-3">
          <p className="font-display text-lg font-semibold text-slate-200">
            {listItems.length === 0
              ? isContinueWatchingActive
                ? 'No tienes videos en «Continuar Viendo»'
                : 'Esta lista está vacía'
              : isContinueWatchingActive
              ? 'No tienes videos en «Continuar Viendo» con estos filtros'
              : 'No hay títulos que coincidan con los filtros seleccionados'}
          </p>
          <p className="text-xs text-slate-400 max-w-md">
            {listItems.length === 0
              ? isContinueWatchingActive
                ? 'Cuando reproduzcas una película, serie o anime aparecerá aquí automáticamente para retomarla en cualquier dispositivo.'
                : 'Mantén presionado cualquier título en Inicio, IMDb o Anime para agregarlo aquí, o usa los accesos rápidos de abajo.'
              : 'Restablece los filtros activos para volver a ver todos los títulos guardados.'}
          </p>
          {listItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTypeFilter('all');
                setGenreFilter('Todos');
                setMinRatingFilter(0);
                setProgressFilter('all');
                setSearchQuery('');
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold mt-1"
            >
              Restablecer Filtros
            </button>
          )}
        </div>
      )}

      {/* Quick Add from Trending Catalog to Current List */}
      {!isContinueWatchingActive && activeList && availableToAdd.length > 0 && (
        <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-100">
              Añadir Títulos Rápidamente a «{activeList.name}»
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Pulsa sobre cualquier título del catálogo IMDb para incluirlo inmediatamente en esta lista.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {availableToAdd.slice(0, 6).map(item => (
              <div
                key={item.imdbId}
                className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800/80 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-display text-sm font-semibold text-slate-100 truncate">
                    {item.title}
                  </p>
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    <span className="text-amber-400">{item.imdbRating} IMDb</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.year}</span>
                    <span aria-hidden="true">·</span>
                    <span>{item.imdbId}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleItemInList(activeList.id, item.imdbId)}
                  className="min-h-[42px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-amber-500 hover:text-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Incluir</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
