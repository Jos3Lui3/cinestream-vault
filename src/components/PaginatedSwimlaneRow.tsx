import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, Loader2, Plus, Sparkles } from 'lucide-react';
import { MediaItem, StreamingPlatformId } from '../data/imdbCatalog';
import { isItemAllowedInKidsMode } from '../utils/profiles';
import { LongPressCard } from './LongPressCard';
import { MediaPoster } from './MediaPoster';

export type CatalogFeedCategory =
  | 'social_trending_movies'
  | 'social_trending_series'
  | 'new_releases_movies'
  | 'new_releases_series'
  | 'top_imdb'
  | 'trending_movies'
  | 'trending_series'
  | 'anime'
  | 'documentary'
  | 'action'
  | 'scifi'
  | 'comedy_romance'
  | 'horror_thriller';

interface PaginatedSwimlaneRowProps {
  title: string;
  subtitle?: string;
  badgeLabel?: string;
  badgeTone?: 'amber' | 'rose' | 'emerald' | 'sky';
  category: CatalogFeedCategory;
  platform: StreamingPlatformId;
  fallbackItems: MediaItem[];
  isKidsMode?: boolean;
  isTvMode?: boolean;
  pageSize?: number;
  onSelectMedia: (item: MediaItem) => void;
  onOpenQuickActions: (item: MediaItem) => void;
  onRegisterLiveItems?: (items: MediaItem[]) => void;
  onSeeAll?: () => void;
}

const BADGE_CLASSES: Record<NonNullable<PaginatedSwimlaneRowProps['badgeTone']>, string> = {
  amber: 'text-amber-300 border-amber-500/35 bg-amber-500/10',
  rose: 'text-rose-300 border-rose-500/35 bg-rose-500/10',
  emerald: 'text-emerald-300 border-emerald-500/35 bg-emerald-500/10',
  sky: 'text-sky-300 border-sky-500/35 bg-sky-500/10'
};

export const PaginatedSwimlaneRow: React.FC<PaginatedSwimlaneRowProps> = ({
  title,
  subtitle,
  badgeLabel,
  badgeTone = 'amber',
  category,
  platform,
  fallbackItems,
  isKidsMode = false,
  isTvMode = false,
  pageSize = 20,
  onSelectMedia,
  onOpenQuickActions,
  onRegisterLiveItems,
  onSeeAll
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const [items, setItems] = useState<MediaItem[]>([]);
  const [nextOffset, setNextOffset] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  const loadingRef = useRef<boolean>(false);
  const requestSeqRef = useRef<number>(0);

  const filterForKids = useCallback(
    (list: MediaItem[]) =>
      isKidsMode
        ? list.filter(item => isItemAllowedInKidsMode(item.genres, item.contentRating))
        : list,
    [isKidsMode]
  );

  // Initial load whenever category or platform changes
  useEffect(() => {
    const seq = ++requestSeqRef.current;
    loadingRef.current = true;
    setIsInitialLoading(true);
    setIsLoadingMore(false);
    setHasMore(true);
    setNextOffset(0);

    if (scrollerRef.current) {
      scrollerRef.current.scrollLeft = 0;
    }

    const loadInitial = async () => {
      try {
        const params = new URLSearchParams({
          category,
          platform,
          offset: '0',
          limit: String(pageSize)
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
            setItems(liveItems);
            setNextOffset(typeof data.nextOffset === 'number' ? data.nextOffset : liveItems.length);
            setHasMore(Boolean(data.hasMore));
            onRegisterLiveItems?.(liveItems);
            setIsInitialLoading(false);
            loadingRef.current = false;
            return;
          }
        }
      } catch {
        // Fall through to local curated fallback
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
  }, [category, platform, pageSize]);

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
        limit: String(pageSize)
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
          onRegisterLiveItems?.(incoming);
        }
        setNextOffset(
          typeof data.nextOffset === 'number' ? data.nextOffset : nextOffset + incoming.length
        );
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
      } else {
        setHasMore(false);
      }
    } catch {
      // Keep current items and allow manual retry
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoadingMore(false);
        loadingRef.current = false;
      }
    }
  }, [category, hasMore, nextOffset, onRegisterLiveItems, pageSize, platform]);

  // Auto-load next batch seamlessly as the user scrolls near the end of the row
  useEffect(() => {
    const rootEl = scrollerRef.current;
    const sentinelEl = sentinelRef.current;
    if (!rootEl || !sentinelEl || !hasMore || isInitialLoading) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          void loadMore();
        }
      },
      {
        root: rootEl,
        rootMargin: '0px 320px 0px 0px',
        threshold: 0.05
      }
    );

    observer.observe(sentinelEl);
    return () => observer.disconnect();
  }, [hasMore, isInitialLoading, loadMore]);

  const scrollRowBy = (dir: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(320, el.clientWidth * 0.78);
    el.scrollBy({ left: dir === 'right' ? step : -step, behavior: 'smooth' });
  };

  const visibleItems = filterForKids(items);
  const displayedItems = isTvMode ? visibleItems.slice(0, 12) : visibleItems;

  if (!isInitialLoading && visibleItems.length === 0) {
    return null;
  }

  return (
    <section data-tv-row-section="true" className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3 px-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
              {title}
            </h2>
            {badgeLabel && !isTvMode && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-wider font-semibold ${BADGE_CLASSES[badgeTone]}`}
              >
                {badgeTone === 'rose' ? (
                  <Flame className="w-3 h-3" />
                ) : (
                  <Sparkles className="w-3 h-3" />
                )}
                <span>{badgeLabel}</span>
              </span>
            )}
            {!isInitialLoading && visibleItems.length > 0 && !isTvMode && (
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                ({visibleItems.length}
                {hasMore ? '+' : ''})
              </span>
            )}
          </div>
          {subtitle && !isTvMode && (
            <p className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</p>
          )}
        </div>

        {!isTvMode && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollRowBy('left')}
              aria-label={`Desplazar ${title} a la izquierda`}
              className="hidden sm:flex w-8 h-8 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollRowBy('right')}
              aria-label={`Desplazar ${title} a la derecha`}
              className="hidden sm:flex w-8 h-8 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            {onSeeAll && (
              <button
                type="button"
                onClick={onSeeAll}
                aria-label={`Ver todo en ${title}`}
                className="h-8 px-2.5 sm:px-3 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="hidden sm:inline">Ver todo</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {isInitialLoading ? (
        <div className="flex items-start gap-3.5 sm:gap-4 overflow-hidden pb-2 pt-0.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="w-[136px] sm:w-[168px] shrink-0 flex flex-col gap-2 animate-pulse"
            >
              <div className="w-full aspect-[2/3] rounded-2xl bg-slate-900 border border-slate-800/80" />
              <div className="h-3.5 w-4/5 mx-auto rounded bg-slate-900" />
              <div className="h-3 w-1/2 mx-auto rounded bg-slate-900" />
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={scrollerRef}
          data-tv-row-group="true"
          className={`flex items-start gap-4 overflow-x-auto scrollbar-none scroll-smooth ${
            isTvMode ? 'py-3 px-2' : 'pb-2 pt-0.5 gap-3.5 sm:gap-4'
          }`}
        >
          {displayedItems.map(item => (
            <LongPressCard
              key={`${category}-${platform}-${item.imdbId}`}
              tvImdbId={item.imdbId}
              ariaLabel={`${item.title} — mantén presionado para agregar o quitar de listas`}
              onClick={() => onSelectMedia(item)}
              onLongPress={() => onOpenQuickActions(item)}
              className={`group shrink-0 text-center flex flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                isTvMode ? 'w-[158px] p-1' : 'w-[136px] sm:w-[168px]'
              }`}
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
              <div className="flex items-center justify-center gap-1.5 text-[11px] sm:text-xs text-slate-400 font-mono tabular-nums mt-0.5 pb-1">
                <span>{item.year.slice(0, 4)}</span>
                <span aria-hidden="true">·</span>
                <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
              </div>
            </LongPressCard>
          ))}

          {/* In Fire TV Mode, put a big reachable "Ver todo" card right inside the row! */}
          {isTvMode && onSeeAll && (
            <div className="shrink-0 flex flex-col p-1">
              <button
                type="button"
                onClick={onSeeAll}
                aria-label={`Ver todo en ${title}`}
                className="tv-focus-card w-[158px] aspect-[2/3] rounded-2xl bg-[#11141E] border border-amber-500/45 flex flex-col items-center justify-center gap-3 p-4 text-center transition-all"
              >
                <span className="w-12 h-12 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-400 flex items-center justify-center">
                  <ChevronRight className="w-6 h-6" />
                </span>
                <span className="font-display text-sm font-bold text-white">Ver todo</span>
                <span className="text-xs text-slate-400 leading-snug">Abrir catálogo completo</span>
              </button>
            </div>
          )}

          {/* Auto-load Sentinel & Mobile/Web "Cargar más" Tile */}
          {!isTvMode && hasMore && (
            <div ref={sentinelRef} className="shrink-0 flex flex-col">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={isLoadingMore}
                aria-label={`Cargar más títulos en ${title}`}
                className="w-[136px] sm:w-[168px] aspect-[2/3] rounded-2xl bg-[#11141E] hover:bg-[#171B2A] border border-dashed border-amber-500/45 hover:border-amber-400 flex flex-col items-center justify-center gap-2.5 p-4 text-center transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
                    <span className="text-xs font-semibold text-slate-200">
                      Cargando más...
                    </span>
                  </>
                ) : (
                  <>
                    <span className="w-11 h-11 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-400 flex items-center justify-center">
                      <Plus className="w-5 h-5" />
                    </span>
                    <span className="font-display text-xs sm:text-sm font-bold text-white">
                      Cargar más
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      +{pageSize} títulos
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
