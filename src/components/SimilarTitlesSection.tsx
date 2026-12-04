import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  LayoutGrid,
  Loader2,
  Play,
  Rows3,
  Sparkles
} from 'lucide-react';
import { MediaItem } from '../data/imdbCatalog';
import { MOVIE_SAGAS, MovieSaga, sagaEntryToMediaItem } from '../data/movieSagas';
import { LongPressCard } from './LongPressCard';
import { MediaPoster } from './MediaPoster';

interface SimilarTitlesSectionProps {
  item: MediaItem;
  catalog?: MediaItem[];
  sagas?: MovieSaga[];
  onSelectMedia: (nextItem: MediaItem) => void;
  onPlayMedia?: (nextItem: MediaItem) => void;
  onOpenQuickActions?: (nextItem: MediaItem) => void;
  onRegisterCatalogItems?: (items: MediaItem[]) => void;
  variant?: 'detail' | 'player';
}

const GENRE_EQUIV: Record<string, string> = {
  action: 'action',
  accion: 'action',
  adventure: 'adventure',
  aventura: 'adventure',
  aventuras: 'adventure',
  animation: 'animation',
  animacion: 'animation',
  anime: 'animation',
  biography: 'biography',
  biografia: 'biography',
  comedy: 'comedy',
  comedia: 'comedy',
  crime: 'crime',
  crimen: 'crime',
  documentary: 'documentary',
  documental: 'documentary',
  drama: 'drama',
  family: 'family',
  familiar: 'family',
  fantasy: 'fantasy',
  fantasia: 'fantasy',
  history: 'history',
  historia: 'history',
  horror: 'horror',
  terror: 'horror',
  music: 'music',
  musica: 'music',
  musical: 'musical',
  mystery: 'mystery',
  misterio: 'mystery',
  romance: 'romance',
  'sci-fi': 'sci-fi',
  scifi: 'sci-fi',
  'science fiction': 'sci-fi',
  'ciencia ficcion': 'sci-fi',
  sport: 'sport',
  sports: 'sport',
  deportes: 'sport',
  thriller: 'thriller',
  suspense: 'thriller',
  suspenso: 'thriller',
  war: 'war',
  belico: 'war',
  guerra: 'war',
  western: 'western'
};

const normalizeGenreKey = (raw: string): string => {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  return GENRE_EQUIV[clean] || clean;
};

const PAGE_SIZE = 24;

export const SimilarTitlesSection: React.FC<SimilarTitlesSectionProps> = ({
  item,
  catalog = [],
  sagas = MOVIE_SAGAS,
  onSelectMedia,
  onPlayMedia,
  onOpenQuickActions,
  onRegisterCatalogItems,
  variant = 'detail'
}) => {
  const [liveItems, setLiveItems] = useState<MediaItem[]>([]);
  const [nextOffset, setNextOffset] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [totalRemoteAvailable, setTotalRemoteAvailable] = useState<number>(0);
  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<'carousel' | 'grid'>('carousel');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadingRef = useRef<boolean>(false);
  const activeKeyRef = useRef<string>('');
  const onRegisterCatalogItemsRef = useRef(onRegisterCatalogItems);
  onRegisterCatalogItemsRef.current = onRegisterCatalogItems;

  // 1. Instant same-saga matches (if this title belongs to any franchise in preloaded or custom sagas)
  const sagaMates = useMemo<{ items: MediaItem[]; sagaName: string | null }>(() => {
    const targetId = item.imdbId.toLowerCase();
    for (const saga of sagas) {
      const allEntries = saga.subLevels.flatMap(lvl => lvl.entries);
      if (allEntries.some(e => e.imdbId.toLowerCase() === targetId)) {
        const mates: MediaItem[] = [];
        const seen = new Set<string>([targetId]);
        for (const entry of allEntries) {
          const eid = entry.imdbId.toLowerCase();
          if (seen.has(eid)) continue;
          seen.add(eid);
          mates.push(sagaEntryToMediaItem(saga, entry));
        }
        return { items: mates, sagaName: saga.title };
      }
    }
    return { items: [], sagaName: null };
  }, [item.imdbId, sagas]);

  // 2. Instant local catalog matches (bilingual normalized genres + same director/type)
  const localMatches = useMemo<MediaItem[]>(() => {
    if (!catalog || catalog.length === 0) return [];
    const currentGenres = new Set(item.genres.map(normalizeGenreKey));
    const currentDirector = (item.director || '').toLowerCase().trim();
    const targetId = item.imdbId.toLowerCase();

    return catalog
      .filter(candidate => candidate.imdbId.toLowerCase() !== targetId)
      .map(candidate => {
        const sharedGenres = candidate.genres.filter(g =>
          currentGenres.has(normalizeGenreKey(g))
        ).length;
        const typeBonus = candidate.type === item.type ? 2.0 : 0;
        const directorBonus =
          currentDirector &&
          candidate.director &&
          candidate.director.toLowerCase().includes(currentDirector)
            ? 10.0
            : 0;
        const ratingBonus = (parseFloat(candidate.imdbRating) || 7.2) * 0.15;
        return {
          candidate,
          score: sharedGenres * 3.0 + typeBonus + directorBonus + ratingBonus
        };
      })
      .filter(entry => entry.score >= 3.0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 18)
      .map(entry => entry.candidate);
  }, [catalog, item.imdbId, item.genres, item.type, item.director]);

  const genresKey = item.genres.join(',');
  const requestKey = `${item.imdbId}|${item.type}|${genresKey}`;

  const fetchSimilarPage = useCallback(
    async (offsetToLoad: number, isFirstPage: boolean) => {
      if (loadingRef.current) return;
      loadingRef.current = true;
      const myKey = requestKey;

      if (isFirstPage) {
        setIsLoadingInitial(true);
      } else {
        setIsLoadingMore(true);
      }

      try {
        const params = new URLSearchParams({
          imdbId: item.imdbId,
          type: item.type,
          genres: item.genres.join(','),
          year: item.year.slice(0, 4),
          offset: String(offsetToLoad),
          limit: String(PAGE_SIZE)
        });
        if (item.director) params.set('director', item.director);
        if (item.cast) params.set('cast', item.cast);

        const res = await fetch(`/api/catalog/similar?${params.toString()}`);
        if (!res.ok) {
          if (activeKeyRef.current === myKey) setHasMore(false);
          return;
        }

        const data = (await res.json()) as {
          items?: MediaItem[];
          totalAvailable?: number;
          nextOffset?: number;
          hasMore?: boolean;
        };

        if (activeKeyRef.current !== myKey) return;

        const incoming = Array.isArray(data.items) ? data.items : [];
        if (incoming.length > 0 && onRegisterCatalogItemsRef.current) {
          onRegisterCatalogItemsRef.current(incoming);
        }

        setLiveItems(prev => {
          const base = isFirstPage ? [] : prev;
          const seen = new Set(base.map(i => i.imdbId.toLowerCase()));
          const merged = [...base];
          for (const next of incoming) {
            const idLower = next.imdbId.toLowerCase();
            if (idLower !== item.imdbId.toLowerCase() && !seen.has(idLower)) {
              seen.add(idLower);
              merged.push(next);
            }
          }
          return merged;
        });

        setNextOffset(
          typeof data.nextOffset === 'number' ? data.nextOffset : offsetToLoad + incoming.length
        );
        setTotalRemoteAvailable(
          typeof data.totalAvailable === 'number' ? data.totalAvailable : offsetToLoad + incoming.length
        );
        setHasMore(Boolean(data.hasMore) && incoming.length > 0);
      } catch {
        if (activeKeyRef.current === myKey) setHasMore(false);
      } finally {
        if (activeKeyRef.current === myKey) {
          setIsLoadingInitial(false);
          setIsLoadingMore(false);
        }
        loadingRef.current = false;
      }
    },
    [item.imdbId, item.type, item.genres, item.year, item.director, item.cast, requestKey]
  );

  // Reset and fetch page 0 whenever the viewed title changes
  useEffect(() => {
    activeKeyRef.current = requestKey;
    loadingRef.current = false;
    setLiveItems([]);
    setNextOffset(0);
    setHasMore(true);
    setTotalRemoteAvailable(0);
    setViewMode('carousel');
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollLeft = 0;
    }
    fetchSimilarPage(0, true);
  }, [requestKey, fetchSimilarPage]);

  // Auto-load more when scrolling to the end of the horizontal carousel
  useEffect(() => {
    if (viewMode !== 'carousel') return;
    const root = scrollContainerRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !hasMore || isLoadingInitial || isLoadingMore) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting) && !loadingRef.current && hasMore) {
          fetchSimilarPage(nextOffset, false);
        }
      },
      {
        root,
        rootMargin: '0px 320px 0px 0px',
        threshold: 0.05
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [viewMode, hasMore, isLoadingInitial, isLoadingMore, nextOffset, fetchSimilarPage]);

  // Merge: Same-saga mates first -> Live IMDb ranked matches -> Remaining local catalog matches
  const mergedItems = useMemo(() => {
    const targetId = item.imdbId.toLowerCase();
    const seen = new Set<string>([targetId]);
    const out: Array<{ media: MediaItem; isSameSaga?: boolean }> = [];

    for (const mate of sagaMates.items) {
      const id = mate.imdbId.toLowerCase();
      if (!seen.has(id)) {
        seen.add(id);
        out.push({ media: mate, isSameSaga: true });
      }
    }

    for (const live of liveItems) {
      const id = live.imdbId.toLowerCase();
      if (!seen.has(id)) {
        seen.add(id);
        out.push({ media: live });
      }
    }

    for (const local of localMatches) {
      const id = local.imdbId.toLowerCase();
      if (!seen.has(id)) {
        seen.add(id);
        out.push({ media: local });
      }
    }

    return out;
  }, [item.imdbId, sagaMates.items, liveItems, localMatches]);

  if (!isLoadingInitial && mergedItems.length === 0) {
    return null;
  }

  const displayedCount = Math.max(mergedItems.length, totalRemoteAvailable);

  const renderPosterCard = (
    entry: { media: MediaItem; isSameSaga?: boolean },
    inGrid: boolean
  ) => {
    const { media, isSameSaga } = entry;
    return (
      <LongPressCard
        key={media.imdbId}
        onClick={() => onSelectMedia(media)}
        onLongPress={() => {
          if (onOpenQuickActions) {
            onOpenQuickActions(media);
          } else {
            onSelectMedia(media);
          }
        }}
        ariaLabel={`${media.title} (${media.year})`}
        className={`tv-focus-card group text-center flex flex-col rounded-2xl p-1 -m-1 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
          inGrid ? 'w-full' : 'w-[126px] sm:w-[146px] shrink-0'
        }`}
      >
        <div className="relative w-full rounded-xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 shadow-lg transition-all">
          <MediaPoster
            item={media}
            aspectClass="aspect-[2/3]"
            showTvBadge={media.type === 'series'}
            hideBottomScrim
          />
          {isSameSaga && (
            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[9px] font-extrabold uppercase tracking-wide shadow">
              Misma saga
            </span>
          )}
          {variant === 'player' && onPlayMedia && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onPlayMedia(media);
              }}
              aria-label={`Reproducir ${media.title}`}
              title={`Reproducir ${media.title} ahora`}
              className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-amber-500/95 hover:bg-amber-400 text-slate-950 flex items-center justify-center shadow-lg opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
            >
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            </button>
          )}
        </div>
        <p className="font-sans text-xs font-medium text-slate-100 truncate w-full mt-2 group-hover:text-amber-300 transition-colors">
          {media.title}
        </p>
        <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
          <span>{media.year.slice(0, 4)}</span>
          <span aria-hidden="true">·</span>
          <span className="text-amber-400 font-semibold">★ {media.imdbRating}</span>
        </div>
      </LongPressCard>
    );
  };

  return (
    <section
      data-tv-row-section="true"
      className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display text-base sm:text-lg font-bold text-white">
                Títulos Similares y Recomendados
              </h3>
              <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300">
                {displayedCount}
                {hasMore ? '+' : ''} títulos
              </span>
              {isLoadingInitial && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Loader2 className="w-3 h-3 animate-spin text-amber-400" />
                  <span>Cargando IMDb…</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {sagaMates.sagaName
                ? `Incluye entregas de ${sagaMates.sagaName} y recomendaciones en vivo de IMDb por género, reparto y valoración.`
                : variant === 'player'
                ? `Recomendaciones en vivo de IMDb similares a ${item.title}. Toca para ver ficha o usa ▶ para reproducir.`
                : `Recomendaciones en vivo de IMDb por género, reparto y valoración de ${item.title}.`}
            </p>
          </div>
        </div>

        {/* Toggle between horizontal carousel and full responsive grid */}
        <div
          data-tv-row-group="true"
          className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl shrink-0"
        >
          <button
            type="button"
            onClick={() => setViewMode('carousel')}
            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'carousel'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Rows3 className="w-3.5 h-3.5" />
            <span>Carrusel</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              viewMode === 'grid'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Ver todos</span>
          </button>
        </div>
      </div>

      {viewMode === 'carousel' ? (
        <div
          ref={scrollContainerRef}
          data-tv-row-group="true"
          className="flex items-start gap-3.5 overflow-x-auto py-2 px-1 scrollbar-none"
        >
          {mergedItems.map(entry => renderPosterCard(entry, false))}

          {/* Auto-load sentinel & explicit Load More card for TV / Fire Stick */}
          {hasMore && (
            <div ref={sentinelRef} className="w-[126px] sm:w-[146px] shrink-0 flex flex-col">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => fetchSimilarPage(nextOffset, false)}
                className="w-full aspect-[2/3] rounded-xl border border-dashed border-amber-500/40 bg-slate-900/70 hover:bg-slate-800/90 hover:border-amber-400 flex flex-col items-center justify-center gap-2 px-3 text-center transition-colors"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                    <span className="text-xs font-semibold text-amber-300">Cargando más…</span>
                  </>
                ) : (
                  <>
                    <div className="w-10 h-10 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
                      <ChevronRight className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-slate-100">Cargar más</span>
                    <span className="text-[10px] text-slate-400">+{PAGE_SIZE} similares</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3.5">
            {mergedItems.map(entry => renderPosterCard(entry, true))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => fetchSimilarPage(nextOffset, false)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Cargando más títulos similares…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Cargar más títulos similares (+{PAGE_SIZE})</span>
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
