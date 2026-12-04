import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Film,
  Layers,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { MediaItem } from '../data/imdbCatalog';
import {
  countSagaEntries,
  getSagaAverageRating,
  MOVIE_SAGAS,
  MovieSaga,
  SAGA_CATEGORIES,
  SagaCategory,
  sagaEntryToMediaItem,
  SagaSortMode,
  sortSagas
} from '../data/movieSagas';
import { WatchProgressEntry } from '../../server';
import { isItemAllowedInKidsMode } from '../utils/profiles';
import { LongPressCard } from './LongPressCard';
import { MediaPoster } from './MediaPoster';

interface SagasHubViewProps {
  sagas?: MovieSaga[];
  initialSagaId?: string | null;
  watchProgress: Record<string, WatchProgressEntry>;
  isKidsMode?: boolean;
  onBack: () => void;
  onSelectMedia: (item: MediaItem) => void;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number) => void;
  onOpenQuickActions: (item: MediaItem) => void;
  onAddCustomSaga?: (saga: MovieSaga) => void;
  onRemoveCustomSaga?: (sagaId: string) => void;
}

const SAGA_QUICK_IDEAS = [
  'Destino Final',
  'El Transportador',
  'La Momia',
  'Madagascar',
  'Jumanji',
  'Chucky',
  'Blade',
  'Cars'
];

export const SagasHubView: React.FC<SagasHubViewProps> = ({
  sagas = MOVIE_SAGAS,
  initialSagaId = null,
  watchProgress,
  isKidsMode = false,
  onBack,
  onSelectMedia,
  onPlayMedia,
  onOpenQuickActions,
  onAddCustomSaga,
  onRemoveCustomSaga
}) => {
  const [selectedCategory, setSelectedCategory] = useState<'Todas' | SagaCategory>('Todas');
  const [sortMode, setSortMode] = useState<SagaSortMode>('imdb');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Auto-discover & add custom saga modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [discoverQuery, setDiscoverQuery] = useState<string>('');
  const [isDiscovering, setIsDiscovering] = useState<boolean>(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discoveredSaga, setDiscoveredSaga] = useState<MovieSaga | null>(null);

  // Tree expansion state: all sagas start collapsed by default (unless a specific saga was opened directly)
  const [expandedSagas, setExpandedSagas] = useState<Record<string, boolean>>(() => {
    if (initialSagaId) {
      return { [initialSagaId]: true };
    }
    return {};
  });

  const [collapsedSubLevels, setCollapsedSubLevels] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialSagaId) {
      setExpandedSagas(prev => ({ ...prev, [initialSagaId]: true }));
      const el = document.getElementById(`saga-section-${initialSagaId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [initialSagaId]);

  const filteredSagas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = sagas.filter(saga => {
      if (isKidsMode && !isItemAllowedInKidsMode(saga.genres)) {
        return false;
      }
      if (selectedCategory !== 'Todas' && saga.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      if (
        saga.title.toLowerCase().includes(q) ||
        saga.description.toLowerCase().includes(q) ||
        saga.category.toLowerCase().includes(q)
      ) {
        return true;
      }
      return saga.subLevels.some(
        lvl =>
          lvl.title.toLowerCase().includes(q) ||
          lvl.entries.some(e => e.title.toLowerCase().includes(q) || e.year.includes(q))
      );
    });
    return sortSagas(matched, sortMode);
  }, [sagas, isKidsMode, searchQuery, selectedCategory, sortMode]);

  const handleOpenAddModal = (prefill = '') => {
    setDiscoverQuery(prefill);
    setDiscoverError(null);
    setDiscoveredSaga(null);
    setIsAddModalOpen(true);
  };

  const handleDiscoverSaga = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? discoverQuery).trim();
    if (q.length < 2) {
      setDiscoverError('Escribe al menos 2 letras con el nombre de la saga.');
      return;
    }
    if (overrideQuery !== undefined) {
      setDiscoverQuery(q);
    }
    setIsDiscovering(true);
    setDiscoverError(null);
    setDiscoveredSaga(null);

    try {
      const res = await fetch('/api/sagas/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q })
      });
      const data = (await res.json()) as { saga?: MovieSaga; error?: string };
      if (!res.ok || !data.saga) {
        setDiscoverError(
          data.error || 'No pudimos encontrar entregas verificadas para esa saga.'
        );
        return;
      }
      setDiscoveredSaga(data.saga);
    } catch {
      setDiscoverError('Error de conexión al consultar IMDb. Intenta nuevamente.');
    } finally {
      setIsDiscovering(false);
    }
  };

  const handleRemovePreviewEntry = (subLevelId: string, imdbId: string) => {
    setDiscoveredSaga(prev => {
      if (!prev) return null;
      let nextOrder = 1;
      const updatedSubLevels = prev.subLevels
        .map(lvl => ({
          ...lvl,
          entries: (lvl.id === subLevelId
            ? lvl.entries.filter(e => e.imdbId !== imdbId)
            : lvl.entries
          ).map(e => ({ ...e, order: nextOrder++ }))
        }))
        .filter(lvl => lvl.entries.length > 0);
      if (updatedSubLevels.length === 0) return null;
      return {
        ...prev,
        coverImdbId: updatedSubLevels[0].entries[0].imdbId,
        subLevels: updatedSubLevels
      };
    });
  };

  const handleConfirmAddSaga = () => {
    if (!discoveredSaga || !onAddCustomSaga) return;
    // Ensure unique id against existing sagas
    const existingIds = new Set(sagas.map(s => s.id));
    let finalId = discoveredSaga.id;
    if (existingIds.has(finalId)) {
      finalId = `${discoveredSaga.id}-${Date.now().toString().slice(-4)}`;
    }
    const finalSaga: MovieSaga = {
      ...discoveredSaga,
      id: finalId,
      isCustom: true
    };
    onAddCustomSaga(finalSaga);
    setSelectedCategory('Todas');
    setSearchQuery('');
    setExpandedSagas(prev => ({ ...prev, [finalSaga.id]: true }));
    setIsAddModalOpen(false);
    setDiscoveredSaga(null);
    setDiscoverQuery('');
    setTimeout(() => {
      const el = document.getElementById(`saga-section-${finalSaga.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 120);
  };

  const totalMoviesCount = useMemo(
    () => filteredSagas.reduce((sum, s) => sum + countSagaEntries(s), 0),
    [filteredSagas]
  );

  const toggleSaga = (sagaId: string) => {
    setExpandedSagas(prev => ({ ...prev, [sagaId]: !prev[sagaId] }));
  };

  const toggleSubLevel = (subId: string) => {
    setCollapsedSubLevels(prev => ({ ...prev, [subId]: !prev[subId] }));
  };

  const allVisibleExpanded =
    filteredSagas.length > 0 && filteredSagas.every(s => Boolean(expandedSagas[s.id]));

  const handleToggleAllSagas = () => {
    if (allVisibleExpanded) {
      setExpandedSagas({});
    } else {
      const next: Record<string, boolean> = {};
      for (const s of filteredSagas) {
        next[s.id] = true;
      }
      setExpandedSagas(next);
    }
  };

  const getSagaProgressCount = (saga: MovieSaga) => {
    let started = 0;
    for (const lvl of saga.subLevels) {
      for (const entry of lvl.entries) {
        if (watchProgress[entry.imdbId]) started += 1;
      }
    }
    return started;
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Back Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div className="flex flex-col gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="self-start min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs sm:text-sm font-semibold text-amber-300 flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver a Inicio</span>
          </button>

          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Sagas y Franquicias de Cine
              </h1>
              <span className="text-xs font-mono tabular-nums text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-full">
                {filteredSagas.length} sagas · {totalMoviesCount} entregas
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Ordenadas por Ranking IMDb con subniveles desplegables por trilogía, fase o era · toca cualquier entrega para abrir su ficha IMDb o déjala presionada para guardarla en tus listas.
            </p>
          </div>
        </div>

        {/* Two crisp horizontal control rows so Fire TV D-pad moves cleanly from Ranking IMDb -> Desplegar todas -> Categorías */}
        <div className="flex flex-col gap-2.5 shrink-0">
          {/* Row 1: Sort tabs + Search input */}
          <div
            data-tv-row-group="true"
            className="flex flex-wrap sm:flex-nowrap items-center gap-2.5"
          >
            <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
              {(
                [
                  { id: 'imdb', label: '★ Ranking IMDb' },
                  { id: 'popular', label: 'Más Populares' },
                  { id: 'count', label: 'Más Entregas' }
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSortMode(opt.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    sortMode === opt.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px] flex-1 sm:w-[240px] sm:flex-none">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Buscar saga o película..."
                className="w-full min-h-[42px] pl-9 pr-8 py-1.5 bg-[#11141E] border border-slate-800 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Expand/Collapse All + Add Custom Saga (aligned directly beneath Ranking IMDb) */}
          <div
            data-tv-row-group="true"
            className="flex items-center gap-2.5"
          >
            <button
              type="button"
              onClick={handleToggleAllSagas}
              className="min-h-[42px] px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
            >
              <Layers className="w-4 h-4 text-amber-400" />
              <span>{allVisibleExpanded ? 'Contraer todas' : 'Desplegar todas'}</span>
            </button>

            {onAddCustomSaga && (
              <button
                type="button"
                onClick={() => handleOpenAddModal(searchQuery.trim())}
                className="min-h-[42px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 whitespace-nowrap shadow-md transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Agregar Saga</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div
        data-tv-row-group="true"
        className="flex items-center gap-2 overflow-x-auto py-1 px-1 scrollbar-none"
      >
        {SAGA_CATEGORIES.map(cat => {
          const isActive = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-[#11141E] hover:bg-slate-900 border border-slate-800 text-slate-300'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Hierarchical Tree of Sagas -> Sub-levels -> Numbered Movies */}
      {filteredSagas.length === 0 ? (
        <div className="p-8 rounded-2xl bg-[#11141E] border border-slate-800 text-center flex flex-col items-center gap-3">
          <Film className="w-8 h-8 text-amber-400/70" />
          <p className="text-sm text-slate-300">
            No encontramos sagas precargadas que coincidan con «{searchQuery || selectedCategory}».
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {onAddCustomSaga && searchQuery.trim().length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const q = searchQuery.trim();
                  handleOpenAddModal(q);
                  void handleDiscoverSaga(q);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Buscar y agregar «{searchQuery.trim()}» automáticamente</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('Todas');
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs"
            >
              Ver todas las sagas
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {filteredSagas.map((saga, rankIdx) => {
            const isOpen = Boolean(searchQuery.trim()) || Boolean(expandedSagas[saga.id]);
            const totalInSaga = countSagaEntries(saga);
            const avgRating = getSagaAverageRating(saga);
            const startedCount = getSagaProgressCount(saga);
            const coverUrl = `https://images.metahub.space/poster/medium/${saga.coverImdbId}/img`;

            return (
              <section
                key={saga.id}
                id={`saga-section-${saga.id}`}
                className={`rounded-2xl border transition-colors ${
                  isOpen
                    ? 'bg-[#0E111B] border-amber-500/40 shadow-xl'
                    : 'bg-[#11141E] border-slate-800/90 hover:border-slate-700'
                }`}
              >
                {/* Level 1: Saga Accordion Header (explicit TV row-group so ArrowDown/Up steps cleanly through collapsed AND expanded sagas) */}
                <div data-tv-row-section="true" data-tv-row-group="true">
                  <button
                    type="button"
                    onClick={() => toggleSaga(saga.id)}
                    aria-expanded={isOpen}
                    className="w-full p-4 sm:p-5 rounded-2xl flex items-center justify-between gap-4 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                  >
                  <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                        isOpen
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-amber-400 border-slate-800'
                      }`}
                    >
                      {isOpen ? (
                        <ChevronDown className="w-5 h-5" />
                      ) : (
                        <ChevronRight className="w-5 h-5" />
                      )}
                    </span>

                    <div className="relative shrink-0">
                      <img
                        src={coverUrl}
                        alt={saga.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-11 sm:w-12 aspect-[2/3] rounded-lg object-cover border border-white/10 bg-slate-900"
                      />
                      <span className="absolute -top-1.5 -left-1.5 min-w-[22px] h-5 px-1 rounded-md bg-amber-500 text-slate-950 font-mono text-[10px] font-extrabold flex items-center justify-center shadow">
                        #{rankIdx + 1}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-base sm:text-xl font-bold text-white truncate">
                          {saga.title}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-[11px] font-mono font-bold text-amber-300 tabular-nums">
                          ★ {avgRating.toFixed(1)} IMDb
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-[10px] font-mono text-slate-300 uppercase">
                          {saga.category}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                        {saga.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400 mt-1">
                        <span className="text-slate-200 font-semibold">
                          {saga.subLevels.length}{' '}
                          {saga.subLevels.length === 1 ? 'subnivel' : 'subniveles'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{totalInSaga} títulos en orden</span>
                        {startedCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-400 font-semibold">
                              {startedCount}/{totalInSaga} vistas/en progreso
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-amber-300 shrink-0">
                    {isOpen ? 'Ocultar' : 'Abrir subniveles'}
                  </span>
                  </button>
                </div>

                {/* Level 2: Nested Sub-Levels (Trilogies / Phases / Spin-offs) */}
                {isOpen && (
                  <div className="px-4 sm:px-5 pb-5 pt-1 flex flex-col gap-4 border-t border-slate-800/80">
                    {saga.subLevels.map((sub, subIdx) => {
                      const subKey = `${saga.id}:${sub.id}`;
                      const isSubOpen = !collapsedSubLevels[subKey];

                      return (
                        <div
                          key={subKey}
                          className="rounded-xl bg-[#0A0D15] border border-slate-800/90"
                        >
                          {/* Sub-Level Toggle Header */}
                          <div data-tv-row-section="true" data-tv-row-group="true">
                            <button
                              type="button"
                              onClick={() => toggleSubLevel(subKey)}
                              aria-expanded={isSubOpen}
                              className="w-full px-3.5 py-3 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-900/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                            >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="text-amber-400 shrink-0">
                                {isSubOpen ? (
                                  <ChevronDown className="w-4 h-4" />
                                ) : (
                                  <ChevronRight className="w-4 h-4" />
                                )}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300 shrink-0">
                                Nivel {subIdx + 1}
                              </span>
                              <div className="min-w-0">
                                <h3 className="font-display text-sm sm:text-base font-bold text-slate-100 truncate">
                                  {sub.title}
                                </h3>
                                {sub.subtitle && (
                                  <p className="text-[11px] text-slate-400 truncate">
                                    {sub.subtitle}
                                  </p>
                                )}
                              </div>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                              ({sub.entries.length})
                            </span>
                            </button>
                          </div>

                          {/* Level 3: Ordered Movie / Series Cards inside Sub-Level */}
                          {isSubOpen && (
                            <div className="px-3.5 pb-4 pt-2 border-t border-slate-800/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
                              {sub.entries.map(entry => {
                                const mediaItem = sagaEntryToMediaItem(saga, entry);
                                const progress = watchProgress[entry.imdbId];

                                return (
                                  <div key={`${subKey}-${entry.imdbId}`} className="flex flex-col">
                                    <LongPressCard
                                      tvImdbId={entry.imdbId}
                                      ariaLabel={`#${entry.order} ${entry.title} — mantén presionado para opciones`}
                                      onClick={() => onSelectMedia(mediaItem)}
                                      onLongPress={() => onOpenQuickActions(mediaItem)}
                                      className="group relative flex flex-col text-left rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                                    >
                                      <div className="relative w-full rounded-xl overflow-hidden border border-white/10 group-hover:border-amber-400/80 shadow-md transition-all">
                                        <MediaPoster
                                          item={mediaItem}
                                          aspectClass="aspect-[2/3]"
                                          showTvBadge={mediaItem.type === 'series'}
                                          hideBottomScrim
                                        />

                                        {/* Order Number Badge (#1, #2, #3...) */}
                                        <span className="absolute top-2 left-2 z-10 min-w-[26px] h-6 px-1.5 rounded-lg bg-black/80 border border-amber-400/60 text-amber-300 font-mono text-xs font-bold flex items-center justify-center shadow">
                                          #{entry.order}
                                        </span>

                                        {/* Quick Play Button on top-right (excluded from Fire TV D-pad so it never traps nested focus inside LongPressCard) */}
                                        <button
                                          type="button"
                                          tabIndex={-1}
                                          data-tv-skip-focus="true"
                                          onClick={e => {
                                            e.stopPropagation();
                                            onPlayMedia(
                                              mediaItem,
                                              progress?.season,
                                              progress?.episode
                                            );
                                          }}
                                          aria-label={`Reproducir ${entry.title}`}
                                          className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 flex items-center justify-center shadow-lg transition-transform hover:scale-110"
                                        >
                                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                        </button>

                                        {/* Progress bar if started */}
                                        {progress && (
                                          <div className="absolute bottom-0 inset-x-0 h-1 bg-black/60">
                                            <div
                                              className="h-full bg-amber-400"
                                              style={{
                                                width: `${Math.min(100, Math.max(6, progress.progressPercent))}%`
                                              }}
                                            />
                                          </div>
                                        )}
                                      </div>

                                      <p className="font-sans text-xs sm:text-sm font-semibold text-slate-100 line-clamp-2 mt-2 group-hover:text-amber-300 transition-colors leading-snug">
                                        {entry.title}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                                        <span>{entry.year}</span>
                                        <span aria-hidden="true">·</span>
                                        <span className="text-amber-400 font-semibold">
                                          ★ {entry.imdbRating}
                                        </span>
                                        {entry.note && (
                                          <span className="text-[10px] text-sky-300">
                                            · {entry.note}
                                          </span>
                                        )}
                                      </div>
                                      {progress && (
                                        <div className="flex items-center gap-1 text-[10px] font-mono text-emerald-400 mt-0.5">
                                          <Clock className="w-3 h-3" />
                                          <span>{progress.progressPercent}% visto</span>
                                        </div>
                                      )}
                                    </LongPressCard>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {saga.isCustom && onRemoveCustomSaga && (
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => onRemoveCustomSaga(saga.id)}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-900/70 hover:bg-rose-950/60 border border-slate-800 hover:border-rose-500/40 text-[11px] font-medium text-slate-400 hover:text-rose-300 flex items-center gap-1.5 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Quitar saga añadida</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Subtle footer hint */}
      <div className="flex items-center justify-center gap-2 text-xs text-slate-500 pt-2">
        <Sparkles className="w-3.5 h-3.5 text-amber-400/70" />
        <span>
          Cada entrega abre su ficha completa de IMDb, tráiler, reparto y reproducción directa en El Sitio.
        </span>
      </div>

      {/* AUTO-DISCOVER & ADD SAGA MODAL (Blends 100% natively into the preloaded Sagas catalog) */}
      {isAddModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Agregar nueva saga automáticamente"
          onClick={() => !isDiscovering && setIsAddModalOpen(false)}
          className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl bg-[#0E111B] border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-800/90 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Plus className="w-5 h-5 text-amber-400 shrink-0" />
                  <span>Agregar Saga Automáticamente</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Escribe el nombre de cualquier saga y La App buscará sus entregas, subniveles y notas reales de IMDb.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Form & Live Preview */}
            <div className="p-5 overflow-y-auto flex flex-col gap-4">
              <form
                onSubmit={e => {
                  e.preventDefault();
                  void handleDiscoverSaga();
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={discoverQuery}
                    onChange={e => setDiscoverQuery(e.target.value)}
                    placeholder="Ej: Destino Final, El Transportador, La Momia, Chucky..."
                    className="w-full min-h-[44px] pl-10 pr-3 py-2 bg-[#141826] border border-slate-700 focus:border-amber-400 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isDiscovering || discoverQuery.trim().length < 2}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                >
                  {isDiscovering ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Buscando en IMDb…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Buscar entregas</span>
                    </>
                  )}
                </button>
              </form>

              {/* Quick Suggestions when empty */}
              {!discoveredSaga && !isDiscovering && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">Ideas rápidas:</span>
                  {SAGA_QUICK_IDEAS.map(idea => (
                    <button
                      key={idea}
                      type="button"
                      onClick={() => void handleDiscoverSaga(idea)}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 hover:text-amber-300 transition-colors"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
              )}

              {discoverError && (
                <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
                  {discoverError}
                </div>
              )}

              {isDiscovering && (
                <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                  <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
                  <div>
                    <p className="text-sm font-semibold text-white">
                      Organizando entregas y verificando fichas en IMDb…
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Obteniendo pósters, años reales, subniveles y calificación IMDb de cada título.
                    </p>
                  </div>
                </div>
              )}

              {/* Live Native Preview of Discovered Saga */}
              {discoveredSaga && !isDiscovering && (
                <div className="rounded-2xl bg-[#11141E] border border-amber-500/40 p-4 flex flex-col gap-4">
                  <div className="flex items-start gap-3.5">
                    <img
                      src={`https://images.metahub.space/poster/medium/${discoveredSaga.coverImdbId}/img`}
                      alt={discoveredSaga.title}
                      referrerPolicy="no-referrer"
                      className="w-14 aspect-[2/3] rounded-lg object-cover border border-white/10 bg-slate-900 shrink-0"
                    />
                    <div className="min-w-0 flex-1 flex flex-col gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={discoveredSaga.title}
                          onChange={e =>
                            setDiscoveredSaga(prev =>
                              prev ? { ...prev, title: e.target.value } : null
                            )
                          }
                          aria-label="Nombre de la saga"
                          className="flex-1 min-w-[180px] px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-sm font-bold text-white"
                        />
                        <select
                          value={discoveredSaga.category}
                          onChange={e =>
                            setDiscoveredSaga(prev =>
                              prev
                                ? { ...prev, category: e.target.value as SagaCategory }
                                : null
                            )
                          }
                          aria-label="Categoría de la saga"
                          className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs font-semibold text-amber-300"
                        >
                          {SAGA_CATEGORIES.filter(c => c !== 'Todas').map(cat => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {discoveredSaga.description}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold">
                          ★ {getSagaAverageRating(discoveredSaga).toFixed(1)} IMDb
                        </span>
                        <span>
                          {discoveredSaga.subLevels.length}{' '}
                          {discoveredSaga.subLevels.length === 1 ? 'subnivel' : 'subniveles'}
                        </span>
                        <span>·</span>
                        <span>{countSagaEntries(discoveredSaga)} entregas verificadas</span>
                      </div>
                    </div>
                  </div>

                  {/* Preview Sub-Levels & Entries (user can optionally exclude any entry with ×) */}
                  <div className="flex flex-col gap-3 max-h-[340px] overflow-y-auto pr-1">
                    {discoveredSaga.subLevels.map((lvl, idx) => (
                      <div
                        key={lvl.id}
                        className="rounded-xl bg-[#0A0D15] border border-slate-800/90 p-3 flex flex-col gap-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300 shrink-0">
                              Nivel {idx + 1}
                            </span>
                            <span className="text-xs font-bold text-slate-100 truncate">
                              {lvl.title}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 shrink-0">
                            ({lvl.entries.length})
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {lvl.entries.map(entry => (
                            <div
                              key={entry.imdbId}
                              className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-900/70 border border-slate-800"
                            >
                              <img
                                src={`https://images.metahub.space/poster/small/${entry.imdbId}/img`}
                                alt={entry.title}
                                referrerPolicy="no-referrer"
                                className="w-8 aspect-[2/3] rounded object-cover bg-slate-950 shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-100 truncate">
                                  <span className="text-amber-400 font-mono mr-1">
                                    #{entry.order}
                                  </span>
                                  {entry.title}
                                </p>
                                <p className="text-[10px] font-mono text-slate-400">
                                  {entry.year} · ★ {entry.imdbRating}
                                  {entry.note ? ` · ${entry.note}` : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemovePreviewEntry(lvl.id, entry.imdbId)}
                                aria-label={`Quitar ${entry.title}`}
                                title="Quitar esta entrega"
                                className="w-6 h-6 rounded-md bg-slate-950 hover:bg-rose-950 text-slate-400 hover:text-rose-300 flex items-center justify-center shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            {discoveredSaga && !isDiscovering && (
              <div className="px-5 py-3.5 border-t border-slate-800/90 bg-[#0A0D15] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAddSaga}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg transition-colors"
                >
                  <Check className="w-4 h-4" />
                  <span>Agregar a Sagas</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
