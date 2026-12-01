import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Film,
  Loader2,
  Play,
  Sparkles,
  Tv,
  User,
  X
} from 'lucide-react';
import { MediaItem } from '../data/imdbCatalog';
import { WatchProgressEntry } from '../../server';
import { MediaPoster } from './MediaPoster';
import { LongPressCard } from './LongPressCard';
import { UiLanguage } from '../utils/i18n';

export type PersonRoleHint = 'director' | 'writer' | 'cast';

interface PersonProductionDto {
  imdbId: string;
  title: string;
  type: 'movie' | 'series';
  year: string;
  posterUrl: string;
  backdropUrl: string;
}

interface PersonProfileDto {
  name: string;
  roleHint?: string;
  imdbPersonId?: string;
  photoUrl?: string;
  description?: string;
  biographySummary?: string;
  wikipediaUrl?: string;
  wikiTitle?: string;
  wikiLang?: 'es' | 'en' | 'pt';
  knownForHint?: string;
  productions: PersonProductionDto[];
}

interface WikiArticleSection {
  heading: string;
  level: number;
  paragraphs: string[];
}

interface WikiArticleDto {
  title: string;
  lang: 'es' | 'en' | 'pt';
  wikipediaUrl: string;
  intro: string[];
  sections: WikiArticleSection[];
}

interface PersonProfileModalProps {
  personName: string;
  roleHint?: PersonRoleHint;
  catalog: MediaItem[];
  watchProgress: Record<string, WatchProgressEntry>;
  uiLanguage: UiLanguage;
  onClose: () => void;
  onSelectProduction: (item: MediaItem) => void;
  onPlayProduction: (item: MediaItem) => void;
  onOpenQuickActions?: (item: MediaItem) => void;
}

const ROLE_LABELS: Record<PersonRoleHint, string> = {
  director: 'Dirección / Creador',
  writer: 'Guion / Escritor',
  cast: 'Reparto / Actuación'
};

export const PersonProfileModal: React.FC<PersonProfileModalProps> = ({
  personName,
  roleHint = 'cast',
  catalog,
  watchProgress,
  uiLanguage,
  onClose,
  onSelectProduction,
  onPlayProduction,
  onOpenQuickActions
}) => {
  const [profile, setProfile] = useState<PersonProfileDto | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<boolean>(false);
  const [mediaFilter, setMediaFilter] = useState<'all' | 'movie' | 'series'>('all');

  // In-app Wikipedia article reader state
  const [activeView, setActiveView] = useState<'filmography' | 'wikipedia'>('filmography');
  const [wikiArticle, setWikiArticle] = useState<WikiArticleDto | null>(null);
  const [isLoadingWiki, setIsLoadingWiki] = useState<boolean>(false);
  const [wikiError, setWikiError] = useState<string | null>(null);
  const [copiedWikiLink, setCopiedWikiLink] = useState<boolean>(false);

  // Close with Escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (activeView === 'wikipedia') {
          setActiveView('filmography');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeView, onClose]);

  // Fetch person biography (Wikipedia) + live filmography (Cinemeta/IMDb)
  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setErrorMessage(null);
    setPhotoError(false);
    setActiveView('filmography');
    setWikiArticle(null);
    setWikiError(null);
    setMediaFilter('all');

    const loadProfile = async () => {
      try {
        const res = await fetch(
          `/api/person/profile?name=${encodeURIComponent(personName)}&lang=${encodeURIComponent(
            uiLanguage
          )}&role=${encodeURIComponent(roleHint)}`
        );
        if (!res.ok) {
          throw new Error('No se pudo obtener la información de esta persona.');
        }
        const data = (await res.json()) as PersonProfileDto;
        if (active) {
          setProfile(data);
        }
      } catch {
        if (active) {
          setErrorMessage(
            'No se pudo conectar con Wikipedia e IMDb en este momento. Mostrando coincidencias del catálogo local.'
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void loadProfile();
    return () => {
      active = false;
    };
  }, [personName, roleHint, uiLanguage]);

  const handleOpenWikipediaInApp = async () => {
    setActiveView('wikipedia');
    if (wikiArticle) return;

    const targetTitle = profile?.wikiTitle || personName;
    const targetLang = profile?.wikiLang || uiLanguage;
    setIsLoadingWiki(true);
    setWikiError(null);

    try {
      const res = await fetch(
        `/api/person/wiki-article?title=${encodeURIComponent(
          targetTitle
        )}&lang=${encodeURIComponent(targetLang)}`
      );
      if (!res.ok) {
        throw new Error('No disponible');
      }
      const data = (await res.json()) as WikiArticleDto;
      setWikiArticle(data);
    } catch {
      setWikiError('No fue posible cargar el artículo completo de Wikipedia en este momento.');
    } finally {
      setIsLoadingWiki(false);
    }
  };

  // Merge local catalog matches (which already have IMDb rating, watch progress & synopses) + live IMDb/Cinemeta productions
  const mergedProductions: MediaItem[] = useMemo(() => {
    const queryLower = personName.trim().toLowerCase();
    const catalogById = new Map<string, MediaItem>();
    for (const item of catalog) {
      catalogById.set(item.imdbId.toLowerCase(), item);
    }

    const seen = new Set<string>();
    const results: MediaItem[] = [];

    // 1. Direct local catalog matches first (exact match in director, writer, or cast)
    for (const item of catalog) {
      const credits = `${item.director || ''} ${item.writer || ''} ${item.cast || ''}`.toLowerCase();
      if (credits.includes(queryLower)) {
        const key = item.imdbId.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          results.push(item);
        }
      }
    }

    // 2. Live IMDb / Cinemeta filmography productions
    for (const prod of profile?.productions || []) {
      const key = prod.imdbId.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const existing = catalogById.get(key);
      if (existing) {
        results.push(existing);
      } else {
        results.push({
          imdbId: prod.imdbId,
          title: prod.title,
          type: prod.type,
          year: prod.year || 'IMDb',
          imdbRating: '—',
          genres: [prod.type === 'series' ? 'Serie TV' : 'Película'],
          runtime: prod.type === 'series' ? '45m / ep' : '2h 00m',
          synopsis: `Producción vinculada a ${profile?.name || personName} en IMDb (${prod.imdbId}). Abre la ficha para ver sinopsis, tráiler, episodios y reproducir en El Sitio.`,
          director: roleHint === 'director' ? profile?.name || personName : undefined,
          cast: roleHint === 'cast' ? profile?.name || personName : 'Reparto IMDb',
          posterUrl: prod.posterUrl,
          backdropUrl: prod.backdropUrl,
          accentTone: 'amber'
        });
      }
    }

    return results;
  }, [catalog, personName, profile, roleHint]);

  const movieCount = useMemo(
    () => mergedProductions.filter(p => p.type === 'movie').length,
    [mergedProductions]
  );
  const seriesCount = useMemo(
    () => mergedProductions.filter(p => p.type === 'series').length,
    [mergedProductions]
  );

  const filteredProductions = useMemo(() => {
    if (mediaFilter === 'all') return mergedProductions;
    return mergedProductions.filter(p => p.type === mediaFilter);
  }, [mergedProductions, mediaFilter]);

  const displayName = profile?.name || personName;
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() || '')
    .join('');

  const handleCopyWikipediaUrl = async () => {
    const url = wikiArticle?.wikipediaUrl || profile?.wikipediaUrl;
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedWikiLink(true);
      setTimeout(() => setCopiedWikiLink(false), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Perfil y filmografía de ${displayName}`}
      className="fixed inset-0 z-[60] bg-[#07080D] overflow-y-auto flex flex-col"
    >
      {/* Sticky Top Header */}
      <div className="sticky top-0 z-40 bg-[#0A0C14]/95 backdrop-blur-md border-b border-slate-800/90 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shadow-lg">
        <button
          type="button"
          onClick={() => {
            if (activeView === 'wikipedia') {
              setActiveView('filmography');
            } else {
              onClose();
            }
          }}
          className="min-h-[44px] px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>{activeView === 'wikipedia' ? 'Volver a Filmografía' : 'Volver a la Ficha'}</span>
        </button>

        <div className="min-w-0 flex-1 text-center hidden sm:block">
          <p className="font-display text-sm font-bold text-slate-100 truncate">
            {displayName}
            {profile?.imdbPersonId ? (
              <span className="text-amber-400 font-mono text-xs ml-2">
                ({profile.imdbPersonId})
              </span>
            ) : null}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar perfil"
          className="min-h-[44px] min-w-[44px] rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content Container */}
      <div className="max-w-5xl w-full mx-auto px-4 sm:px-8 pt-6 pb-24 flex flex-col gap-6">
        {/* Person Hero + Brief Wikipedia Biography */}
        <section className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row gap-5 sm:gap-6 items-start">
          {/* Portrait */}
          <div className="w-28 sm:w-36 aspect-[3/4] rounded-2xl overflow-hidden border border-white/15 bg-slate-950 shrink-0 flex items-center justify-center shadow-xl mx-auto sm:mx-0">
            {profile?.photoUrl && !photoError ? (
              <img
                src={profile.photoUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setPhotoError(true)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-slate-950 text-amber-400 gap-1">
                <User className="w-8 h-8 opacity-75" />
                <span className="font-display text-xl font-bold tracking-tight">{initials}</span>
              </div>
            )}
          </div>

          {/* Identity + Bio Summary + Wikipedia In-App Link */}
          <div className="flex-1 min-w-0 flex flex-col gap-3 w-full">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-slate-400">
              <span className="text-amber-400 font-semibold uppercase tracking-wider">
                {ROLE_LABELS[roleHint]}
              </span>
              {profile?.imdbPersonId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>IMDb {profile.imdbPersonId}</span>
                </>
              )}
              {profile?.wikiLang && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Wikipedia ({profile.wikiLang.toUpperCase()})</span>
                </>
              )}
            </div>

            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {displayName}
              </h1>
              {profile?.description && (
                <p className="text-xs sm:text-sm text-amber-300/90 font-medium mt-1 capitalize">
                  {profile.description}
                </p>
              )}
              {!profile?.description && profile?.knownForHint && (
                <p className="text-xs sm:text-sm text-slate-300 mt-1">{profile.knownForHint}</p>
              )}
            </div>

            {isLoading ? (
              <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-400 py-2">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span>Consultando biografía en Wikipedia y producciones en IMDb...</span>
              </div>
            ) : profile?.biographySummary ? (
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {profile.biographySummary}
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                {errorMessage ||
                  'No se encontró un resumen biográfico en Wikipedia para este nombre, pero puedes explorar sus producciones abajo.'}
              </p>
            )}

            {/* Primary Switch: Filmography vs Full In-App Wikipedia Article */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {(profile?.wikipediaUrl || profile?.biographySummary) && (
                <button
                  type="button"
                  onClick={() => {
                    if (activeView === 'wikipedia') {
                      setActiveView('filmography');
                    } else {
                      void handleOpenWikipediaInApp();
                    }
                  }}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                    activeView === 'wikipedia'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/50 text-amber-200'
                  }`}
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>
                    {activeView === 'wikipedia'
                      ? 'Viendo artículo de Wikipedia (Volver a Filmografía)'
                      : 'Abrir biografía completa de Wikipedia en La App'}
                  </span>
                </button>
              )}

              {activeView === 'wikipedia' && (
                <button
                  type="button"
                  onClick={() => setActiveView('filmography')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs sm:text-sm font-semibold text-slate-200 flex items-center gap-2 transition-colors"
                >
                  <Film className="w-4 h-4 text-amber-400" />
                  <span>Ver Producciones ({mergedProductions.length})</span>
                </button>
              )}
            </div>
          </div>
        </section>

        {/* VIEW A: IN-APP WIKIPEDIA READER */}
        {activeView === 'wikipedia' ? (
          <section className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-5 sm:p-7 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/90 pb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
                  <BookOpen className="w-4 h-4" />
                  <span>LECTOR WIKIPEDIA EN LA APP</span>
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-1">
                  {wikiArticle?.title || displayName}
                </h2>
                {(wikiArticle?.wikipediaUrl || profile?.wikipediaUrl) && (
                  <p className="text-[11px] font-mono text-slate-400 truncate mt-1">
                    {wikiArticle?.wikipediaUrl || profile?.wikipediaUrl}
                  </p>
                )}
              </div>

              {(wikiArticle?.wikipediaUrl || profile?.wikipediaUrl) && (
                <button
                  type="button"
                  onClick={handleCopyWikipediaUrl}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors shrink-0"
                >
                  {copiedWikiLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Enlace copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-amber-400" />
                      <span>Copiar enlace</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {isLoadingWiki ? (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                <p className="text-sm">Cargando artículo completo de Wikipedia...</p>
              </div>
            ) : wikiError ? (
              <div className="py-8 text-center flex flex-col items-center gap-3">
                <p className="text-sm text-slate-300">{wikiError}</p>
                <button
                  type="button"
                  onClick={() => setActiveView('filmography')}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-semibold text-xs"
                >
                  Volver a Filmografía
                </button>
              </div>
            ) : wikiArticle ? (
              <article className="flex flex-col gap-6">
                {/* Quick Section Jump Links */}
                {wikiArticle.sections.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                    {wikiArticle.sections.slice(0, 8).map((sec, idx) => (
                      <a
                        key={`${sec.heading}-${idx}`}
                        href={`#wiki-sec-${idx}`}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 hover:text-amber-300 whitespace-nowrap shrink-0 flex items-center"
                      >
                        {sec.heading}
                      </a>
                    ))}
                  </div>
                )}

                {/* Intro Paragraphs */}
                <div className="flex flex-col gap-3">
                  {wikiArticle.intro.map((para, idx) => (
                    <p key={`intro-${idx}`} className="text-sm sm:text-base text-slate-200 leading-relaxed">
                      {para}
                    </p>
                  ))}
                </div>

                {/* Article Sections */}
                {wikiArticle.sections.map((sec, idx) => (
                  <div
                    key={`${sec.heading}-${idx}`}
                    id={`wiki-sec-${idx}`}
                    className="flex flex-col gap-2.5 pt-4 border-t border-slate-800/80"
                  >
                    <h3
                      className={`font-display font-bold text-white ${
                        sec.level <= 2 ? 'text-lg sm:text-xl' : 'text-base text-amber-300'
                      }`}
                    >
                      {sec.heading}
                    </h3>
                    {sec.paragraphs.map((para, pIdx) => (
                      <p
                        key={`p-${idx}-${pIdx}`}
                        className="text-sm text-slate-300 leading-relaxed"
                      >
                        {para}
                      </p>
                    ))}
                  </div>
                ))}

                <p className="text-xs text-slate-500 pt-4 border-t border-slate-800/70">
                  Contenido biográfico obtenido de Wikipedia (licencia CC BY-SA 4.0) y adaptado para
                  lectura cómoda dentro de La App.
                </p>
              </article>
            ) : null}
          </section>
        ) : (
          /* VIEW B: FILMOGRAPHY / PRODUCTIONS GRID */
          <section className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-1 h-6 rounded-full bg-amber-400 shrink-0" />
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                    Producciones y Filmografía ({mergedProductions.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Toca cualquier título para abrir su ficha IMDb o reprodúcelo directamente en El Sitio.
                  </p>
                </div>
              </div>

              {/* Format Segmented Filter */}
              <div className="flex items-center gap-1 p-1 bg-[#11141F] border border-slate-800 rounded-xl font-mono text-xs">
                {(
                  [
                    { id: 'all', label: `Todo (${mergedProductions.length})` },
                    { id: 'movie', label: `Películas (${movieCount})` },
                    { id: 'series', label: `Series (${seriesCount})` }
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMediaFilter(tab.id)}
                    className={`min-h-[36px] px-3 py-1 rounded-lg font-medium transition-colors whitespace-nowrap shrink-0 ${
                      mediaFilter === tab.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {isLoading && mergedProductions.length === 0 ? (
              <div className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-slate-400">
                <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                <p className="text-sm">Buscando películas y series de {displayName}...</p>
              </div>
            ) : filteredProductions.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 sm:gap-5">
                {filteredProductions.map(prod => {
                  const prog = watchProgress[prod.imdbId];
                  return (
                    <LongPressCard
                      key={prod.imdbId}
                      ariaLabel={`${prod.title} — toca para abrir ficha IMDb o mantén presionado para agregar a listas`}
                      onClick={() => onSelectProduction(prod)}
                      onLongPress={() => onOpenQuickActions?.(prod)}
                      className="group bg-[#11141F] border border-slate-800/90 hover:border-amber-400/70 rounded-2xl overflow-hidden flex flex-col justify-between transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                    >
                      <div className="relative w-full">
                        <MediaPoster
                          item={prod}
                          aspectClass="aspect-[2/3]"
                          showTvBadge={prod.type === 'series'}
                          hideBottomScrim
                        />
                        {prog && prog.progressPercent > 0 && (
                          <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-slate-950/90">
                            <div
                              className="h-full bg-amber-500"
                              style={{ width: `${prog.progressPercent}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="p-3 flex flex-col gap-2 flex-1 justify-between">
                        <div>
                          <p className="font-display text-xs sm:text-sm font-bold text-slate-100 line-clamp-2 group-hover:text-amber-300 transition-colors">
                            {prod.title}
                          </p>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums mt-1">
                            <span>{prod.year.slice(0, 4)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="flex items-center gap-0.5">
                              {prod.type === 'series' ? (
                                <>
                                  <Tv className="w-3 h-3 text-amber-400" />
                                  <span>Serie</span>
                                </>
                              ) : (
                                <>
                                  <Film className="w-3 h-3 text-amber-400" />
                                  <span>Cine</span>
                                </>
                              )}
                            </span>
                            {prod.imdbRating && prod.imdbRating !== '—' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-400 font-semibold">
                                  ★ {prod.imdbRating}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            onPlayProduction(prod);
                          }}
                          className="w-full min-h-[36px] px-2.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>{prog ? `Seguir (${prog.progressPercent}%)` : 'Ver ahora'}</span>
                        </button>
                      </div>
                    </LongPressCard>
                  );
                })}
              </div>
            ) : (
              <div className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-10 text-center flex flex-col items-center gap-2.5">
                <Sparkles className="w-6 h-6 text-amber-400" />
                <p className="font-display text-base font-semibold text-slate-200">
                  No se encontraron {mediaFilter === 'series' ? 'series' : mediaFilter === 'movie' ? 'películas' : 'producciones'} en esta categoría
                </p>
                {mediaFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setMediaFilter('all')}
                    className="min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-semibold mt-1"
                  >
                    Ver toda la filmografía
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
