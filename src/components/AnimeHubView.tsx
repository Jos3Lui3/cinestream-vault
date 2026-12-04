import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  Film,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Settings,
  Tv,
  X
} from 'lucide-react';
import { MediaItem } from '../data/imdbCatalog';
import { WatchProgressEntry } from '../../server';
import { MediaPoster } from './MediaPoster';
import { LongPressCard } from './LongPressCard';

export interface NativeAnimeItem {
  anilistId: number;
  title: string;
  romajiTitle: string;
  nativeTitle?: string;
  type: 'series' | 'movie';
  format: string;
  status: string;
  year: string;
  score: string;
  episodes?: number;
  nextEpisode?: number;
  genres: string[];
  posterUrl: string;
  backdropUrl: string;
  synopsis: string;
  trailerYoutubeId?: string;
}

interface AnimeHubViewProps {
  catalog: MediaItem[];
  activeDomain: string;
  watchProgress: Record<string, WatchProgressEntry>;
  onSelectMedia: (item: MediaItem) => void;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number) => void;
  onAddMediaToCatalog: (item: MediaItem) => void;
  onOpenQuickActions?: (item: MediaItem) => void;
  onOpenImdbSearch: () => void;
}

const ANIME_EXTERNAL_DOMAIN_KEY = 'cinestream_anime_external_domain_v1';
const DEFAULT_ANIME_DOMAIN = 'https://animeav1.com';

const ANIME_GENRE_FILTERS = [
  'Todos',
  'Acción',
  'Fantasía',
  'Aventura',
  'Ciencia Ficción',
  'Comedia',
  'Drama',
  'Romance',
  'Suspense',
  'Deportes'
] as const;

const normalizeTitleKey = (raw: string) =>
  raw
    .toLowerCase()
    .replace(/[:\-–]\s*(season|part|cour|arc)\s*\d+.*$/i, '')
    .replace(/\b(season\s*\d+|part\s*\d+|\d+(st|nd|rd|th)\s+season|final\s+season)\b/gi, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const formatMinutesLabel = (seconds: number) => {
  const mins = Math.max(1, Math.floor(seconds / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m`;
  }
  return `${mins} min`;
};

export const AnimeHubView: React.FC<AnimeHubViewProps> = ({
  catalog,
  activeDomain,
  watchProgress,
  onSelectMedia,
  onPlayMedia,
  onAddMediaToCatalog,
  onOpenQuickActions,
  onOpenImdbSearch
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rowScrollerRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Live AniList Native Catalog state
  const [airingList, setAiringList] = useState<NativeAnimeItem[]>([]);
  const [trendingList, setTrendingList] = useState<NativeAnimeItem[]>([]);
  const [topRatedList, setTopRatedList] = useState<NativeAnimeItem[]>([]);
  const [moviesList, setMoviesList] = useState<NativeAnimeItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<boolean>(false);

  // Live Search & Genre Filter state (with progressive "Cargar más" pagination)
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>('');
  const [selectedGenre, setSelectedGenre] = useState<string>('Todos');
  const [searchResults, setSearchResults] = useState<NativeAnimeItem[]>([]);
  const [searchPage, setSearchPage] = useState<number>(1);
  const [searchHasMore, setSearchHasMore] = useState<boolean>(false);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [isLoadingMoreSearch, setIsLoadingMoreSearch] = useState<boolean>(false);

  // IMDb/El Sitio Resolution state
  const [resolvingId, setResolvingId] = useState<number | null>(null);
  const [resolvingMode, setResolvingMode] = useState<'detail' | 'quick'>('detail');
  const resolvedAnimeCacheRef = useRef<Map<number, MediaItem>>(new Map());
  const [unresolvedFallbackAnime, setUnresolvedFallbackAnime] =
    useState<NativeAnimeItem | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Quiet Backup Domain Settings (synced via E2EE)
  const [externalBaseUrl, setExternalBaseUrl] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ANIME_EXTERNAL_DOMAIN_KEY);
      if (saved && /^https?:\/\//i.test(saved)) return saved.replace(/\/+$/, '');
    } catch {
      // Ignore storage error
    }
    return DEFAULT_ANIME_DOMAIN;
  });
  const [showBackupSettings, setShowBackupSettings] = useState<boolean>(false);
  const [domainDraft, setDomainDraft] = useState<string>(externalBaseUrl);

  // Sync backup domain if updated from another device via E2EE
  useEffect(() => {
    const handleRemoteSync = () => {
      try {
        const saved = localStorage.getItem(ANIME_EXTERNAL_DOMAIN_KEY);
        if (saved && /^https?:\/\//i.test(saved)) {
          setExternalBaseUrl(saved.replace(/\/+$/, ''));
        }
      } catch {
        // Ignore storage error
      }
    };
    window.addEventListener('cinestream:remote-vault-applied', handleRemoteSync);
    return () => window.removeEventListener('cinestream:remote-vault-applied', handleRemoteSync);
  }, []);

  // Load Live Native Anime Catalog
  const fetchNativeCatalog = useCallback(async () => {
    setIsLoadingCatalog(true);
    setCatalogError(false);
    try {
      const res = await fetch('/api/anime/catalog');
      if (res.ok) {
        const data = (await res.json()) as {
          airing?: NativeAnimeItem[];
          trending?: NativeAnimeItem[];
          topRated?: NativeAnimeItem[];
          movies?: NativeAnimeItem[];
          fallback?: boolean;
        };
        setAiringList(Array.isArray(data.airing) ? data.airing : []);
        setTrendingList(Array.isArray(data.trending) ? data.trending : []);
        setTopRatedList(Array.isArray(data.topRated) ? data.topRated : []);
        setMoviesList(Array.isArray(data.movies) ? data.movies : []);
        setCatalogError(Boolean(data.fallback));
      } else {
        setCatalogError(true);
      }
    } catch {
      setCatalogError(true);
    } finally {
      setIsLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void fetchNativeCatalog();
  }, [fetchNativeCatalog]);

  // Execute Live Search / Genre Filter against /api/anime/search (supports progressive pages)
  const runLiveSearch = useCallback(
    async (queryText: string, genre: string, page = 1, append = false) => {
      const q = queryText.trim();
      if (!q && genre === 'Todos') {
        setSearchResults([]);
        setSearchPage(1);
        setSearchHasMore(false);
        setIsSearching(false);
        setIsLoadingMoreSearch(false);
        return;
      }
      if (append) {
        setIsLoadingMoreSearch(true);
      } else {
        setIsSearching(true);
        setSearchPage(1);
      }
      try {
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (genre !== 'Todos') params.set('genre', genre);
        params.set('page', String(page));
        params.set('perPage', '24');
        const res = await fetch(`/api/anime/search?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            items?: NativeAnimeItem[];
            hasMore?: boolean;
          };
          const incoming = Array.isArray(data.items) ? data.items : [];
          if (append) {
            setSearchResults(prev => {
              const seen = new Set(prev.map(a => a.anilistId));
              const uniqueNew = incoming.filter(a => !seen.has(a.anilistId));
              return [...prev, ...uniqueNew];
            });
          } else {
            setSearchResults(incoming);
          }
          setSearchPage(page);
          setSearchHasMore(Boolean(data.hasMore) && incoming.length > 0);
        } else if (!append) {
          setSearchResults([]);
          setSearchHasMore(false);
        }
      } catch {
        if (!append) {
          setSearchResults([]);
          setSearchHasMore(false);
        }
      } finally {
        setIsSearching(false);
        setIsLoadingMoreSearch(false);
      }
    },
    []
  );

  const handleLoadMoreSearch = () => {
    if (isLoadingMoreSearch || !searchHasMore) return;
    void runLiveSearch(activeSearchQuery, selectedGenre, searchPage + 1, true);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchInput.trim();
    setActiveSearchQuery(cleaned);
    void runLiveSearch(cleaned, selectedGenre, 1, false);
  };

  const handleGenreSelect = (genre: string) => {
    setSelectedGenre(genre);
    if (genre === 'Todos' && !activeSearchQuery) {
      setSearchResults([]);
      setSearchHasMore(false);
      return;
    }
    void runLiveSearch(activeSearchQuery, genre, 1, false);
  };

  const handleClearSearchAndFilters = () => {
    setSearchInput('');
    setActiveSearchQuery('');
    setSelectedGenre('Todos');
    setSearchResults([]);
    setSearchPage(1);
    setSearchHasMore(false);
  };

  // Pre-verified IMDb Anime items already in catalog (instant zero-latency open)
  const localCatalogAnime = useMemo(
    () =>
      catalog
        .filter(item => item.genres.includes('Anime'))
        .sort((a, b) => parseFloat(b.imdbRating) - parseFloat(a.imdbRating)),
    [catalog]
  );

  // Continue Watching Anime row (synced across Fire Stick / Android / Desktop via E2EE)
  const continueWatchingAnime = useMemo(() => {
    const animeById = new Map(localCatalogAnime.map(item => [item.imdbId, item]));
    return Object.values(watchProgress || {})
      .filter(entry => animeById.has(entry.imdbId))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map(entry => ({
        entry,
        media: animeById.get(entry.imdbId)!
      }));
  }, [localCatalogAnime, watchProgress]);

  const isNativeApp =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { __CINESTREAM_NATIVE_ANDROID__?: { isNativeApp?: boolean } })
        .__CINESTREAM_NATIVE_ANDROID__?.isNativeApp ||
        window.CineStreamNative?.isNativeApp?.()
    );

  // Featured Rotating Spotlight Carousel (up to 8 trending & airing anime with landscape banners)
  const spotlightItems = useMemo<NativeAnimeItem[]>(() => {
    const seen = new Set<number>();
    const combined: NativeAnimeItem[] = [];
    const pools = [...trendingList, ...airingList, ...topRatedList];
    // Prioritize titles with wide landscape banners first
    for (const a of pools) {
      if (a && a.backdropUrl && a.backdropUrl !== a.posterUrl && !seen.has(a.anilistId)) {
        seen.add(a.anilistId);
        combined.push(a);
        if (combined.length >= 8) break;
      }
    }
    if (combined.length < 6) {
      for (const a of pools) {
        if (a && !seen.has(a.anilistId)) {
          seen.add(a.anilistId);
          combined.push(a);
          if (combined.length >= 8) break;
        }
      }
    }
    return combined;
  }, [trendingList, airingList, topRatedList]);

  const [spotlightIndex, setSpotlightIndex] = useState<number>(0);
  const spotlightManualPauseUntilRef = useRef<number>(0);

  const stepSpotlight = useCallback(
    (delta: number) => {
      if (spotlightItems.length <= 1) return;
      spotlightManualPauseUntilRef.current = Date.now() + 15000;
      setSpotlightIndex(prev => (prev + delta + spotlightItems.length) % spotlightItems.length);
    },
    [spotlightItems.length]
  );

  // Auto-advance Anime Hero Carousel every 9 seconds
  useEffect(() => {
    if (spotlightItems.length <= 1 || unresolvedFallbackAnime) return;
    const timer = setInterval(() => {
      if (Date.now() < spotlightManualPauseUntilRef.current) return;
      setSpotlightIndex(prev => (prev + 1) % spotlightItems.length);
    }, 9000);
    return () => clearInterval(timer);
  }, [spotlightItems.length, unresolvedFallbackAnime]);

  const spotlightAnime =
    spotlightItems[spotlightIndex % Math.max(1, spotlightItems.length)] || null;

  // Resolve any AniList anime into a native IMDb MediaItem (with instant local & memory cache)
  const resolveNativeAnimeItem = useCallback(
    async (
      anime: NativeAnimeItem,
      mode: 'detail' | 'quick'
    ): Promise<MediaItem | null> => {
      if (resolvingId !== null) return null;

      // Step 1: Instant match against already-resolved cache or loaded IMDb catalog
      const cached = resolvedAnimeCacheRef.current.get(anime.anilistId);
      if (cached) {
        return cached;
      }

      const targetKey = normalizeTitleKey(anime.title);
      const romajiKey = normalizeTitleKey(anime.romajiTitle);
      const localMatch = localCatalogAnime.find(item => {
        const itemKey = normalizeTitleKey(item.title);
        const origKey = normalizeTitleKey(item.originalTitle || '');
        return (
          itemKey === targetKey ||
          itemKey === romajiKey ||
          (origKey && (origKey === targetKey || origKey === romajiKey))
        );
      });

      if (localMatch) {
        resolvedAnimeCacheRef.current.set(anime.anilistId, localMatch);
        return localMatch;
      }

      // Step 2: Resolve official IMDb ID on the backend so seasons/episodes, lists & E2EE progress work natively
      setResolvingMode(mode);
      setResolvingId(anime.anilistId);
      try {
        const params = new URLSearchParams({
          title: anime.title,
          romaji: anime.romajiTitle,
          year: anime.year,
          type: anime.type
        });
        const res = await fetch(`/api/anime/resolve-imdb?${params.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            found?: boolean;
            imdbId?: string;
            title?: string;
            type?: 'series' | 'movie';
            year?: string;
            cast?: string;
            imdbPosterUrl?: string;
          };

          if (data.found && data.imdbId) {
            const newItem: MediaItem = {
              imdbId: data.imdbId,
              title: anime.title,
              originalTitle: anime.romajiTitle !== anime.title ? anime.romajiTitle : undefined,
              type: data.type || anime.type,
              year: data.year || anime.year,
              imdbRating: anime.score,
              genres: anime.genres.includes('Anime') ? anime.genres : ['Anime', ...anime.genres],
              runtime:
                (data.type || anime.type) === 'movie'
                  ? '1h 50m'
                  : anime.episodes
                  ? `${anime.episodes} eps · 24m`
                  : '24m / ep',
              synopsis: anime.synopsis,
              cast: data.cast || 'Reparto de Voz Japonés',
              posterUrl: anime.posterUrl || data.imdbPosterUrl || '',
              backdropUrl: anime.backdropUrl || anime.posterUrl || '',
              trailerYoutubeId: anime.trailerYoutubeId,
              accentTone: 'amber'
            };
            resolvedAnimeCacheRef.current.set(anime.anilistId, newItem);
            onAddMediaToCatalog(newItem);
            setResolvingId(null);
            return newItem;
          }
        }
      } catch {
        // Fall through to clean fallback drawer
      }

      setResolvingId(null);
      setUnresolvedFallbackAnime(anime);
      return null;
    },
    [localCatalogAnime, onAddMediaToCatalog, resolvingId]
  );

  // Open any AniList anime directly in La App's native Detail + El Sitio Player
  const handleOpenNativeAnime = useCallback(
    async (anime: NativeAnimeItem) => {
      const resolved = await resolveNativeAnimeItem(anime, 'detail');
      if (resolved) {
        onSelectMedia(resolved);
      }
    },
    [onSelectMedia, resolveNativeAnimeItem]
  );

  // Open Quick Actions Sheet (Play, Ver Ficha, Enviar a TV, Guardar en Listas) on Long-Press
  const handleQuickActionNativeAnime = useCallback(
    async (anime: NativeAnimeItem) => {
      if (!onOpenQuickActions) return;
      const resolved = await resolveNativeAnimeItem(anime, 'quick');
      if (resolved) {
        onOpenQuickActions(resolved);
      }
    },
    [onOpenQuickActions, resolveNativeAnimeItem]
  );

  // Close fallback modal cleanly on Escape/Backspace (all other D-pad movement is handled by global useTvDpadNavigation)
  useEffect(() => {
    if (!unresolvedFallbackAnime) return;
    const handleFallbackEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        setUnresolvedFallbackAnime(null);
      }
    };
    window.addEventListener('keydown', handleFallbackEsc);
    return () => window.removeEventListener('keydown', handleFallbackEsc);
  }, [unresolvedFallbackAnime]);

  const scrollRow = (rowKey: string, direction: 'left' | 'right') => {
    const el = rowScrollerRefs.current[rowKey];
    if (!el) return;
    const distance = Math.max(320, el.clientWidth * 0.78);
    el.scrollBy({
      left: direction === 'right' ? distance : -distance,
      behavior: 'smooth'
    });
  };

  const handleSaveExternalDomain = (e: React.FormEvent) => {
    e.preventDefault();
    let cleaned = domainDraft.trim().replace(/\/+$/, '');
    if (!cleaned) return;
    if (!/^https?:\/\//i.test(cleaned)) {
      cleaned = `https://${cleaned}`;
    }
    setExternalBaseUrl(cleaned);
    try {
      localStorage.setItem(ANIME_EXTERNAL_DOMAIN_KEY, cleaned);
      window.dispatchEvent(new CustomEvent('cinestream:local-vault-updated'));
    } catch {
      // Ignore storage error
    }
    setShowBackupSettings(false);
  };

  const buildFirefoxIntent = (url: string) =>
    url.startsWith('https://')
      ? `intent://${url.replace(/^https:\/\//, '')}#Intent;scheme=https;package=org.mozilla.firefox;end`
      : url;

  const isFilteredView = Boolean(activeSearchQuery || selectedGenre !== 'Todos');

  // Reusable Native AniList Swimlane Row (TV D-Pad focusable + smooth scroll arrows)
  const renderAnimeSwimlane = (
    rowKey: string,
    rowIndex: number,
    title: string,
    subtitle: string,
    items: NativeAnimeItem[]
  ) => {
    if (items.length === 0) return null;

    return (
      <section data-tv-row-section="true" className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-4 px-1">
          <div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
              {title}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-tv-skip-focus="true"
              onClick={() => scrollRow(rowKey, 'left')}
              aria-label={`Desplazar ${title} a la izquierda`}
              className="w-9 h-9 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-tv-skip-focus="true"
              onClick={() => scrollRow(rowKey, 'right')}
              aria-label={`Desplazar ${title} a la derecha`}
              className="w-9 h-9 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          ref={el => {
            rowScrollerRefs.current[rowKey] = el;
          }}
          data-tv-row-group="true"
          className="flex items-start gap-4 overflow-x-auto py-3 px-2 scrollbar-none"
        >
          {items.map(anime => {
            const isResolvingThis = resolvingId === anime.anilistId;
            const imgBroken = Boolean(brokenImages[anime.posterUrl]);
            const epText = anime.nextEpisode
              ? `Ep. ${anime.nextEpisode}`
              : anime.type === 'movie'
              ? 'Película'
              : anime.episodes
              ? `${anime.episodes} eps`
              : 'Serie';

            return (
              <LongPressCard
                key={`${rowKey}-${anime.anilistId}`}
                ariaLabel={`${anime.title} — mantén presionado para agregar a listas o enviar a tu TV`}
                onClick={() => void handleOpenNativeAnime(anime)}
                onLongPress={() => void handleQuickActionNativeAnime(anime)}
                className="group w-[150px] sm:w-[178px] shrink-0 text-left flex flex-col rounded-2xl p-1 -m-1 transition-transform duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:scale-[1.04] focus-visible:z-10"
              >
                <div className="w-full aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 group-focus-visible:border-amber-400 bg-[#121622] shadow-lg relative">
                  {anime.posterUrl && !imgBroken ? (
                    <img
                      src={anime.posterUrl}
                      alt={anime.title}
                      loading="lazy"
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages(prev => ({ ...prev, [anime.posterUrl]: true }))
                      }
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-slate-900 to-slate-950">
                      {anime.type === 'movie' ? (
                        <Film className="w-8 h-8 text-amber-400/70 mb-2" />
                      ) : (
                        <Tv className="w-8 h-8 text-amber-400/70 mb-2" />
                      )}
                      <span className="text-xs font-semibold text-slate-200 line-clamp-3">
                        {anime.title}
                      </span>
                    </div>
                  )}

                  {/* Measured bottom scrim for legibility on poster */}
                  <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />

                  <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-100">
                    <span className="text-amber-300 font-semibold">★ {anime.score}</span>
                    <span className="text-slate-200/90 truncate ml-2">{epText}</span>
                  </div>

                  {isResolvingThis && (
                    <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 p-3 text-center">
                      <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                      <span className="text-[11px] font-medium text-white">
                        {resolvingMode === 'quick' ? 'Abriendo opciones...' : 'Abriendo en El Sitio...'}
                      </span>
                    </div>
                  )}
                </div>

                <p className="font-sans text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 w-full mt-2.5 group-hover:text-amber-300 group-focus-visible:text-amber-300 transition-colors">
                  {anime.title}
                </p>
                <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                  <span>{anime.year}</span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">
                    {anime.genres.find(g => g !== 'Anime') || (anime.type === 'movie' ? 'Película' : 'Serie')}
                  </span>
                </div>
              </LongPressCard>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div ref={containerRef} className="flex flex-col gap-8">
      {/* HERO SPOTLIGHT BANNER (TV-Ready Focal Anchor) */}
      {spotlightAnime && !isFilteredView && (
        <section
          data-tv-row-section="true"
          className="relative w-full min-h-[340px] sm:min-h-[410px] rounded-3xl overflow-hidden border border-white/10 bg-[#0D1017] flex items-end shadow-2xl"
        >
          {spotlightAnime.backdropUrl && !brokenImages[spotlightAnime.backdropUrl] ? (
            <img
              src={spotlightAnime.backdropUrl}
              alt={spotlightAnime.title}
              referrerPolicy="no-referrer"
              onError={() =>
                setBrokenImages(prev => ({ ...prev, [spotlightAnime.backdropUrl]: true }))
              }
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          ) : null}

          {/* Measured directional contrast scrims */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#07080C] via-[#07080C]/80 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07080C] via-[#07080C]/35 to-transparent" />

          <div className="relative z-10 p-6 sm:p-9 max-w-2xl flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-amber-400">
              <span>Destacado Anime</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span>{spotlightAnime.year}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-semibold">★ {spotlightAnime.score}</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-slate-300">
                {spotlightAnime.status === 'RELEASING'
                  ? spotlightAnime.nextEpisode
                    ? `En emisión · Episodio ${spotlightAnime.nextEpisode}`
                    : 'En emisión'
                  : spotlightAnime.type === 'movie'
                  ? 'Película'
                  : spotlightAnime.episodes
                  ? `${spotlightAnime.episodes} episodios`
                  : 'Serie Anime'}
              </span>
            </div>

            <h2 className="font-display text-2xl sm:text-4xl font-bold text-white tracking-tight leading-tight text-balance">
              {spotlightAnime.title}
            </h2>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed line-clamp-3">
              {spotlightAnime.synopsis}
            </p>

            <div data-tv-row-group="true" className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={() => void handleOpenNativeAnime(spotlightAnime)}
                disabled={resolvingId === spotlightAnime.anilistId}
                className="min-h-[48px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center gap-2.5 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white focus-visible:scale-[1.03]"
              >
                {resolvingId === spotlightAnime.anilistId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                <span>Ver Capítulos en El Sitio</span>
              </button>

              {spotlightItems.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => stepSpotlight(-1)}
                    aria-label="Anime destacado anterior"
                    className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                  >
                    <ChevronLeft className="w-4 h-4 text-amber-400" />
                    <span>Anterior</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stepSpotlight(1)}
                    aria-label="Siguiente anime destacado"
                    className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-sm flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                  >
                    <span>Siguiente</span>
                    <ChevronRight className="w-4 h-4 text-amber-400" />
                  </button>
                </>
              )}
            </div>

            {spotlightItems.length > 1 && (
              <div className="flex items-center gap-1.5 pt-1" aria-hidden="true">
                {spotlightItems.map((item, idx) => {
                  const isCurrent =
                    idx === spotlightIndex % Math.max(1, spotlightItems.length);
                  return (
                    <span
                      key={item.anilistId}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        isCurrent ? 'w-7 bg-amber-400' : 'w-2 bg-white/25'
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* SEARCH BAR & TV-FRIENDLY GENRE FILTER BAR */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
              Anime Nativo en La App
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Catálogo completo sin ventanas externas · Reproduce en {activeDomain} y guarda capítulo y minuto en todos tus dispositivos.
            </p>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            data-tv-row-group="true"
            className="flex items-center gap-2 w-full md:w-auto md:min-w-[380px]"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Buscar anime (ej: Solo Leveling, Dandadan, One Piece)..."
                className="w-full min-h-[46px] pl-10 pr-9 py-2 bg-[#11141E] border border-slate-800 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/40"
              />
              {(searchInput || activeSearchQuery) && (
                <button
                  type="button"
                  onClick={handleClearSearchAndFilters}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="min-h-[46px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
            >
              Buscar
            </button>
          </form>
        </div>

        {/* Interactive Genre Tabs (Single-line buttons, 44px TV/Touch targets) */}
        <div
          data-tv-row-group="true"
          className="flex items-center gap-2 overflow-x-auto py-2 px-1 scrollbar-none"
        >
          {ANIME_GENRE_FILTERS.map(genre => {
            const isActive = selectedGenre === genre;
            return (
              <button
                key={genre}
                type="button"
                onClick={() => handleGenreSelect(genre)}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                  isActive
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#11141E] hover:bg-slate-900 text-slate-300 border border-slate-800'
                }`}
              >
                {genre}
              </button>
            );
          })}
        </div>
      </section>

      {/* SEARCH / GENRE RESULTS GRID */}
      {isFilteredView ? (
        <section className="flex flex-col gap-4">
          <div
            data-tv-row-group="true"
            className="flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-white">
                {activeSearchQuery
                  ? `Resultados para "${activeSearchQuery}"`
                  : `Género: ${selectedGenre}`}
                {!isSearching && (
                  <span className="text-slate-400 font-mono text-sm ml-2 tabular-nums">
                    ({searchResults.length})
                  </span>
                )}
              </h3>
            </div>
            <button
              type="button"
              onClick={handleClearSearchAndFilters}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
            >
              Volver al Catálogo Anime
            </button>
          </div>

          {isSearching ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-5">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="flex flex-col gap-2 animate-pulse">
                  <div className="aspect-[2/3] rounded-2xl bg-slate-900 border border-slate-800" />
                  <div className="h-4 w-3/4 rounded bg-slate-900" />
                  <div className="h-3 w-1/2 rounded bg-slate-900" />
                </div>
              ))}
            </div>
          ) : searchResults.length > 0 ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-5">
              {searchResults.map(anime => {
                const isResolvingThis = resolvingId === anime.anilistId;
                const imgBroken = Boolean(brokenImages[anime.posterUrl]);
                return (
                  <LongPressCard
                    key={anime.anilistId}
                    ariaLabel={`${anime.title} — mantén presionado para agregar a listas o enviar a tu TV`}
                    onClick={() => void handleOpenNativeAnime(anime)}
                    onLongPress={() => void handleQuickActionNativeAnime(anime)}
                    className="group text-left flex flex-col rounded-2xl p-1 -m-1 transition-transform duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:scale-[1.04] focus-visible:z-10"
                  >
                    <div className="w-full aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 bg-[#121622] shadow-lg relative">
                      {anime.posterUrl && !imgBroken ? (
                        <img
                          src={anime.posterUrl}
                          alt={anime.title}
                          loading="lazy"
                          draggable={false}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages(prev => ({ ...prev, [anime.posterUrl]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-3 text-center text-xs text-slate-300">
                          {anime.title}
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/90 to-transparent pointer-events-none" />
                      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-100">
                        <span className="text-amber-300 font-semibold">★ {anime.score}</span>
                        <span>{anime.year}</span>
                      </div>
                      {isResolvingThis && (
                        <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center gap-2 p-2 text-center">
                          <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                          <span className="text-[11px] text-white font-medium">
                            {resolvingMode === 'quick' ? 'Opciones...' : 'Conectando...'}
                          </span>
                        </div>
                      )}
                    </div>
                    <p className="font-sans text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 mt-2 group-hover:text-amber-300">
                      {anime.title}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                      <span>{anime.type === 'movie' ? 'Película' : 'Serie'}</span>
                      {anime.episodes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{anime.episodes} eps</span>
                        </>
                      )}
                    </div>
                  </LongPressCard>
                );
              })}
            </div>
            {searchHasMore && (
              <div data-tv-row-group="true" className="flex justify-center pt-4 pb-2">
                <button
                  type="button"
                  onClick={handleLoadMoreSearch}
                  disabled={isLoadingMoreSearch}
                  className="min-h-[46px] px-7 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-extrabold text-sm flex items-center gap-2 shadow-lg transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
                >
                  {isLoadingMoreSearch ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Cargando más anime...</span>
                    </>
                  ) : (
                    <span>Cargar más títulos</span>
                  )}
                </button>
              </div>
            )}
            </>
          ) : (
            <div className="p-8 rounded-2xl bg-[#11141E] border border-slate-800 text-center flex flex-col items-center gap-3">
              <p className="text-sm text-slate-300">
                No encontramos resultados nativos para "{activeSearchQuery || selectedGenre}".
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenImdbSearch}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-2"
                >
                  <Search className="w-4 h-4" />
                  <span>Buscar directamente en IMDb</span>
                </button>
                {activeSearchQuery && !isNativeApp && (
                  <a
                    href={buildFirefoxIntent(
                      `${externalBaseUrl}/catalogo?search=${encodeURIComponent(activeSearchQuery)}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-semibold text-xs flex items-center gap-2"
                  >
                    <span>Buscar en Respaldo Externo</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}
        </section>
      ) : (
        /* NATIVE HORIZONTAL SWIMLANES (Crunchyroll / Fire TV Style) */
        <div className="flex flex-col gap-9">
          {/* ROW A: CONTINUE WATCHING ANIME (Synced Episode & Minute) */}
          {continueWatchingAnime.length > 0 && (
            <section data-tv-row-section="true" className="flex flex-col gap-3">
              <div className="flex items-end justify-between px-1">
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                    Continuar Viendo Anime
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Retoma exactamente el capítulo y minuto guardado en tu bóveda cifrada.
                  </p>
                </div>
              </div>

              <div
                data-tv-row-group="true"
                className="flex items-start gap-4 overflow-x-auto py-3 px-2 scrollbar-none"
              >
                {continueWatchingAnime.map(({ entry, media }) => (
                  <LongPressCard
                    key={`cw-anime-${entry.imdbId}`}
                    tvImdbId={entry.imdbId}
                    ariaLabel={`${media.title} — mantén presionado para opciones`}
                    onClick={() => onPlayMedia(media, entry.season, entry.episode)}
                    onLongPress={() => onOpenQuickActions?.(media)}
                    className="group w-[260px] sm:w-[300px] shrink-0 text-left rounded-2xl overflow-hidden bg-[#11141E] border border-slate-800 hover:border-amber-400/70 transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:scale-[1.03] focus-visible:z-10"
                  >
                    <div className="relative aspect-video bg-slate-950 overflow-hidden">
                      <img
                        src={media.backdropUrl || media.posterUrl}
                        alt={media.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="w-11 h-11 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-lg transition-transform group-hover:scale-110">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                      </div>
                      <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between text-xs font-mono tabular-nums text-white">
                        <span>
                          {entry.type === 'series' && entry.season && entry.episode
                            ? `T${entry.season}:E${entry.episode}`
                            : 'Película'}
                        </span>
                        <span className="flex items-center gap-1 text-amber-300">
                          <Clock className="w-3 h-3" />
                          {formatMinutesLabel(entry.elapsedSeconds)}
                        </span>
                      </div>
                      <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
                        <div
                          className="h-full bg-amber-500"
                          style={{ width: `${Math.min(100, Math.max(4, entry.progressPercent))}%` }}
                        />
                      </div>
                    </div>
                    <div className="p-3.5">
                      <p className="text-sm font-semibold text-white truncate group-hover:text-amber-300">
                        {media.title}
                      </p>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {entry.episodeTitle || entry.deviceLabel}
                      </p>
                    </div>
                  </LongPressCard>
                ))}
              </div>
            </section>
          )}

          {/* LOADING SKELETON FOR LIVE CATALOG */}
          {isLoadingCatalog ? (
            <div className="flex flex-col gap-6">
              {['En Emisión Ahora', 'Tendencias Anime'].map(label => (
                <div key={label} className="flex flex-col gap-3">
                  <h3 className="font-display text-lg font-bold text-white px-1">{label}</h3>
                  <div className="flex gap-4 overflow-hidden px-1">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div
                        key={i}
                        className="w-[150px] sm:w-[178px] shrink-0 flex flex-col gap-2 animate-pulse"
                      >
                        <div className="aspect-[2/3] rounded-2xl bg-slate-900 border border-slate-800" />
                        <div className="h-4 w-3/4 rounded bg-slate-900" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <>
              {catalogError && airingList.length === 0 && (
                <div className="p-4 rounded-2xl bg-[#11141E] border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs sm:text-sm text-slate-300">
                    El catálogo en vivo tardó en responder. Puedes ver los animes ya guardados en El Sitio o reintentar.
                  </p>
                  <button
                    type="button"
                    onClick={() => void fetchNativeCatalog()}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reintentar</span>
                  </button>
                </div>
              )}

              {/* ROW B: CURRENTLY AIRING */}
              {renderAnimeSwimlane(
                'airing',
                3,
                'En Emisión Ahora',
                'Estrenos semanales y temporadas activas listas para abrir en El Sitio',
                airingList
              )}

              {/* ROW C: TRENDING ANIME */}
              {renderAnimeSwimlane(
                'trending',
                4,
                'Tendencias Anime',
                'Lo más visto y comentado esta semana',
                trendingList
              )}
            </>
          )}

          {/* ROW D: INSTANT PRE-VERIFIED IMDb / EL SITIO ANIME (Always available even offline) */}
          {localCatalogAnime.length > 0 && (
            <section data-tv-row-section="true" className="flex flex-col gap-3">
              <div className="flex items-end justify-between gap-4 px-1">
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                    Acceso Instantáneo en El Sitio ({localCatalogAnime.length})
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Clásicos y favoritos ya enlazados con todas sus temporadas, galería y tráiler IMDb.
                  </p>
                </div>
                <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-tv-skip-focus="true"
                    onClick={() => scrollRow('local-imdb', 'left')}
                    aria-label="Desplazar acceso instantáneo a la izquierda"
                    className="w-9 h-9 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center justify-center"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-tv-skip-focus="true"
                    onClick={() => scrollRow('local-imdb', 'right')}
                    aria-label="Desplazar acceso instantáneo a la derecha"
                    className="w-9 h-9 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 flex items-center justify-center"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div
                ref={el => {
                  rowScrollerRefs.current['local-imdb'] = el;
                }}
                data-tv-row-group="true"
                className="flex items-start gap-4 overflow-x-auto py-3 px-2 scrollbar-none scroll-smooth"
              >
                {localCatalogAnime.map(item => (
                  <LongPressCard
                    key={`local-${item.imdbId}`}
                    tvImdbId={item.imdbId}
                    ariaLabel={`${item.title} — mantén presionado para opciones`}
                    onClick={() => onSelectMedia(item)}
                    onLongPress={() => onOpenQuickActions?.(item)}
                    className="group w-[150px] sm:w-[178px] shrink-0 text-left flex flex-col rounded-2xl p-1 -m-1 transition-transform duration-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 focus-visible:scale-[1.04] focus-visible:z-10"
                  >
                    <div className="w-full rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 group-focus-visible:border-amber-400 shadow-lg">
                      <MediaPoster
                        item={item}
                        aspectClass="aspect-[2/3]"
                        showTvBadge={item.type === 'series'}
                        hideBottomScrim
                      />
                    </div>
                    <p className="font-sans text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 w-full mt-2.5 group-hover:text-amber-300 group-focus-visible:text-amber-300">
                      {item.title}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                      <span>{item.year.slice(0, 4)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.type === 'series' ? 'Serie' : 'Película'}</span>
                    </div>
                  </LongPressCard>
                ))}
              </div>
            </section>
          )}

          {/* ROW E: TOP RATED ALL-TIME */}
          {renderAnimeSwimlane(
            'top-rated',
            6,
            'Mejor Valorados de la Historia',
            'Obras maestras con las puntuaciones más altas de la comunidad',
            topRatedList
          )}

          {/* ROW F: ANIME MOVIES */}
          {renderAnimeSwimlane(
            'movies',
            7,
            'Películas de Anime',
            'Largometrajes animados para ver completos en pantalla grande',
            moviesList
          )}
        </div>
      )}

      {/* QUIET DISCREET BACKUP DOMAIN FOOTER (Web browsers only; hidden inside Native APK) */}
      {!isNativeApp && (
      <section className="pt-4 border-t border-slate-800/70 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <p>
            ¿Un anime muy específico no aparece en El Sitio? Tu enlace externo de respaldo actual es{' '}
            <span className="font-mono text-slate-200">{externalBaseUrl}</span>.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setDomainDraft(externalBaseUrl);
                setShowBackupSettings(prev => !prev);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-medium flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <Settings className="w-3.5 h-3.5 text-amber-400" />
              <span>Cambiar dominio respaldo</span>
            </button>
            <a
              href={buildFirefoxIntent(externalBaseUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-amber-300 font-medium flex items-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
            >
              <span>Abrir en Firefox</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        {showBackupSettings && (
          <form
            onSubmit={handleSaveExternalDomain}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-3 rounded-xl bg-[#11141E] border border-slate-800 max-w-2xl"
          >
            <Edit3 className="w-4 h-4 text-amber-400 hidden sm:block shrink-0 ml-1" />
            <input
              type="text"
              value={domainDraft}
              onChange={e => setDomainDraft(e.target.value)}
              placeholder="https://animeav1.com"
              className="flex-1 min-h-[42px] px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white font-mono"
            />
            <button
              type="submit"
              className="min-h-[42px] px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Guardar</span>
            </button>
          </form>
        )}
      </section>
      )}

      {/* RARE-TITLE FALLBACK MODAL (Shown ONLY when an obscure anime has no IMDb ID at all) */}
      {unresolvedFallbackAnime && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg rounded-2xl bg-[#11141E] border border-slate-800 overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-slate-800 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-amber-400">No enlazado en IMDb todavía</p>
                <h3 className="font-display text-lg font-bold text-white mt-0.5">
                  {unresolvedFallbackAnime.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUnresolvedFallbackAnime(null)}
                aria-label="Cerrar"
                className="p-2 rounded-xl bg-slate-900 text-slate-300 hover:text-white border border-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <div className="flex gap-4">
                {unresolvedFallbackAnime.posterUrl && (
                  <img
                    src={unresolvedFallbackAnime.posterUrl}
                    alt={unresolvedFallbackAnime.title}
                    referrerPolicy="no-referrer"
                    className="w-24 aspect-[2/3] rounded-xl object-cover shrink-0 border border-white/10"
                  />
                )}
                <div className="flex flex-col gap-2 min-w-0">
                  <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-400">
                    <span>{unresolvedFallbackAnime.year}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-400 font-semibold">
                      ★ {unresolvedFallbackAnime.score}
                    </span>
                    {unresolvedFallbackAnime.episodes && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{unresolvedFallbackAnime.episodes} eps</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed line-clamp-5">
                    {unresolvedFallbackAnime.synopsis}
                  </p>
                </div>
              </div>

              <p className="text-xs text-slate-400">
                No encontramos una ficha directa en IMDb para este título. Puedes buscarlo manualmente en IMDb o abrirlo en tu fuente externa de respaldo ({externalBaseUrl}).
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {!isNativeApp && (
                  <a
                    href={buildFirefoxIntent(
                      `${externalBaseUrl}/catalogo?search=${encodeURIComponent(
                        unresolvedFallbackAnime.title
                      )}`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
                  >
                    <span>Abrir en Respaldo / Firefox</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setUnresolvedFallbackAnime(null);
                    onOpenImdbSearch();
                  }}
                  className={`${
                    isNativeApp ? 'flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold' : 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold'
                  } min-h-[44px] px-4 py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400`}
                >
                  <Search className={`w-3.5 h-3.5 ${isNativeApp ? 'text-slate-950' : 'text-amber-400'}`} />
                  <span>Buscar en IMDb</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
