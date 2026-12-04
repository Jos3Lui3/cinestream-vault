import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { ArrowLeft, Loader2, Plus, Search, X } from 'lucide-react';
import {
  MediaItem,
  POPULAR_STREAMING_SERVICES,
  StreamingPlatformId
} from '../data/imdbCatalog';
import { isItemAllowedInKidsMode } from '../utils/profiles';
import { readFastCache, writeFastCache } from '../utils/localCache';
import { CatalogFeedCategory } from './PaginatedSwimlaneRow';
import { LongPressCard } from './LongPressCard';
import { MediaPoster } from './MediaPoster';

export interface ActiveHomeCategory {
  title: string;
  subtitle?: string;
  category: CatalogFeedCategory;
  fallbackItems: MediaItem[];
}

interface CategoryCatalogViewProps {
  title: string;
  subtitle?: string;
  category: CatalogFeedCategory;
  platform: StreamingPlatformId;
  fallbackItems: MediaItem[];
  isKidsMode?: boolean;
  onBack: () => void;
  onSelectPlatform: (platform: StreamingPlatformId) => void;
  onSelectMedia: (item: MediaItem) => void;
  onOpenQuickActions: (item: MediaItem) => void;
  onOpenImdbSearch: () => void;
}

const PAGE_SIZE = 30;

export const CategoryCatalogView: React.FC<CategoryCatalogViewProps> = ({
  title,
  subtitle,
  category,
  platform,
  fallbackItems,
  isKidsMode = false,
  onBack,
  onSelectPlatform,
  onSelectMedia,
  onOpenQuickActions,
  onOpenImdbSearch
}) => {
  const loadingRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);

  const [items, setItems] = useState<MediaItem[]>([]);
  const [nextOffset, setNextOffset] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [category, platform]);

  // Initial load whenever category or platform changes
  useEffect(() => {
    const seq = ++requestSeqRef.current;
    loadingRef.current = true;
    setIsInitialLoading(true);
    setIsLoadingMore(false);
    setHasMore(true);
    setNextOffset(0);
    setTypeFilter('all');

    const loadInitial = async () => {
      const cacheKey = `cat_feed_v1:${category}:${platform}`;
      const cached = await readFastCache<{
        items: MediaItem[];
        nextOffset: number;
        hasMore: boolean;
      }>(cacheKey);
      if (seq !== requestSeqRef.current) return;
      if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
        setItems(cached.items);
        setNextOffset(cached.nextOffset);
        setHasMore(cached.hasMore);
        setIsInitialLoading(false);
        loadingRef.current = false;
        return;
      }

      try {
        const params = new URLSearchParams({
          category,
          platform,
          offset: '0',
          limit: String(PAGE_SIZE)
        });
        const res = await fetch(`/api/catalog/feed?${params.toString()}`);
        if (seq !== requestSeqRef.current) return;

        if (res.ok) {
          const data = (await res.json()) as {
            items?: MediaItem[];
            nextOffset?: number;
            hasMore?: boolean;
          };
          const liveItems = Array.isArray(data.items) ? data.items : [];
          if (liveItems.length > 0) {
            const resolvedOffset =
              typeof data.nextOffset === 'number' ? data.nextOffset : liveItems.length;
            const resolvedMore = Boolean(data.hasMore);
            setItems(liveItems);
            setNextOffset(resolvedOffset);
            setHasMore(resolvedMore);
            void writeFastCache(
              cacheKey,
              { items: liveItems, nextOffset: resolvedOffset, hasMore: resolvedMore },
              12 * 60 * 1000
            );
            setIsInitialLoading(false);
            loadingRef.current = false;
            return;
          }
        }
      } catch {
        // Fallback below
      }

      if (seq !== requestSeqRef.current) return;
      setItems(fallbackItems);
      setNextOffset(fallbackItems.length);
      setHasMore(false);
      setIsInitialLoading(false);
      loadingRef.current = false;
    };

    void loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, platform]);

  const loadMore = useCallback(async () => {
    if (loadingRef.current || !hasMore) return;
    const seq = requestSeqRef.current;
    loadingRef.current = true;
    setIsLoadingMore(true);

    try {
      const params = new URLSearchParams({
        category,
        platform,
        offset: String(nextOffset),
        limit: String(PAGE_SIZE)
      });
      const res = await fetch(`/api/catalog/feed?${params.toString()}`);
      if (seq !== requestSeqRef.current) return;

      if (res.ok) {
        const data = (await res.json()) as {
          items?: MediaItem[];
          nextOffset?: number;
          hasMore?: boolean;
        };
        const incoming = Array.isArray(data.items) ? data.items : [];
        if (incoming.length > 0) {
          setItems(prev => {
            const seen = new Set(prev.map(i => i.imdbId));
            const uniqueNew = incoming.filter(i => !seen.has(i.imdbId));
            return [...prev, ...uniqueNew];
          });
        }
        setNextOffset(
          typeof data.nextOffset === 'number' ? data.nextOffset : nextOffset + incoming.length
        );
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
      } else {
        setHasMore(false);
      }
    } catch {
      // Allow manual retry
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoadingMore(false);
        loadingRef.current = false;
      }
    }
  }, [category, hasMore, nextOffset, platform]);

  const hasBothTypes = useMemo(() => {
    let hasMovie = false;
    let hasSeries = false;
    for (const item of items) {
      if (item.type === 'movie') hasMovie = true;
      if (item.type === 'series') hasSeries = true;
      if (hasMovie && hasSeries) return true;
    }
    return false;
  }, [items]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter(item => {
      if (isKidsMode && !isItemAllowedInKidsMode(item.genres, item.contentRating)) {
        return false;
      }
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (q) {
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchYear = item.year.toLowerCase().includes(q);
        const matchGenre = item.genres.some(g => g.toLowerCase().includes(q));
        if (!matchTitle && !matchYear && !matchGenre) return false;
      }
      return true;
    });
  }, [isKidsMode, items, searchQuery, typeFilter]);

  // Responsive column count for TanStack Virtual row virtualization (preserves RAM on Fire TV Stick)
  const gridHostRef = useRef<HTMLDivElement | null>(null);
  const [columnCount, setColumnCount] = useState<number>(() => {
    if (typeof window === 'undefined') return 5;
    const w = window.innerWidth;
    if (w >= 1280) return 6;
    if (w >= 1024) return 5;
    if (w >= 768) return 4;
    if (w >= 640) return 3;
    return 2;
  });

  useEffect(() => {
    const updateCols = () => {
      const w = window.innerWidth;
      if (w >= 1280) setColumnCount(6);
      else if (w >= 1024) setColumnCount(5);
      else if (w >= 768) setColumnCount(4);
      else if (w >= 640) setColumnCount(3);
      else setColumnCount(2);
    };
    window.addEventListener('resize', updateCols);
    return () => window.removeEventListener('resize', updateCols);
  }, []);

  const virtualRows = useMemo(() => {
    const rows: MediaItem[][] = [];
    for (let i = 0; i < visibleItems.length; i += columnCount) {
      rows.push(visibleItems.slice(i, i + columnCount));
    }
    return rows;
  }, [visibleItems, columnCount]);

  const shouldVirtualize = visibleItems.length > 36;
  const rowVirtualizer = useWindowVirtualizer({
    count: shouldVirtualize ? virtualRows.length : 0,
    estimateSize: () => 318,
    overscan: 4,
    scrollMargin: gridHostRef.current?.offsetTop ?? 0
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Back Navigation */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-4 border-b border-slate-800/80">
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
                {title}
              </h1>
              {!isInitialLoading && (
                <span className="text-xs font-mono tabular-nums text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-full">
                  {visibleItems.length}
                  {hasMore ? '+' : ''} títulos
                </span>
              )}
            </div>
            {subtitle && <p className="text-xs sm:text-sm text-slate-400 mt-1">{subtitle}</p>}
          </div>
        </div>

        {/* Inline Search + Type Filter */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasBothTypes && (
            <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
              {(
                [
                  { id: 'all', label: 'Todo' },
                  { id: 'movie', label: 'Películas' },
                  { id: 'series', label: 'Series' }
                ] as const
              ).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTypeFilter(opt.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    typeFilter === opt.id
                      ? 'bg-white text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <div className="relative min-w-[220px] flex-1 sm:flex-none">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Filtrar en esta categoría..."
              className="w-full min-h-[42px] pl-9 pr-8 py-1.5 bg-[#11141E] border border-slate-800 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar filtro"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick Platform Switcher Strip */}
      <div
        data-tv-row-group="true"
        className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none"
      >
        <button
          type="button"
          onClick={() => onSelectPlatform('all')}
          className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            platform === 'all'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-[#11141E] hover:bg-slate-900 border border-slate-800 text-slate-300'
          }`}
        >
          Todas las Plataformas
        </button>
        {POPULAR_STREAMING_SERVICES.map(svc => {
          const isActive = platform === svc.id;
          return (
            <button
              key={svc.id}
              type="button"
              onClick={() => onSelectPlatform(isActive ? 'all' : svc.id)}
              className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-white text-slate-950 ring-2 ring-amber-400'
                  : 'bg-[#11141E] hover:bg-slate-900 border border-slate-800 text-slate-300'
              }`}
            >
              {svc.id}
            </button>
          );
        })}
      </div>

      {/* Responsive Endless Poster Grid */}
      {isInitialLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-2 animate-pulse">
              <div className="w-full aspect-[2/3] rounded-2xl bg-slate-900 border border-slate-800" />
              <div className="h-3.5 w-4/5 mx-auto rounded bg-slate-900" />
              <div className="h-3 w-1/2 mx-auto rounded bg-slate-900" />
            </div>
          ))}
        </div>
      ) : visibleItems.length > 0 ? (
        <>
          <div ref={gridHostRef}>
            {shouldVirtualize ? (
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  width: '100%',
                  position: 'relative'
                }}
              >
                {rowVirtualizer.getVirtualItems().map(virtualRow => {
                  const rowItems = virtualRows[virtualRow.index] || [];
                  return (
                    <div
                      key={`vrow-${virtualRow.index}`}
                      data-index={virtualRow.index}
                      ref={rowVirtualizer.measureElement}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        transform: `translateY(${
                          virtualRow.start - rowVirtualizer.options.scrollMargin
                        }px)`
                      }}
                      className="pb-5"
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
                        {rowItems.map(item => (
                          <LongPressCard
                            key={`cat-grid-${category}-${platform}-${item.imdbId}`}
                            ariaLabel={`${item.title} — mantén presionado para agregar o quitar de listas`}
                            tvImdbId={item.imdbId}
                            onClick={() => onSelectMedia(item)}
                            onLongPress={() => onOpenQuickActions(item)}
                            className="group text-center flex flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                          >
                            <div className="w-full rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 shadow-lg transition-all">
                              <MediaPoster
                                item={item}
                                aspectClass="aspect-[2/3]"
                                showTvBadge={item.type === 'series'}
                                hideBottomScrim
                              />
                            </div>
                            <p className="font-sans text-xs sm:text-sm font-medium text-slate-100 truncate w-full mt-2 group-hover:text-amber-300 transition-colors">
                              {item.title}
                            </p>
                            <div className="flex items-center justify-center gap-1.5 text-[11px] sm:text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                              <span>{item.year.slice(0, 4)}</span>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
                            </div>
                          </LongPressCard>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 sm:gap-5">
                {visibleItems.map(item => (
                  <LongPressCard
                    key={`cat-grid-${category}-${platform}-${item.imdbId}`}
                    ariaLabel={`${item.title} — mantén presionado para agregar o quitar de listas`}
                    tvImdbId={item.imdbId}
                    onClick={() => onSelectMedia(item)}
                    onLongPress={() => onOpenQuickActions(item)}
                    className="group text-center flex flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                  >
                    <div className="w-full rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 shadow-lg transition-all">
                      <MediaPoster
                        item={item}
                        aspectClass="aspect-[2/3]"
                        showTvBadge={item.type === 'series'}
                        hideBottomScrim
                      />
                    </div>
                    <p className="font-sans text-xs sm:text-sm font-medium text-slate-100 truncate w-full mt-2 group-hover:text-amber-300 transition-colors">
                      {item.title}
                    </p>
                    <div className="flex items-center justify-center gap-1.5 text-[11px] sm:text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                      <span>{item.year.slice(0, 4)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
                    </div>
                  </LongPressCard>
                ))}
              </div>
            )}
          </div>

          {/* Progressive Load More Button (avoids saturating TV memory with images) */}
          {hasMore && (
            <div data-tv-row-group="true" className="flex justify-center pt-4 pb-2">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={isLoadingMore}
                className="min-h-[48px] px-7 py-3 rounded-2xl bg-[#11141F] hover:bg-slate-900 border border-amber-500/50 text-amber-300 font-bold text-sm flex items-center gap-2.5 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
                    <span>Cargando más títulos...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-5 h-5 text-amber-400" />
                    <span>Cargar más (+{PAGE_SIZE} títulos)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="p-8 rounded-2xl bg-[#11141E] border border-slate-800 text-center flex flex-col items-center gap-3">
          <p className="text-sm text-slate-300">
            No encontramos títulos con ese filtro dentro de esta categoría.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-white"
              >
                Limpiar búsqueda
              </button>
            )}
            <button
              type="button"
              onClick={onOpenImdbSearch}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-2"
            >
              <Search className="w-4 h-4" />
              <span>Buscar en IMDb Global</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
