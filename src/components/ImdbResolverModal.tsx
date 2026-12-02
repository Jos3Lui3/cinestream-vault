import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Info,
  Loader2,
  Play,
  Plus,
  Search,
  Star,
  Tv,
  X
} from 'lucide-react';
import { extractImdbIdFromInput, MediaItem } from '../data/imdbCatalog';
import { MediaPoster } from './MediaPoster';

interface ImdbResolverModalProps {
  activeDomain: string;
  onClose: () => void;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number) => void;
  onSelectDetailMedia?: (item: MediaItem) => void;
  onAddMediaToCatalog: (item: MediaItem) => void;
}

export const ImdbResolverModal: React.FC<ImdbResolverModalProps> = ({
  activeDomain,
  onClose,
  onPlayMedia,
  onSelectDetailMedia,
  onAddMediaToCatalog
}) => {
  const [rawInput, setRawInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<MediaItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detectedImdbId = extractImdbIdFromInput(rawInput);

  // Automatic live search as user types (debounced 350ms)
  useEffect(() => {
    const query = rawInput.trim();
    if (!query || query.length < 2 || extractImdbIdFromInput(query)) {
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      setErrorMsg(null);
      try {
        const res = await fetch(`/api/imdb/search?q=${encodeURIComponent(query)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.results)) {
            const mapped: MediaItem[] = data.results.map((r: MediaItem, idx: number) => ({
              ...r,
              accentTone: (['amber', 'teal', 'crimson', 'indigo', 'emerald'] as const)[idx % 5]
            }));
            setSearchResults(mapped);
          }
        }
      } catch {
        // Ignore live search error
      } finally {
        setIsSearching(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [rawInput]);

  // Hydrate full metadata (poster, backdrop, synopsis, episodes) for a selected item
  const hydrateFullMediaItem = async (baseItem: MediaItem): Promise<MediaItem> => {
    try {
      const res = await fetch(`/api/imdb/meta/${baseItem.type}/${baseItem.imdbId}`);
      if (res.ok) {
        const data = await res.json();
        if (data.meta) {
          return {
            ...baseItem,
            title: data.meta.title || baseItem.title,
            year: data.meta.year || baseItem.year,
            imdbRating: data.meta.imdbRating || baseItem.imdbRating,
            genres: data.meta.genres || baseItem.genres,
            runtime: data.meta.runtime || baseItem.runtime,
            synopsis: data.meta.synopsis || baseItem.synopsis,
            director: data.meta.director || baseItem.director,
            cast: data.meta.cast || baseItem.cast,
            posterUrl: data.meta.posterUrl || baseItem.posterUrl,
            backdropUrl: data.meta.backdropUrl || baseItem.backdropUrl || baseItem.posterUrl,
            seasons: data.meta.seasons
          };
        }
      }
    } catch {
      // Return base item if hydration fails
    }
    return baseItem;
  };

  const handleSearchOrResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const query = rawInput.trim();
    if (!query) {
      setErrorMsg(
        'Escribe el nombre de una película o serie (ej. Lost, Dune, Breaking Bad) o pega un código IMDb.'
      );
      return;
    }

    setIsSearching(true);
    try {
      if (detectedImdbId) {
        // Try movie first, then series if movie doesn't match
        const metaRes = await fetch(`/api/imdb/meta/movie/${detectedImdbId}`);
        if (metaRes.ok) {
          const data = await metaRes.json();
          if (data.meta) {
            const resolvedItem: MediaItem = {
              imdbId: data.meta.imdbId,
              title: data.meta.title,
              type: 'movie',
              year: data.meta.year || '2024',
              imdbRating: data.meta.imdbRating || '8.2',
              genres: data.meta.genres || ['Película'],
              runtime: data.meta.runtime || '2h 15m',
              synopsis: data.meta.synopsis,
              director: data.meta.director,
              cast: data.meta.cast || 'Reparto oficial IMDb',
              posterUrl: data.meta.posterUrl || '',
              backdropUrl: data.meta.backdropUrl || '',
              accentTone: 'amber',
              seasons: data.meta.seasons
            };
            onAddMediaToCatalog(resolvedItem);
            setSearchResults([resolvedItem]);
            setIsSearching(false);
            return;
          }
        }
      }

      const searchRes = await fetch(`/api/imdb/search?q=${encodeURIComponent(query)}`);
      const searchData = await searchRes.json();

      if (Array.isArray(searchData.results) && searchData.results.length > 0) {
        const mapped: MediaItem[] = searchData.results.map((r: MediaItem, idx: number) => ({
          ...r,
          accentTone: (['amber', 'teal', 'crimson', 'indigo', 'emerald'] as const)[idx % 5]
        }));
        setSearchResults(mapped);
        // On Fire TV, move focus directly out of the text box into the first result so user can pick immediately!
        if (document.querySelector('[data-tv-mode="true"]')) {
          (document.activeElement as HTMLElement | null)?.blur?.();
          window.CineStreamNative?.hideKeyboard?.();
          requestAnimationFrame(() => {
            const firstResultBtn = document.querySelector<HTMLElement>('[data-imdb-first-result="true"]');
            firstResultBtn?.focus();
            firstResultBtn?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }
      } else {
        setErrorMsg(
          'No se encontraron resultados para esa búsqueda. Prueba con otro título o código ttXXXXXXX.'
        );
      }
    } catch {
      setErrorMsg('No se pudo conectar con el buscador de IMDb. Intenta nuevamente.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleOpenFullDetail = async (item: MediaItem) => {
    setLoadingId(`detail-${item.imdbId}`);
    const fullItem = await hydrateFullMediaItem(item);
    onAddMediaToCatalog(fullItem);
    setLoadingId(null);
    if (onSelectDetailMedia) {
      onSelectDetailMedia(fullItem);
    } else {
      onPlayMedia(fullItem, 1, 1);
    }
  };

  const handleDirectPlay = async (item: MediaItem) => {
    setLoadingId(`play-${item.imdbId}`);
    const fullItem = await hydrateFullMediaItem(item);
    onAddMediaToCatalog(fullItem);
    setLoadingId(null);
    onPlayMedia(fullItem, 1, 1);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscador Oficial IMDb"
      className="fixed inset-0 z-50 bg-[#07080C]/95 backdrop-blur-md flex flex-col overflow-y-auto"
    >
      {/* Sticky Top Header Bar with Clear "Volver Atrás" Button */}
      <div className="sticky top-0 z-30 bg-[#0B0D14]/95 backdrop-blur-md border-b border-slate-800/90 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>Volver Atrás</span>
        </button>

        <h2 className="font-display text-sm sm:text-lg font-bold text-white truncate">
          Buscador Oficial IMDb y Enlaces Directos
        </h2>

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar buscador"
          className="min-h-[44px] min-w-[44px] rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content Container */}
      <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 flex flex-col gap-5 flex-1">
        {/* Search Input Box */}
        <form
          onSubmit={handleSearchOrResolve}
          className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col gap-3 shadow-xl"
        >
          <label htmlFor="imdb-direct-input" className="text-xs sm:text-sm font-semibold text-slate-200">
            Busca cualquier Película o Serie en IMDb (con Póster, Sinopsis, Episodios y Reproductor):
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="imdb-direct-input"
                type="text"
                value={rawInput}
                onChange={e => setRawInput(e.target.value)}
                placeholder="Escribe ej. Lost, Gladiator, Breaking Bad o código tt0411008..."
                className="w-full min-h-[48px] pl-10 pr-10 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-sm sm:text-base text-white placeholder:text-slate-500 focus:border-amber-500 outline-none"
                autoFocus
              />
              {rawInput && (
                <button
                  type="button"
                  onClick={() => {
                    setRawInput('');
                    setSearchResults([]);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-lg"
            >
              {isSearching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Buscando...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Buscar en IMDb</span>
                </>
              )}
            </button>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-400">
            Toca cualquier resultado para ver su <strong>Ficha Completa con Fotos, Episodios y Comentarios</strong> o pulsa <strong>Reproducir Ahora</strong> para abrirlo directamente en <span className="font-mono text-amber-400">{activeDomain}</span>.
          </p>
        </form>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-950/50 border border-rose-800/60 text-xs sm:text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Visual IMDb Results Grid with Official Poster Photos & Clear Action Buttons */}
        {searchResults.length > 0 ? (
          <div className="flex flex-col gap-3.5 pb-10">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-slate-300">
                Resultados Oficiales en IMDb ({searchResults.length}):
              </span>
              <span className="text-xs text-amber-400 font-mono">
                Toca una tarjeta para ver todo el contenido
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {searchResults.map((item, resultIdx) => {
                const isDetailLoading = loadingId === `detail-${item.imdbId}`;
                const isPlayLoading = loadingId === `play-${item.imdbId}`;

                return (
                  <div
                    key={item.imdbId}
                    className="bg-[#11141F] border border-slate-800/90 hover:border-amber-500/50 rounded-2xl p-3.5 sm:p-4 flex gap-4 transition-all shadow-lg"
                  >
                    {/* Official IMDb Poster Photo on the Left (Always Visible!) */}
                    <button
                      type="button"
                      data-imdb-first-result={resultIdx === 0 ? 'true' : undefined}
                      onClick={() => handleOpenFullDetail(item)}
                      className="w-24 sm:w-28 rounded-xl overflow-hidden border border-white/10 shrink-0 relative group focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                    >
                      <MediaPoster
                        item={item}
                        aspectClass="aspect-[2/3]"
                        showTvBadge={item.type === 'series'}
                      />
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                        <Play className="w-8 h-8 text-white fill-current" />
                      </div>
                    </button>

                    {/* Full Title, Type, Year, Cast & Spacious Buttons on the Right */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                      <div className="flex flex-col gap-1.5">
                        {/* Type + Year + IMDb Rating Badges */}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                          <span
                            className={`px-2 py-0.5 rounded font-bold flex items-center gap-1 ${
                              item.type === 'series'
                                ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                            }`}
                          >
                            {item.type === 'series' ? (
                              <>
                                <Tv className="w-3 h-3" />
                                <span>SERIE TV</span>
                              </>
                            ) : (
                              <>
                                <Film className="w-3 h-3" />
                                <span>PELÍCULA</span>
                              </>
                            )}
                          </span>

                          <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-200 border border-slate-800">
                            {item.year}
                          </span>

                          <span className="px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 font-bold flex items-center gap-1">
                            <Star className="w-3 h-3 fill-current" />
                            <span>{item.imdbRating}</span>
                          </span>
                        </div>

                        {/* Full Readable Title (up to 2 lines, never cut off to 4 letters!) */}
                        <button
                          type="button"
                          onClick={() => handleOpenFullDetail(item)}
                          className="text-left focus:outline-none group"
                        >
                          <h3 className="font-display text-base sm:text-lg font-bold text-white group-hover:text-amber-400 leading-snug line-clamp-2">
                            {item.title}
                          </h3>
                        </button>

                        {/* Cast & IMDb Code */}
                        <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed">
                          <span className="text-slate-400">Reparto:</span> {item.cast}
                        </p>
                        <span className="text-[11px] font-mono text-amber-400/90">
                          Código IMDb: {item.imdbId}
                        </span>
                      </div>

                      {/* Clear, Well-Spaced Action Buttons (No Overlap!) */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDirectPlay(item)}
                          disabled={Boolean(loadingId)}
                          className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shadow-md"
                        >
                          {isPlayLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current" />
                          )}
                          <span>Reproducir Ahora</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenFullDetail(item)}
                          disabled={Boolean(loadingId)}
                          className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                          title="Ver fotos, sinopsis, temporadas, episodios y reseñas de IMDb"
                        >
                          {isDetailLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                          ) : (
                            <Info className="w-3.5 h-3.5 text-amber-400" />
                          )}
                          <span>Ficha y Episodios</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onAddMediaToCatalog(item)}
                          className="min-h-[42px] px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white text-xs flex items-center justify-center transition-colors"
                          title="Guardar en mi catálogo"
                        >
                          <Plus className="w-4 h-4 text-amber-400" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          !isSearching && (
            <div className="bg-[#11141F]/60 border border-slate-800/70 rounded-2xl p-6 text-center flex flex-col items-center gap-2">
              <Search className="w-8 h-8 text-amber-400/70" />
              <p className="text-sm font-semibold text-slate-200">
                Escribe el título de tu película o serie favorita arriba
              </p>
              <p className="text-xs text-slate-400 max-w-md">
                Los resultados aparecerán automáticamente con su póster oficial de IMDb, año, reparto, botón para ver todos sus episodios/comentarios y reproducción directa.
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
};
