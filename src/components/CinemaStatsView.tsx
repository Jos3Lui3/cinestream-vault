import React, { useMemo } from 'react';
import { BarChart3, Clock, Film, Flame, Star, Tv, Users } from 'lucide-react';
import { CustomList, WatchProgressEntry } from '../../server';
import { MediaItem, normalizeImdbGenreLabel } from '../data/imdbCatalog';
import { WatchHistoryItem } from '../utils/watchHistory';
import { PersonRoleHint } from './PersonProfileModal';

interface CinemaStatsViewProps {
  catalog: MediaItem[];
  watchProgress: Record<string, WatchProgressEntry>;
  watchHistory: WatchHistoryItem[];
  watchedEpisodes?: Record<string, string[]>;
  customLists: CustomList[];
  onSelectMediaDetail?: (item: MediaItem) => void;
  onSelectPerson?: (name: string, role: PersonRoleHint) => void;
}

function parseMinutesFromRuntime(runtime?: string, type?: 'movie' | 'series'): number {
  if (runtime) {
    const h = runtime.match(/(\d+)\s*h/i);
    const m = runtime.match(/(\d+)\s*m/i);
    if (h || m) {
      return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
    }
  }
  return type === 'series' ? 48 : 115;
}

const IGNORED_NAMES = new Set([
  'reparto imdb',
  'reparto oficial imdb',
  'catálogo imdb',
  'imdb',
  'imdb direct',
  'desconocido',
  'n/a'
]);

export const CinemaStatsView: React.FC<CinemaStatsViewProps> = ({
  catalog,
  watchProgress,
  watchHistory,
  watchedEpisodes = {},
  customLists,
  onSelectMediaDetail,
  onSelectPerson
}) => {
  const stats = useMemo(() => {
    const catalogById = new Map<string, MediaItem>();
    for (const item of catalog) catalogById.set(item.imdbId, item);

    // Build unified set of titles the user has interacted with (watched/in-progress)
    const touchedIds = new Set<string>();
    for (const id of Object.keys(watchProgress || {})) touchedIds.add(id);
    for (const h of watchHistory || []) touchedIds.add(h.imdbId);
    for (const [id, eps] of Object.entries(watchedEpisodes || {})) {
      if (eps && eps.length > 0) touchedIds.add(id);
    }

    let totalMinutes = 0;
    let movieCount = 0;
    let seriesCount = 0;
    let episodesCompleted = 0;
    let ratingSum = 0;
    let ratingCount = 0;

    const genreCounts = new Map<string, number>();
    const decadeCounts = new Map<string, number>();
    const personCounts = new Map<string, { count: number; role: PersonRoleHint }>();
    const activeMonths = new Set<string>();

    const countGenres = (genres?: string[]) => {
      for (const raw of genres || []) {
        const clean = normalizeImdbGenreLabel(raw);
        if (!clean || clean === 'Cine IMDb' || clean === 'Película' || clean === 'Serie TV') continue;
        genreCounts.set(clean, (genreCounts.get(clean) || 0) + 1);
      }
    };

    const countYear = (yearStr?: string) => {
      const m = String(yearStr || '').match(/(19|20)\d{2}/);
      if (!m) return;
      const y = Number(m[0]);
      const decade = `${Math.floor(y / 10) * 10}s`;
      decadeCounts.set(decade, (decadeCounts.get(decade) || 0) + 1);
    };

    const countPeople = (raw: string | undefined, role: PersonRoleHint) => {
      if (!raw) return;
      for (const part of raw.split(/[,•·;|/]+/)) {
        const cleaned = part.replace(/\s*\([^)]*\)\s*/g, '').trim();
        if (cleaned.length < 3 || IGNORED_NAMES.has(cleaned.toLowerCase())) continue;
        const existing = personCounts.get(cleaned);
        personCounts.set(cleaned, {
          count: (existing?.count || 0) + 1,
          role: existing?.role || role
        });
      }
    };

    for (const id of touchedIds) {
      const item = catalogById.get(id);
      const prog = watchProgress?.[id];
      const hist = watchHistory?.find(h => h.imdbId === id);
      const epList = watchedEpisodes?.[id] || [];

      const type: 'movie' | 'series' = item?.type || prog?.type || hist?.type || 'movie';
      if (type === 'series') seriesCount += 1;
      else movieCount += 1;

      if (epList.length > 0) {
        episodesCompleted += epList.length;
        totalMinutes += epList.length * parseMinutesFromRuntime(item?.runtime, 'series');
      } else if (prog && prog.elapsedSeconds > 60) {
        totalMinutes += Math.round(prog.elapsedSeconds / 60);
      } else if (hist) {
        totalMinutes += parseMinutesFromRuntime(item?.runtime, type);
      }

      const rating = parseFloat(item?.imdbRating || prog?.imdbRating || hist?.imdbRating || '');
      if (Number.isFinite(rating) && rating > 0) {
        ratingSum += rating;
        ratingCount += 1;
      }

      countGenres(item?.genres || hist?.genres);
      countYear(item?.year || prog?.year || hist?.year);
      if (item) {
        countPeople(item.director, 'director');
        countPeople(item.cast, 'cast');
      }

      const ts = prog?.updatedAt || hist?.viewedAt;
      if (ts) {
        const d = new Date(ts);
        if (Number.isFinite(d.getTime())) {
          activeMonths.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        }
      }
    }

    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const topDecades = Array.from(decadeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    const topPeople = Array.from(personCounts.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 8);

    const savedInListsCount = new Set(customLists.flatMap(l => l.itemIds || [])).size;

    // Top rated watched titles for quick revisit
    const topWatchedItems: MediaItem[] = Array.from(touchedIds)
      .map(id => catalogById.get(id))
      .filter((it): it is MediaItem => Boolean(it))
      .sort((a, b) => (parseFloat(b.imdbRating) || 0) - (parseFloat(a.imdbRating) || 0))
      .slice(0, 4);

    return {
      totalTitles: touchedIds.size,
      totalHours: Math.round((totalMinutes / 60) * 10) / 10,
      movieCount,
      seriesCount,
      episodesCompleted,
      avgRating: ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1) : '—',
      savedInListsCount,
      activeMonthsCount: activeMonths.size,
      topGenres,
      topDecades,
      topPeople,
      topWatchedItems
    };
  }, [catalog, watchProgress, watchHistory, watchedEpisodes, customLists]);

  if (stats.totalTitles === 0) {
    return (
      <div className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-10 text-center flex flex-col items-center gap-3">
        <BarChart3 className="w-10 h-10 text-amber-400/80" />
        <h3 className="font-display text-lg font-bold text-white">
          Tu resumen de cine aún está empezando
        </h3>
        <p className="text-sm text-slate-400 max-w-md leading-relaxed">
          A medida que reproduzcas películas, marques episodios vistos o sincronices tu cuenta de Trakt, aquí verás tus horas totales, géneros favoritos, décadas y actores que más sigues.
        </p>
      </div>
    );
  }

  const maxGenreCount = stats.topGenres[0]?.[1] || 1;
  const maxDecadeCount = stats.topDecades[0]?.[1] || 1;
  const totalSplit = Math.max(1, stats.movieCount + stats.seriesCount);
  const moviePct = Math.round((stats.movieCount / totalSplit) * 100);
  const seriesPct = 100 - moviePct;

  return (
    <div className="flex flex-col gap-6">
      {/* Top 4 KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-4 sm:p-5 flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Tiempo estimado</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {stats.totalHours} h
          </p>
          <p className="text-xs text-slate-500">
            En {stats.totalTitles} {stats.totalTitles === 1 ? 'título' : 'títulos'} vistos
          </p>
        </div>

        <div className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-4 sm:p-5 flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Star className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Tu nota promedio</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-amber-400 tabular-nums">
            {stats.avgRating} / 10
          </p>
          <p className="text-xs text-slate-500">Media IMDb de lo que eliges</p>
        </div>

        <div className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-4 sm:p-5 flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Tv className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Episodios marcados</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {stats.episodesCompleted}
          </p>
          <p className="text-xs text-slate-500">
            En {stats.seriesCount} {stats.seriesCount === 1 ? 'serie' : 'series'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-4 sm:p-5 flex flex-col gap-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Flame className="w-4 h-4 text-amber-400 shrink-0" />
            <span>En tus listas</span>
          </div>
          <p className="font-display text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
            {stats.savedInListsCount}
          </p>
          <p className="text-xs text-slate-500">
            {stats.activeMonthsCount > 0
              ? `Actividad en ${stats.activeMonthsCount} ${
                  stats.activeMonthsCount === 1 ? 'mes' : 'meses'
                }`
              : 'Títulos guardados en tu bóveda'}
          </p>
        </div>
      </div>

      {/* Movies vs Series Balance */}
      <section className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
          <span className="font-semibold text-white flex items-center gap-2">
            <Film className="w-4 h-4 text-amber-400" />
            Películas: <strong className="font-mono tabular-nums">{stats.movieCount}</strong> ({moviePct}%)
          </span>
          <span className="font-semibold text-slate-300 flex items-center gap-2">
            <Tv className="w-4 h-4 text-sky-400" />
            Series: <strong className="font-mono tabular-nums">{stats.seriesCount}</strong> ({seriesPct}%)
          </span>
        </div>
        <div className="w-full h-3 rounded-full bg-slate-900 overflow-hidden flex">
          <div
            className="h-full bg-amber-500 transition-all"
            style={{ width: `${moviePct}%` }}
          />
          <div
            className="h-full bg-sky-500 transition-all"
            style={{ width: `${seriesPct}%` }}
          />
        </div>
      </section>

      {/* Genres & Decades Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {stats.topGenres.length > 0 && (
          <section className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-5 flex flex-col gap-4">
            <h3 className="font-display text-base font-bold text-white">
              Géneros que más ves
            </h3>
            <div className="flex flex-col gap-3">
              {stats.topGenres.map(([genre, count]) => (
                <div key={genre} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200 font-medium">{genre}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {count} {count === 1 ? 'título' : 'títulos'}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{ width: `${Math.max(10, Math.round((count / maxGenreCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {stats.topDecades.length > 0 && (
          <section className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-5 flex flex-col gap-4">
            <h3 className="font-display text-base font-bold text-white">
              Tus décadas favoritas
            </h3>
            <div className="flex flex-col gap-3">
              {stats.topDecades.map(([decade, count]) => (
                <div key={decade} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-200 font-mono font-semibold">{decade}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {count} {count === 1 ? 'título' : 'títulos'}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500/90 rounded-full"
                      style={{ width: `${Math.max(10, Math.round((count / maxDecadeCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Top Directors & Actors + Highest-Rated Revisit */}
      {stats.topPeople.length > 0 && (
        <section className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-5 flex flex-col gap-3.5">
          <div className="flex items-center gap-2 text-white">
            <Users className="w-4 h-4 text-amber-400" />
            <h3 className="font-display text-base font-bold">
              Directores y reparto que más repites
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {stats.topPeople.map(([name, meta]) => (
              <button
                key={name}
                type="button"
                onClick={() => onSelectPerson?.(name, meta.role)}
                className="text-left text-amber-300 hover:text-amber-200 underline decoration-amber-400/40 underline-offset-4 transition-colors py-1"
              >
                {name}{' '}
                <span className="text-xs font-mono tabular-nums text-slate-400 no-underline">
                  ({meta.count})
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {stats.topWatchedItems.length > 0 && onSelectMediaDetail && (
        <section className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-5 flex flex-col gap-3.5">
          <h3 className="font-display text-base font-bold text-white">
            Mejor calificados en tu historial
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {stats.topWatchedItems.map(item => (
              <button
                key={item.imdbId}
                type="button"
                onClick={() => onSelectMediaDetail(item)}
                className="p-3 rounded-xl bg-slate-950/85 hover:bg-slate-900 border border-slate-800 text-left flex flex-col gap-1 transition-colors"
              >
                <p className="text-sm font-bold text-white truncate">{item.title}</p>
                <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-400">
                  <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.year}</span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
