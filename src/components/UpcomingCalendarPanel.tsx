import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Tv
} from 'lucide-react';
import { MediaItem } from '../data/imdbCatalog';
import { CustomList, WatchProgressEntry } from '../../server';

interface FollowedEpisodeRelease {
  imdbId: string;
  showTitle: string;
  status: string;
  season: number;
  episode: number;
  episodeTitle: string;
  airDate: string;
  airStamp?: string;
  isUpcoming: boolean;
  posterUrl: string;
  network?: string;
}

interface AiringAnimeRelease {
  anilistId: number;
  title: string;
  romajiTitle: string;
  episode: number;
  airingAt: number;
  posterUrl: string;
  genres: string[];
  score: string;
}

interface UpcomingCalendarPanelProps {
  catalog: MediaItem[];
  lists: CustomList[];
  watchProgress: Record<string, WatchProgressEntry>;
  onSelectMedia: (item: MediaItem) => void;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number) => void;
  onAddMediaToCatalog: (item: MediaItem) => void;
}

function formatRelativeCountdown(isoOrEpochMs: number): { label: string; isSoon: boolean } {
  const diffMs = isoOrEpochMs - Date.now();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffMs < 0) {
    const absDays = Math.abs(diffDays);
    if (absDays === 0) return { label: 'Emitido hoy', isSoon: true };
    if (absDays === 1) return { label: 'Emitido ayer', isSoon: false };
    return { label: `Hace ${absDays} días`, isSoon: false };
  }
  if (diffHours < 1) return { label: 'En menos de 1h', isSoon: true };
  if (diffHours < 24) return { label: `En ${diffHours}h`, isSoon: true };
  if (diffDays === 1) return { label: 'Mañana', isSoon: true };
  if (diffDays <= 7) return { label: `En ${diffDays} días`, isSoon: true };
  return { label: `En ${diffDays} días`, isSoon: false };
}

function formatReadableDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('es', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export const UpcomingCalendarPanel: React.FC<UpcomingCalendarPanelProps> = ({
  catalog,
  lists,
  watchProgress,
  onSelectMedia,
  onPlayMedia,
  onAddMediaToCatalog
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'series' | 'anime'>('all');
  const [followedReleases, setFollowedReleases] = useState<FollowedEpisodeRelease[]>([]);
  const [animeReleases, setAnimeReleases] = useState<AiringAnimeRelease[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [resolvingAnimeId, setResolvingAnimeId] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  // Collect IMDb IDs of series the user is following (Continuar Viendo + Mis Listas + popular catalog series fallback)
  const trackedSeriesIds = useMemo(() => {
    const ids = new Set<string>();
    const catalogById = new Map(catalog.map(i => [i.imdbId, i]));

    for (const entry of Object.values(watchProgress || {})) {
      if (entry.type === 'series' && /^tt\d+/i.test(entry.imdbId)) {
        ids.add(entry.imdbId);
      }
    }
    for (const list of lists) {
      for (const id of list.itemIds) {
        const item = catalogById.get(id);
        if (item?.type === 'series') {
          ids.add(id);
        }
      }
    }
    // If user hasn't added series yet, check popular catalog series so calendar is still useful right away
    if (ids.size < 4) {
      for (const item of catalog) {
        if (item.type === 'series') {
          ids.add(item.imdbId);
          if (ids.size >= 8) break;
        }
      }
    }
    return Array.from(ids).slice(0, 12);
  }, [catalog, lists, watchProgress]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);

    const fetchCalendar = async () => {
      try {
        const qs = trackedSeriesIds.length > 0 ? `?ids=${encodeURIComponent(trackedSeriesIds.join(','))}` : '';
        const res = await fetch(`/api/calendar/upcoming${qs}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          followedSchedule?: FollowedEpisodeRelease[];
          airingAnimeSchedule?: AiringAnimeRelease[];
        };
        if (active) {
          setFollowedReleases(Array.isArray(data.followedSchedule) ? data.followedSchedule : []);
          setAnimeReleases(Array.isArray(data.airingAnimeSchedule) ? data.airingAnimeSchedule : []);
        }
      } catch {
        // Keep current view cleanly
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void fetchCalendar();
    return () => {
      active = false;
    };
  }, [trackedSeriesIds, refreshTick]);

  const handleOpenSeriesItem = (rel: FollowedEpisodeRelease, autoPlay = false) => {
    const existing = catalog.find(i => i.imdbId === rel.imdbId);
    const media: MediaItem = existing || {
      imdbId: rel.imdbId,
      title: rel.showTitle,
      type: 'series',
      year: rel.airDate.slice(0, 4) || '2025',
      imdbRating: '8.2',
      genres: ['Serie TV'],
      runtime: '50m / ep',
      synopsis: `Episodio T${rel.season}:E${rel.episode} — ${rel.episodeTitle}.`,
      cast: 'Reparto IMDb',
      posterUrl: rel.posterUrl,
      backdropUrl: `https://images.metahub.space/background/medium/${rel.imdbId}/img`,
      accentTone: 'amber'
    };
    onAddMediaToCatalog(media);
    if (autoPlay) {
      onPlayMedia(media, rel.season, rel.episode);
    } else {
      onSelectMedia(media);
    }
  };

  const handleOpenAnimeRelease = async (rel: AiringAnimeRelease) => {
    setResolvingAnimeId(rel.anilistId);
    try {
      const res = await fetch(
        `/api/anime/resolve-imdb?title=${encodeURIComponent(rel.title)}&romaji=${encodeURIComponent(
          rel.romajiTitle
        )}&type=series`
      );
      if (res.ok) {
        const data = (await res.json()) as { imdbId?: string; posterUrl?: string };
        if (data.imdbId) {
          const media: MediaItem = {
            imdbId: data.imdbId,
            title: rel.title,
            originalTitle: rel.romajiTitle,
            type: 'series',
            year: String(new Date(rel.airingAt * 1000).getFullYear()),
            imdbRating: rel.score || '8.1',
            genres: rel.genres.length > 0 ? ['Anime', ...rel.genres.slice(0, 2)] : ['Anime'],
            runtime: '24m / ep',
            synopsis: `Próximo estreno en emisión: Episodio ${rel.episode}.`,
            cast: 'Anime en Emisión',
            posterUrl: rel.posterUrl || data.posterUrl || '',
            backdropUrl: `https://images.metahub.space/background/medium/${data.imdbId}/img`,
            accentTone: 'amber'
          };
          onAddMediaToCatalog(media);
          onSelectMedia(media);
        }
      }
    } catch {
      // Ignore network error
    } finally {
      setResolvingAnimeId(null);
    }
  };

  const showSeriesSection = filterMode === 'all' || filterMode === 'series';
  const showAnimeSection = filterMode === 'all' || filterMode === 'anime';

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar */}
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-amber-400 text-xs font-mono">
            <Calendar className="w-4 h-4" />
            <span>CALENDARIO DE PRÓXIMOS EPISODIOS Y ESTRENOS</span>
          </div>
          <h3 className="font-display text-lg font-bold text-white mt-1">
            Estrenos de tus Series y Anime en Emisión
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Fechas en vivo de los próximos capítulos según tu historial de Continuar Viendo, tus listas y la temporada actual de Anime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs">
            {(
              [
                { id: 'all', label: 'Todo' },
                { id: 'series', label: `Mis Series (${followedReleases.length})` },
                { id: 'anime', label: `Anime (${animeReleases.length})` }
              ] as const
            ).map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg font-medium transition-colors whitespace-nowrap ${
                  filterMode === tab.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setRefreshTick(prev => prev + 1)}
            disabled={isLoading}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
          <p className="text-sm">Consultando calendario en vivo de episodios y estrenos...</p>
        </div>
      ) : (
        <>
          {/* Section 1: Followed IMDb Series */}
          {showSeriesSection && (
            <section className="flex flex-col gap-3.5">
              <div className="flex items-center gap-2 px-1">
                <Tv className="w-4 h-4 text-amber-400" />
                <h4 className="font-display text-base sm:text-lg font-bold text-white">
                  Tus Series Seguidas ({followedReleases.length})
                </h4>
              </div>

              {followedReleases.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {followedReleases.map(rel => {
                    const targetMs = rel.airStamp
                      ? new Date(rel.airStamp).getTime()
                      : new Date(`${rel.airDate}T12:00:00Z`).getTime();
                    const countdown = formatRelativeCountdown(targetMs);
                    return (
                      <div
                        key={`${rel.imdbId}-${rel.season}-${rel.episode}`}
                        className="bg-[#11141E] border border-slate-800/90 hover:border-amber-400/50 rounded-2xl p-4 flex items-center gap-4 transition-colors"
                      >
                        <img
                          src={rel.posterUrl}
                          alt={rel.showTitle}
                          referrerPolicy="no-referrer"
                          className="w-16 aspect-[2/3] rounded-xl object-cover border border-white/10 shrink-0 bg-slate-950"
                        />
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                            <span
                              className={
                                rel.isUpcoming
                                  ? 'text-amber-400 font-bold'
                                  : 'text-emerald-400 font-semibold'
                              }
                            >
                              {rel.isUpcoming ? `Estreno · ${countdown.label}` : `Reciente · ${countdown.label}`}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="text-slate-400">
                              T{rel.season}:E{rel.episode}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenSeriesItem(rel, false)}
                            className="text-left font-display text-sm sm:text-base font-bold text-white hover:text-amber-300 truncate transition-colors"
                          >
                            {rel.showTitle}
                          </button>

                          <p className="text-xs text-slate-300 truncate">
                            {rel.episodeTitle}
                          </p>

                          <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono mt-0.5">
                            <Clock className="w-3 h-3 text-amber-400 shrink-0" />
                            <span className="truncate">
                              {rel.airDate}
                              {rel.network ? ` · ${rel.network}` : ''}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleOpenSeriesItem(rel, !rel.isUpcoming)}
                          className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shrink-0 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{rel.isUpcoming ? 'Ficha' : 'Ver'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 text-center text-xs text-slate-400">
                  No hay episodios nuevos programados esta semana para tus series actuales. Agrega series en emisión a tus listas para rastrearlas aquí.
                </div>
              )}
            </section>
          )}

          {/* Section 2: Live Airing Anime Schedule */}
          {showAnimeSection && (
            <section className="flex flex-col gap-3.5">
              <div className="flex items-center gap-2 px-1">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <h4 className="font-display text-base sm:text-lg font-bold text-white">
                  Próximos Episodios de Anime (Esta Semana · {animeReleases.length})
                </h4>
              </div>

              {animeReleases.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {animeReleases.map(rel => {
                    const airMs = rel.airingAt * 1000;
                    const countdown = formatRelativeCountdown(airMs);
                    const isResolving = resolvingAnimeId === rel.anilistId;
                    return (
                      <button
                        key={`${rel.anilistId}-${rel.episode}`}
                        type="button"
                        disabled={isResolving}
                        onClick={() => void handleOpenAnimeRelease(rel)}
                        className="bg-[#11141E] hover:bg-slate-900 border border-slate-800/90 hover:border-amber-400/60 rounded-2xl p-3.5 flex items-center gap-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                      >
                        <img
                          src={rel.posterUrl}
                          alt={rel.title}
                          referrerPolicy="no-referrer"
                          className="w-14 aspect-[2/3] rounded-xl object-cover border border-white/10 shrink-0 bg-slate-950"
                        />
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                            <span className="text-amber-400 font-bold">{countdown.label}</span>
                            <span aria-hidden="true" className="text-slate-600">
                              ·
                            </span>
                            <span className="text-slate-300">Ep. {rel.episode}</span>
                          </div>
                          <p className="font-display text-sm font-bold text-white line-clamp-1">
                            {rel.title}
                          </p>
                          <p className="text-[11px] text-slate-400 font-mono truncate">
                            {formatReadableDate(airMs)}
                          </p>
                          {isResolving && (
                            <span className="text-[11px] text-amber-300 flex items-center gap-1 mt-0.5">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>Abriendo ficha IMDb...</span>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 text-center text-xs text-slate-400">
                  No se pudieron cargar los horarios de anime en este momento. Pulsa «Actualizar» para reintentar.
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
};
