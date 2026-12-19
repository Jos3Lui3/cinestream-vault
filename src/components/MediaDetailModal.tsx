import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Cast,
  Check,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  Image as ImageIcon,
  Languages,
  Loader2,
  Maximize2,
  MessageSquareQuote,
  Play,
  Plus,
  Search,
  SkipForward,
  Star,
  ThumbsUp,
  Tv,
  X
} from 'lucide-react';
import {
  EpisodeInfo,
  GalleryPhoto,
  getReviewsForMedia,
  ImdbUserReview,
  MediaItem
} from '../data/imdbCatalog';
import { MovieSaga } from '../data/movieSagas';
import { CustomList, WatchProgressEntry } from '../../server';
import type { NextEpisodePayload } from '../../server/mediaExtrasRouter';
import { MediaPoster } from './MediaPoster';
import { ClearLogoTitle } from './ClearLogoTitle';
import { buildSeriesEpisodeIndex, searchSeriesEpisodes } from '../utils/episodeIndex';
import { SimilarTitlesSection } from './SimilarTitlesSection';
import { MediaExtrasSection } from './MediaExtrasSection';
import { UI_STRINGS, UiLanguage } from '../utils/i18n';

import { PersonRoleHint } from './PersonProfileModal';

const IGNORED_CREDIT_LABELS = new Set([
  'reparto imdb',
  'reparto oficial imdb',
  'reparto principal de imdb',
  'catálogo imdb',
  'imdb direct',
  'reparto internacional',
  'desconocido',
  'n/a'
]);

function parseCreditNames(raw?: string): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const names: string[] = [];
  for (const part of raw.split(/[,•·;|/]+/)) {
    const cleaned = part.replace(/\s*\([^)]*\)\s*/g, '').trim();
    if (cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (IGNORED_CREDIT_LABELS.has(key) || seen.has(key)) continue;
    seen.add(key);
    names.push(cleaned);
  }
  return names;
}

interface MediaDetailModalProps {
  item: MediaItem;
  activeDomain: string;
  watchProgress?: WatchProgressEntry;
  watchedEpisodeKeys?: string[];
  customLists: CustomList[];
  catalog?: MediaItem[];
  sagas?: MovieSaga[];
  onClose: () => void;
  onPlayMedia: (item: MediaItem, season?: number, episode?: number) => void;
  onToggleItemInList: (listId: string, imdbId: string) => void;
  onToggleEpisodeWatched?: (imdbId: string, season: number, episode: number) => void;
  onSendToTv?: (item: MediaItem, season?: number, episode?: number) => void;
  onUpdateCatalogItem?: (updated: MediaItem) => void;
  onRegisterCatalogItems?: (items: MediaItem[]) => void;
  onSelectMedia?: (item: MediaItem) => void;
  onOpenQuickActions?: (item: MediaItem) => void;
  onSelectPerson?: (name: string, role: PersonRoleHint) => void;
  uiLanguage?: UiLanguage;
}

export const MediaDetailModal: React.FC<MediaDetailModalProps> = ({
  item,
  activeDomain,
  watchProgress,
  watchedEpisodeKeys = [],
  customLists,
  catalog = [],
  sagas,
  onClose,
  onPlayMedia,
  onToggleItemInList,
  onToggleEpisodeWatched,
  onSendToTv,
  onUpdateCatalogItem,
  onRegisterCatalogItems,
  onSelectMedia,
  onOpenQuickActions,
  onSelectPerson,
  uiLanguage = 'es'
}) => {
  const [sentToTvToast, setSentToTvToast] = useState<boolean>(false);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const [hydratedItem, setHydratedItem] = useState<MediaItem>(item);
  const [translatedSynopsis, setTranslatedSynopsis] = useState<string | null>(null);
  const [isTranslatingSynopsis, setIsTranslatingSynopsis] = useState<boolean>(false);
  const [showTrailer, setShowTrailer] = useState<boolean>(false);
  const [reviews, setReviews] = useState<ImdbUserReview[]>(() => getReviewsForMedia(item));
  const [isLoadingReviews, setIsLoadingReviews] = useState<boolean>(true);
  const [reviewsTotal, setReviewsTotal] = useState<number>(0);
  const [expandedReviews, setExpandedReviews] = useState<Record<string, boolean>>({});
  const [revealedSpoilers, setRevealedSpoilers] = useState<Record<string, boolean>>({});
  const [selectedSeason, setSelectedSeason] = useState<number>(watchProgress?.season || 1);
  const [selectedEpisode, setSelectedEpisode] = useState<number>(watchProgress?.episode || 1);
  const [episodeSearchQuery, setEpisodeSearchQuery] = useState<string>('');
  const [isTranslatingReviews, setIsTranslatingReviews] = useState<boolean>(false);
  const [newCommentHeadline, setNewCommentHeadline] = useState<string>('');
  const [newCommentBody, setNewCommentBody] = useState<string>('');
  const [newCommentRating, setNewCommentRating] = useState<number>(9);
  const [showAddComment, setShowAddComment] = useState<boolean>(false);
  const [backdropError, setBackdropError] = useState<boolean>(false);
  const [isLoadingSeasons, setIsLoadingSeasons] = useState<boolean>(item.type === 'series');
  const [isLoadingGallery, setIsLoadingGallery] = useState<boolean>(true);
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>(() => {
    const initial: GalleryPhoto[] = [];
    if (item.gallery && item.gallery.length > 0) return item.gallery;
    if (item.backdropUrl) {
      initial.push({
        url: item.backdropUrl,
        caption: `Fotograma Principal — ${item.title}`,
        tag: 'Fotograma HD'
      });
    }
    if (item.posterUrl) {
      initial.push({
        url: item.posterUrl,
        caption: `Póster Oficial — ${item.title}`,
        tag: 'Póster IMDb',
        isPoster: true
      });
    }
    return initial;
  });
  const [brokenPhotoUrls, setBrokenPhotoUrls] = useState<Record<string, boolean>>({});
  const [showAllGallery, setShowAllGallery] = useState<boolean>(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [vidsrcInfo, setVidsrcInfo] = useState<{
    loading: boolean;
    available: boolean | null;
    quality: string | null;
    totalSeasons?: number;
    totalEpisodes?: number;
  }>({
    loading: true,
    available: null,
    quality: item.streamQuality || null
  });
  const [nextEpInfo, setNextEpInfo] = useState<NextEpisodePayload | null>(null);

  // Live Next Episode countdown for TV series & Anime (TVmaze + AniList)
  useEffect(() => {
    if (item.type !== 'series') {
      setNextEpInfo(null);
      return;
    }
    const cleanId = (item.imdbId || '').trim().toLowerCase();
    if (!/^tt\d{6,10}$/.test(cleanId)) {
      setNextEpInfo(null);
      return;
    }
    let active = true;
    const isAnime = (item.genres || []).some(g => /anime|animaci|animation/i.test(g));
    const qs = new URLSearchParams({
      imdbId: cleanId,
      title: item.title || '',
      isAnime: String(isAnime)
    });
    fetch(`/api/series/next-episode?${qs.toString()}`)
      .then(res => (res.ok ? res.json() : null))
      .then((data: NextEpisodePayload | null) => {
        if (active) setNextEpInfo(data);
      })
      .catch(() => {
        if (active) setNextEpInfo(null);
      });
    return () => {
      active = false;
    };
  }, [item.imdbId, item.type, item.title]);

  // Live check availability & real stream quality (1080p/720p/CAM/404) on El Sitio before playing
  useEffect(() => {
    const cleanId = (item.imdbId || '').trim().toLowerCase();
    if (!/^tt\d{6,10}$/.test(cleanId)) {
      setVidsrcInfo({ loading: false, available: null, quality: item.streamQuality || null });
      return;
    }
    let active = true;
    setVidsrcInfo({ loading: true, available: null, quality: item.streamQuality || null });
    const infoType = item.type === 'series' ? 'tv' : 'movie';
    fetch(`/api/vidsrc/info/${infoType}/${encodeURIComponent(cleanId)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active || !data || typeof data.available !== 'boolean') {
          if (active) {
            setVidsrcInfo(prev => ({ ...prev, loading: false }));
          }
          return;
        }
        setVidsrcInfo({
          loading: false,
          available: data.available,
          quality: typeof data.quality === 'string' && data.quality ? data.quality : null,
          totalSeasons: typeof data.totalSeasons === 'number' ? data.totalSeasons : undefined,
          totalEpisodes: typeof data.totalEpisodes === 'number' ? data.totalEpisodes : undefined
        });
      })
      .catch(() => {
        if (active) {
          setVidsrcInfo(prev => ({ ...prev, loading: false }));
        }
      });
    return () => {
      active = false;
    };
  }, [item.imdbId, item.type, item.streamQuality]);

  // Live hydrate metadata, complete ordered seasons/episodes, IMDb photo gallery & reviews on mount
  useEffect(() => {
    setHydratedItem(item);
    setTranslatedSynopsis(null);
    setIsTranslatingSynopsis(false);
    setShowTrailer(false);
    setReviews([]);
    setIsLoadingReviews(true);
    setReviewsTotal(0);
    setExpandedReviews({});
    setRevealedSpoilers({});
    setBackdropError(false);
    setIsLoadingSeasons(item.type === 'series');
    setIsLoadingGallery(true);
    setBrokenPhotoUrls({});
    setLightboxIndex(null);
    if (modalScrollRef.current) {
      modalScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }

    let isMounted = true;
    const fetchLiveImdbDetails = async () => {
      try {
        const [metaRes, revRes] = await Promise.all([
          fetch(`/api/imdb/meta/${item.type}/${item.imdbId}`),
          fetch(`/api/imdb/reviews/${item.imdbId}?title=${encodeURIComponent(item.title)}`)
        ]);

        let revOfficialGenres: string[] = [];
        if (isMounted && revRes.ok) {
          const revData = (await revRes.json()) as {
            reviews?: ImdbUserReview[];
            reviewsTotal?: number;
            officialGenres?: string[];
          };
          if (Array.isArray(revData.officialGenres) && revData.officialGenres.length > 0) {
            revOfficialGenres = revData.officialGenres;
          }
          if (typeof revData.reviewsTotal === 'number') {
            setReviewsTotal(revData.reviewsTotal);
          }
          const incoming = Array.isArray(revData.reviews) ? revData.reviews : [];
          setReviews(prev => {
            const personalNotes = prev.filter(r => r.id.startsWith('user-rev-'));
            return [...personalNotes, ...incoming];
          });
        }

        if (isMounted && metaRes.ok) {
          const metaData = await metaRes.json();
          if (metaData.meta) {
            const countEpisodes = (s?: Record<number, EpisodeInfo[]>) =>
              s
                ? Object.values(s).reduce(
                    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
                    0
                  )
                : 0;
            const incomingSeasons = metaData.meta.seasons as
              | Record<number, EpisodeInfo[]>
              | undefined;
            const bestSeasons =
              incomingSeasons && countEpisodes(incomingSeasons) >= countEpisodes(item.seasons)
                ? incomingSeasons
                : item.seasons;

            const incomingGallery = Array.isArray(metaData.meta.gallery)
              ? (metaData.meta.gallery as GalleryPhoto[])
              : undefined;

            const officialGenres =
              Array.isArray(metaData.meta.genres) && metaData.meta.genres.length > 0
                ? (metaData.meta.genres as string[])
                : revOfficialGenres.length > 0
                  ? revOfficialGenres
                  : item.genres;

            const merged: MediaItem = {
              ...item,
              title: metaData.meta.title || item.title,
              imdbRating: metaData.meta.imdbRating || item.imdbRating,
              year: metaData.meta.year || item.year,
              genres: officialGenres,
              runtime: metaData.meta.runtime || item.runtime,
              director: metaData.meta.director || item.director,
              writer: metaData.meta.writer || item.writer,
              cast: metaData.meta.cast || item.cast,
              synopsis:
                item.synopsis && !item.synopsis.startsWith('Título oficial')
                  ? item.synopsis
                  : metaData.meta.synopsis || item.synopsis,
              posterUrl: metaData.meta.posterUrl || item.posterUrl,
              backdropUrl: metaData.meta.backdropUrl || item.backdropUrl || metaData.meta.posterUrl,
              trailerYoutubeId: metaData.meta.trailerYoutubeId || item.trailerYoutubeId,
              gallery: incomingGallery && incomingGallery.length > 0 ? incomingGallery : item.gallery,
              totalSeasons: bestSeasons
                ? Object.keys(bestSeasons).length
                : metaData.meta.totalSeasons || item.totalSeasons,
              seasons: bestSeasons
            };
            setHydratedItem(merged);
            if (incomingGallery && incomingGallery.length > 0) {
              setGalleryPhotos(incomingGallery);
            }
            if (onUpdateCatalogItem) {
              onUpdateCatalogItem(merged);
            }
          }
        } else if (isMounted && revOfficialGenres.length > 0) {
          setHydratedItem(prev => ({ ...prev, genres: revOfficialGenres }));
        }
      } catch {
        // Keep local IMDb metadata
      } finally {
        if (isMounted) {
          setIsLoadingSeasons(false);
          setIsLoadingGallery(false);
          setIsLoadingReviews(false);
        }
      }
    };

    fetchLiveImdbDetails();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.imdbId]);

  const validGalleryPhotos = useMemo(() => {
    const seen = new Set<string>();
    return galleryPhotos.filter(p => {
      if (!p.url || brokenPhotoUrls[p.url] || seen.has(p.url)) return false;
      seen.add(p.url);
      return true;
    });
  }, [galleryPhotos, brokenPhotoUrls]);
  const visibleGalleryPhotos = showAllGallery
    ? validGalleryPhotos
    : validGalleryPhotos.slice(0, 6);

  // Keyboard navigation inside IMDb Lightbox Viewer
  useEffect(() => {
    if (lightboxIndex === null) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex(prev =>
          prev === null ? null : (prev + 1) % Math.max(1, validGalleryPhotos.length)
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex(prev =>
          prev === null
            ? null
            : (prev - 1 + validGalleryPhotos.length) % Math.max(1, validGalleryPhotos.length)
        );
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, validGalleryPhotos.length]);

  const handleTranslateReviewsToSpanish = async () => {
    if (reviews.length === 0) return;
    setIsTranslatingReviews(true);
    try {
      // Translate headline & body cleanly as separate items so delimiters never break on long IMDb reviews
      const cuesPayload: Array<{
        id: number;
        startTime: string;
        endTime: string;
        startSeconds: number;
        endSeconds: number;
        text: string;
      }> = [];
      reviews.forEach((r, idx) => {
        cuesPayload.push({
          id: idx * 2 + 1,
          startTime: '00:00:01,000',
          endTime: '00:00:05,000',
          startSeconds: 1,
          endSeconds: 5,
          text: r.headline.slice(0, 350)
        });
        cuesPayload.push({
          id: idx * 2 + 2,
          startTime: '00:00:01,000',
          endTime: '00:00:05,000',
          startSeconds: 1,
          endSeconds: 5,
          text: r.body.slice(0, 2200)
        });
      });

      const res = await fetch('/api/subtitles/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cues: cuesPayload,
          targetLanguage: 'Español',
          mediaTitle: hydratedItem.title
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.translatedCues)) {
          const byId = new Map<number, string>();
          for (const c of data.translatedCues as Array<{ id: number; text: string }>) {
            if (c && typeof c.id === 'number' && c.text) {
              byId.set(c.id, String(c.text).trim());
            }
          }
          setReviews(prev =>
            prev.map((rev, idx) => ({
              ...rev,
              headline: byId.get(idx * 2 + 1) || rev.headline,
              body: byId.get(idx * 2 + 2) || rev.body
            }))
          );
        }
      }
    } catch {
      // Ignore translation error
    } finally {
      setIsTranslatingReviews(false);
    }
  };

  const handleAddPersonalReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentHeadline.trim() || !newCommentBody.trim()) return;
    const customRev: ImdbUserReview = {
      id: `user-rev-${Date.now()}`,
      author: 'Mi Reseña Personal (Sincronizada)',
      date: 'Hoy',
      rating: newCommentRating,
      headline: newCommentHeadline.trim(),
      body: newCommentBody.trim(),
      helpfulCount: 'Nota privada guardada en tu bóveda CineStream'
    };
    setReviews(prev => [customRev, ...prev]);
    setNewCommentHeadline('');
    setNewCommentBody('');
    setShowAddComment(false);
  };

  const rawSeasonKeys = hydratedItem.seasons
    ? Object.keys(hydratedItem.seasons)
        .map(Number)
        .filter(n => Number.isFinite(n) && n > 0)
    : [];
  const maxSeasonNumber = Math.max(
    hydratedItem.totalSeasons || 0,
    rawSeasonKeys.length > 0 ? Math.max(...rawSeasonKeys) : 1
  );
  const availableSeasons: number[] = Array.from(
    { length: Math.max(1, maxSeasonNumber) },
    (_, idx) => idx + 1
  );

  const seasonEpisodes: EpisodeInfo[] =
    hydratedItem.seasons &&
    Array.isArray(hydratedItem.seasons[selectedSeason]) &&
    hydratedItem.seasons[selectedSeason].length > 0
      ? [...hydratedItem.seasons[selectedSeason]].sort((a, b) => a.episode - b.episode)
      : Array.from({ length: 10 }, (_, idx) => ({
          episode: idx + 1,
          title: `Episodio ${idx + 1}`,
          duration: '52m'
        }));

  useEffect(() => {
    setEpisodeSearchQuery('');
  }, [item.imdbId]);

  const seriesEpisodeIndex = useMemo(
    () => buildSeriesEpisodeIndex(hydratedItem.seasons, availableSeasons),
    [hydratedItem.seasons, maxSeasonNumber]
  );

  const episodeSearchMatches = useMemo(
    () => searchSeriesEpisodes(seriesEpisodeIndex, episodeSearchQuery, 12),
    [seriesEpisodeIndex, episodeSearchQuery]
  );

  const favoriteList = customLists[0];
  const isInFavorites = Boolean(favoriteList?.itemIds.includes(hydratedItem.imdbId));

  const heroImageSrc = !backdropError
    ? hydratedItem.backdropUrl || hydratedItem.posterUrl
    : hydratedItem.posterUrl;

  const isTvModeActive =
    typeof document !== 'undefined' && Boolean(document.querySelector('[data-tv-mode="true"]'));

  useEffect(() => {
    if (!isTvModeActive) return;
    const rafId = window.requestAnimationFrame(() => {
      const target =
        modalScrollRef.current?.querySelector<HTMLElement>('[data-tv-autofocus="true"]') ||
        modalScrollRef.current?.querySelector<HTMLElement>('button:not([disabled])');
      target?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [item.imdbId, isTvModeActive]);

  // On Fire TV, pressing Back/Escape while the fullscreen trailer is open closes ONLY the trailer first
  useEffect(() => {
    if (!showTrailer || !isTvModeActive) return;
    const closeTrailer = (e: Event) => {
      (window as unknown as { __cinestreamBackHandled?: boolean }).__cinestreamBackHandled = true;
      e.stopImmediatePropagation?.();
      setShowTrailer(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setShowTrailer(false);
      }
    };
    window.addEventListener('cinestream:tv-back', closeTrailer, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('cinestream:tv-back', closeTrailer, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [showTrailer, isTvModeActive]);

  return (
    <div
      ref={modalScrollRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Ficha IMDb de ${hydratedItem.title}`}
      className="fixed inset-0 z-50 bg-[#07080D] overflow-y-auto flex flex-col"
    >
      {/* ALWAYS-VISIBLE STICKY TOP NAVIGATION BAR (Volver Atrás + Reproducir Ahora) */}
      <div className="sticky top-0 z-40 bg-[#0A0C14]/95 backdrop-blur-md border-b border-slate-800/90 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shadow-lg">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>Volver Atrás</span>
        </button>

        <div className="min-w-0 flex-1 text-center hidden sm:block">
          <p className="font-display text-sm font-bold text-slate-100 truncate">
            {hydratedItem.title}{' '}
            <span className="text-amber-400 font-mono text-xs">
              (★ {hydratedItem.imdbRating} · {hydratedItem.imdbId})
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-tv-autofocus="true"
            onClick={() =>
              onPlayMedia(
                hydratedItem,
                hydratedItem.type === 'series' ? selectedSeason : 1,
                hydratedItem.type === 'series' ? selectedEpisode : 1
              )
            }
            className="min-h-[44px] px-5 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors shadow-md whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>
              {hydratedItem.type === 'series'
                ? `Reproducir T${selectedSeason}:E${selectedEpisode}`
                : 'Reproducir Película'}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ficha"
            className="min-h-[44px] min-w-[44px] rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* MAIN SCROLLABLE CONTENT */}
      <div className="max-w-5xl w-full mx-auto pb-28 sm:pb-16 flex flex-col">
        {/* Top Hero Backdrop + Official Vertical Poster (VISIBLE ON ALL SCREENS INCLUDING ANDROID MOBILE!) */}
        <div className="relative w-full overflow-hidden bg-[#111420] border-b border-slate-800/80">
          {/* Background Widescreen Photo */}
          <div className="absolute inset-0 h-full w-full">
            {heroImageSrc ? (
              <img
                src={heroImageSrc}
                alt={hydratedItem.title}
                referrerPolicy="no-referrer"
                onError={() => setBackdropError(true)}
                className="w-full h-full object-cover object-center opacity-40 scale-105 blur-[1px]"
              />
            ) : null}
            <div className="absolute inset-0 bg-gradient-to-t from-[#07080D] via-[#07080D]/75 to-[#07080D]/40" />
          </div>

          {/* Foreground Hero Content: Vertical Poster on Left + Title & Big Play Button on Right */}
          <div className="relative z-10 px-4 sm:px-8 pt-6 pb-7 flex flex-col sm:flex-row items-center sm:items-end gap-5 sm:gap-7">
            {/* Official Vertical IMDb Poster (Visible on both Mobile and Desktop!) */}
            <div
              onClick={() =>
                onPlayMedia(
                  hydratedItem,
                  hydratedItem.type === 'series' ? selectedSeason : 1,
                  hydratedItem.type === 'series' ? selectedEpisode : 1
                )
              }
              className="w-36 sm:w-44 rounded-2xl overflow-hidden border-2 border-white/15 shadow-2xl shrink-0 cursor-pointer relative group"
            >
              <MediaPoster
                item={hydratedItem}
                aspectClass="aspect-[2/3]"
                showTvBadge={hydratedItem.type === 'series'}
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <div className="w-12 h-12 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-xl">
                  <Play className="w-6 h-6 fill-current ml-0.5" />
                </div>
              </div>
            </div>

            {/* Title, Badges, Rating & Primary Play Controls */}
            <div className="flex-1 min-w-0 flex flex-col items-center sm:items-start text-center sm:text-left gap-3">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-xs font-mono tabular-nums">
                <span className="px-2.5 py-1 rounded-md bg-amber-400 text-slate-950 font-extrabold flex items-center gap-1 shadow">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span>IMDb {hydratedItem.imdbRating} / 10</span>
                </span>

                <span className="px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-700 text-slate-100 font-semibold flex items-center gap-1">
                  {hydratedItem.type === 'series' ? (
                    <>
                      <Tv className="w-3.5 h-3.5 text-amber-400" />
                      <span>Serie TV</span>
                    </>
                  ) : (
                    <>
                      <Film className="w-3.5 h-3.5 text-amber-400" />
                      <span>Película</span>
                    </>
                  )}
                </span>

                <span className="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-slate-200">
                  {hydratedItem.year}
                </span>

                <span className="px-2 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-slate-200">
                  {hydratedItem.runtime}
                </span>

                <span className="px-2 py-1 rounded-md bg-slate-900/90 border border-amber-500/30 text-amber-400">
                  {hydratedItem.imdbId}
                </span>

                {/* Live El Sitio real stream quality & availability badge */}
                {vidsrcInfo.available === true && vidsrcInfo.quality && (() => {
                  const q = vidsrcInfo.quality.toUpperCase();
                  const isCam = q.includes('CAM') || q.includes('TS');
                  const isFullHd = q.includes('1080') || q.includes('4K');
                  const isHd = q.includes('720') || q === 'HD';
                  const label = isCam
                    ? `${q} · Calidad cine`
                    : isFullHd
                      ? `${q} Full HD`
                      : isHd
                        ? `${q} HD`
                        : q;
                  const toneClass = isCam
                    ? 'bg-orange-500/20 border-orange-400/70 text-orange-300'
                    : isFullHd
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                      : isHd
                        ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                        : 'bg-slate-800/90 border-slate-600 text-slate-200';
                  return (
                    <span className={`px-2.5 py-1 rounded-md border font-bold ${toneClass}`}>
                      {label}
                    </span>
                  );
                })()}

                {vidsrcInfo.available === true &&
                  hydratedItem.type === 'series' &&
                  typeof vidsrcInfo.totalSeasons === 'number' &&
                  vidsrcInfo.totalSeasons > 0 && (
                    <span className="px-2.5 py-1 rounded-md bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-semibold">
                      {vidsrcInfo.totalSeasons} temp.
                      {typeof vidsrcInfo.totalEpisodes === 'number' && vidsrcInfo.totalEpisodes > 0
                        ? ` · ${vidsrcInfo.totalEpisodes} ep.`
                        : ''}{' '}
                      en El Sitio
                    </span>
                  )}

                {vidsrcInfo.available === false && (
                  <span className="px-2.5 py-1 rounded-md bg-rose-500/20 border border-rose-400/60 text-rose-300 font-bold">
                    No disponible aún en El Sitio
                  </span>
                )}
              </div>

              <ClearLogoTitle
                imdbId={hydratedItem.imdbId}
                title={hydratedItem.title}
                as="h1"
                align="left"
                logoClassName="max-h-16 sm:max-h-24 max-w-[260px] sm:max-w-[380px]"
                className="font-display text-2xl sm:text-4xl font-extrabold text-white tracking-tight leading-tight"
              />

              <p className="text-xs sm:text-sm text-slate-300 font-medium">
                {hydratedItem.genres.join(' • ')}
                {hydratedItem.streamingService ? ` • Catálogo ${hydratedItem.streamingService}` : ''}
              </p>

              {vidsrcInfo.available === false && (
                <p className="text-xs text-rose-200/90 bg-rose-950/50 border border-rose-500/35 rounded-xl px-3.5 py-2 max-w-xl">
                  Este título todavía no figura en el servidor principal de El Sitio. Puedes intentar reproducirlo igual y usar <strong>Cambiar Servidor</strong> (respaldos alternativos) si no inicia.
                </p>
              )}

              {/* Big Action Buttons directly under Title */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() =>
                    onPlayMedia(
                      hydratedItem,
                      hydratedItem.type === 'series' ? selectedSeason : 1,
                      hydratedItem.type === 'series' ? selectedEpisode : 1
                    )
                  }
                  className="w-full sm:w-auto min-h-[52px] px-8 py-3.5 rounded-full bg-white hover:bg-amber-400 text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-xl transition-all active:scale-95"
                >
                  <Play className="w-5 h-5 fill-current" />
                  <span>
                    {watchProgress && watchProgress.progressPercent > 0
                      ? `Continuar Viendo (${watchProgress.progressPercent}%)`
                      : hydratedItem.type === 'series'
                      ? `Ver Ahora T${selectedSeason}:E${selectedEpisode} + Subtítulos`
                      : 'Ver Película Ahora + Subtítulos'}
                  </span>
                </button>

                {hydratedItem.trailerYoutubeId && (
                  <button
                    type="button"
                    onClick={() => setShowTrailer(prev => !prev)}
                    className={`min-h-[48px] px-5 py-3 rounded-full border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                      showTrailer
                        ? 'bg-red-500/20 border-red-400 text-red-200'
                        : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-100'
                    }`}
                  >
                    <Clapperboard className="w-4 h-4 text-amber-400" />
                    <span>{showTrailer ? 'Ocultar Tráiler' : 'Ver Tráiler Oficial'}</span>
                  </button>
                )}

                {favoriteList && (
                  <button
                    type="button"
                    onClick={() => onToggleItemInList(favoriteList.id, hydratedItem.imdbId)}
                    className={`min-h-[48px] px-5 py-3 rounded-full border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                      isInFavorites
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                        : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                  >
                    {isInFavorites ? (
                      <>
                        <Check className="w-4 h-4 text-amber-400" />
                        <span>En Mi Lista ({favoriteList.name})</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4 text-amber-400" />
                        <span>Guardar en Mi Lista</span>
                      </>
                    )}
                  </button>
                )}

                {onSendToTv && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToTv(
                        hydratedItem,
                        hydratedItem.type === 'series' ? selectedSeason : undefined,
                        hydratedItem.type === 'series' ? selectedEpisode : undefined
                      );
                      setSentToTvToast(true);
                      setTimeout(() => setSentToTvToast(false), 2600);
                    }}
                    className={`min-h-[48px] px-5 py-3 rounded-full border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                      sentToTvToast
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                        : 'bg-slate-900/90 hover:bg-slate-800 border-slate-700 text-slate-200'
                    }`}
                  >
                    {sentToTvToast ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>Enviado a tu TV</span>
                      </>
                    ) : (
                      <>
                        <Cast className="w-4 h-4 text-amber-400" />
                        <span>Ver en mi TV</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* BODY SECTIONS: Official Trailer, Photos Showcase, Synopsis, Episodes, Reviews & Similar */}
        <div className="px-4 sm:px-8 pt-6 flex flex-col gap-7">
          {/* 0. OFFICIAL TRAILER PLAYER (100% Fullscreen Overlay on Fire TV, Inline Card on Mobile) */}
          {showTrailer && hydratedItem.trailerYoutubeId && (
            isTvModeActive ? (
              <div
                role="dialog"
                aria-modal="true"
                aria-label={`Tráiler Oficial de ${hydratedItem.title}`}
                className="fixed inset-0 z-[70] w-screen h-screen bg-black flex flex-col overflow-hidden"
              >
                <div className="absolute top-0 left-0 right-0 z-20 px-6 py-4 bg-gradient-to-b from-black/90 via-black/45 to-transparent flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5 text-base font-bold text-white drop-shadow">
                    <Clapperboard className="w-5 h-5 text-amber-400 shrink-0" />
                    <span className="truncate">Tráiler Oficial — {hydratedItem.title}</span>
                  </div>
                  <button
                    type="button"
                    autoFocus
                    data-tv-autofocus="true"
                    onClick={() => setShowTrailer(false)}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-sm font-bold flex items-center gap-2 shrink-0"
                  >
                    <X className="w-4 h-4" />
                    <span>Cerrar Tráiler</span>
                  </button>
                </div>
                <iframe
                  title={`Tráiler Oficial de ${hydratedItem.title}`}
                  src={`https://www.youtube-nocookie.com/embed/${hydratedItem.trailerYoutubeId}?autoplay=1&rel=0&playsinline=1&fs=1&modestbranding=1`}
                  tabIndex={-1}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="bg-[#11141F] border border-amber-500/40 rounded-2xl overflow-hidden shadow-2xl">
                <div className="px-4 sm:px-5 py-3 bg-[#0C0F18] border-b border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-white">
                    <Clapperboard className="w-4 h-4 text-amber-400" />
                    <span>Tráiler Oficial — {hydratedItem.title}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTrailer(false)}
                    className="min-h-[34px] px-3 py-1 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cerrar Tráiler</span>
                  </button>
                </div>
                <div className="aspect-video w-full bg-black">
                  <iframe
                    title={`Tráiler Oficial de ${hydratedItem.title}`}
                    src={`https://www.youtube-nocookie.com/embed/${hydratedItem.trailerYoutubeId}?autoplay=1&rel=0`}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>
            )
          )}

          {/* 1. IMDb-STYLE PHOTO GALLERY ("Fotos y Escenas de la Película/Serie") */}
          <div className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-1 h-6 rounded-full bg-amber-400 shrink-0" />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base sm:text-lg font-bold text-white">
                      Fotos y Escenas ({validGalleryPhotos.length})
                    </h3>
                    {isLoadingGallery && (
                      <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    Galería visual estilo IMDb — toca cualquier foto para verla en pantalla completa.
                  </p>
                </div>
              </div>

              {validGalleryPhotos.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllGallery(prev => !prev)}
                  className="min-h-[36px] px-3.5 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-400 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {showAllGallery
                    ? 'Ver menos'
                    : `Ver todas las fotos (${validGalleryPhotos.length})`}
                </button>
              )}
            </div>

            {validGalleryPhotos.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {visibleGalleryPhotos.map((photo, idx) => (
                  <button
                    key={`${photo.url}-${idx}`}
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="group relative aspect-video rounded-xl overflow-hidden border border-slate-800 bg-slate-950 text-left focus:outline-none focus:ring-2 focus:ring-amber-400"
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenPhotoUrls(prev => ({ ...prev, [photo.url]: true }))
                      }
                      className={`w-full h-full ${
                        photo.isPoster ? 'object-contain bg-slate-950' : 'object-cover'
                      } group-hover:scale-105 transition-transform duration-300`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent opacity-90 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="px-2 py-0.5 rounded bg-black/70 border border-white/10 text-[10px] font-mono text-amber-300">
                          {photo.tag}
                        </span>
                        <span className="w-7 h-7 rounded-full bg-black/60 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Maximize2 className="w-3.5 h-3.5" />
                        </span>
                      </div>
                      <p className="text-[11px] sm:text-xs font-semibold text-white line-clamp-1">
                        {photo.caption}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch">
                <div className="sm:col-span-4 lg:col-span-3 rounded-xl overflow-hidden border border-slate-800 bg-slate-950">
                  <MediaPoster
                    item={hydratedItem}
                    aspectClass="aspect-[2/3]"
                    showTvBadge={hydratedItem.type === 'series'}
                  />
                </div>
                <div className="sm:col-span-8 lg:col-span-9 rounded-xl overflow-hidden border border-slate-800 bg-slate-950 flex items-center justify-center p-6 text-xs text-slate-400">
                  <ImageIcon className="w-5 h-5 text-amber-400 mr-2" />
                  <span>Cargando galería de escenas oficiales de IMDb...</span>
                </div>
              </div>
            )}
          </div>

          {/* 2. SYNOPSIS & TECHNICAL CREDITS */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start bg-[#11141F] border border-slate-800/90 rounded-2xl p-5">
            <div className="lg:col-span-8 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-amber-400 uppercase tracking-wider">
                  Descripción y Sinopsis Completa
                </h3>
                <button
                  type="button"
                  disabled={isTranslatingSynopsis}
                  onClick={async () => {
                    if (translatedSynopsis) {
                      setTranslatedSynopsis(null);
                      return;
                    }
                    const sourceText = (hydratedItem.synopsis || '').trim().slice(0, 5800);
                    if (sourceText.length < 2) return;
                    setIsTranslatingSynopsis(true);
                    try {
                      const targetName =
                        uiLanguage === 'en'
                          ? 'English'
                          : uiLanguage === 'pt'
                          ? 'Portuguese'
                          : 'Español';
                      const res = await fetch('/api/translate/text', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          text: sourceText,
                          targetLanguage: targetName
                        })
                      });
                      if (res.ok) {
                        const data = (await res.json()) as { translatedText?: string };
                        if (data.translatedText) {
                          setTranslatedSynopsis(data.translatedText);
                        }
                      }
                    } catch {
                      // Keep original text on network error
                    } finally {
                      setIsTranslatingSynopsis(false);
                    }
                  }}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  {isTranslatingSynopsis ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Languages className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isTranslatingSynopsis
                      ? UI_STRINGS[uiLanguage].detail.translatingSynopsis
                      : translatedSynopsis
                      ? UI_STRINGS[uiLanguage].detail.originalSynopsis
                      : UI_STRINGS[uiLanguage].detail.translateSynopsis}
                  </span>
                </button>
              </div>
              <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
                {translatedSynopsis || hydratedItem.synopsis}
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col gap-3 text-xs border-t lg:border-t-0 lg:border-l border-slate-800/80 pt-4 lg:pt-0 lg:pl-5">
              <div>
                <span className="text-slate-400 block">Calificación Oficial IMDb:</span>
                <span className="font-mono font-bold text-amber-400 text-base">
                  ★ {hydratedItem.imdbRating} / 10{' '}
                  <span className="text-slate-400 text-xs font-normal">
                    ({hydratedItem.imdbVotes || '240K votos'})
                  </span>
                </span>
              </div>
              {hydratedItem.metascore && (
                <div>
                  <span className="text-slate-400 block">Metascore Crítica:</span>
                  <span className="font-mono font-semibold text-emerald-400">
                    {hydratedItem.metascore} / 100
                  </span>
                </div>
              )}
              {(() => {
                const directorNames = parseCreditNames(hydratedItem.director);
                const writerNames = parseCreditNames(hydratedItem.writer);
                const castNames = parseCreditNames(hydratedItem.cast);

                const renderPersonLinks = (names: string[], role: PersonRoleHint, fallbackText: string) => {
                  if (names.length === 0) {
                    return <span className="text-slate-200 leading-normal">{fallbackText}</span>;
                  }
                  return (
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mt-0.5">
                      {names.map((personName, idx) => (
                        <React.Fragment key={`${role}-${personName}`}>
                          <button
                            type="button"
                            onClick={() => onSelectPerson?.(personName, role)}
                            className="inline-flex items-center text-left font-medium text-amber-300 hover:text-amber-200 underline decoration-amber-400/45 hover:decoration-amber-300 underline-offset-4 transition-colors py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded"
                          >
                            {personName}
                          </button>
                          {idx < names.length - 1 && (
                            <span className="text-slate-600 select-none" aria-hidden="true">
                              ·
                            </span>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  );
                };

                return (
                  <>
                    {hydratedItem.director && (
                      <div>
                        <span className="text-slate-400 block">Dirección / Creadores:</span>
                        {renderPersonLinks(directorNames, 'director', hydratedItem.director)}
                      </div>
                    )}
                    {writerNames.length > 0 && (
                      <div>
                        <span className="text-slate-400 block">Guion / Escritores:</span>
                        {renderPersonLinks(writerNames, 'writer', hydratedItem.writer || '')}
                      </div>
                    )}
                    <div>
                      <span className="text-slate-400 block">Reparto Principal:</span>
                      {renderPersonLinks(castNames, 'cast', hydratedItem.cast)}
                    </div>
                    {(directorNames.length > 0 || castNames.length > 0 || writerNames.length > 0) && (
                      <p className="text-[11px] text-slate-500 pt-1">
                        Toca cualquier nombre para ver su biografía de Wikipedia y sus producciones.
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          </div>

          {/* 3. SERIES SEASONS & EPISODES SELECTOR (If TV Series) */}
          {hydratedItem.type === 'series' &&
            (() => {
              const watchedSet = new Set(watchedEpisodeKeys);
              const watchedInSeasonCount = seasonEpisodes.filter(ep =>
                watchedSet.has(`S${selectedSeason}E${ep.episode}`)
              ).length;
              const nextUnwatchedEp = seasonEpisodes.find(
                ep => !watchedSet.has(`S${selectedSeason}E${ep.episode}`)
              );

              const selectedRange = seriesEpisodeIndex.seasonRanges[selectedSeason];
              const showGlobalNumbers = availableSeasons.length > 1 && seriesEpisodeIndex.totalEpisodes > 1;
              const trimmedEpQuery = episodeSearchQuery.trim();

              return (
                <div className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Tv className="w-5 h-5 text-amber-400 shrink-0" />
                      <div>
                        <h3 className="font-display text-base sm:text-lg font-bold text-white">
                          Temporadas y Episodios ({hydratedItem.title})
                        </h3>
                        <p className="text-xs text-slate-400">
                          {isLoadingSeasons
                            ? 'Cargando todas las temporadas y episodios oficiales...'
                            : `${availableSeasons.length} ${availableSeasons.length === 1 ? 'temporada' : 'temporadas'}${
                                seriesEpisodeIndex.totalEpisodes > 0
                                  ? ` · ${seriesEpisodeIndex.totalEpisodes} episodios`
                                  : ''
                              } · Temporada ${selectedSeason}${
                                showGlobalNumbers && selectedRange
                                  ? ` (#${selectedRange.start}–${selectedRange.end})`
                                  : ''
                              } (${watchedInSeasonCount}/${seasonEpisodes.length} vistos)`}
                        </p>
                      </div>
                    </div>

                    {nextUnwatchedEp && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEpisode(nextUnwatchedEp.episode);
                          onPlayMedia(hydratedItem, selectedSeason, nextUnwatchedEp.episode);
                        }}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                      >
                        <SkipForward className="w-4 h-4" />
                        <span>
                          Siguiente sin ver (T{selectedSeason}:E{nextUnwatchedEp.episode})
                        </span>
                      </button>
                    )}

                    {/* Season Completion Progress Bar + Live Next Episode Countdown */}
                    {(seasonEpisodes.length > 0 || nextEpInfo?.nextEpisode || nextEpInfo?.showStatus) && (
                      <div className="w-full flex flex-col gap-2 pt-1">
                        {seasonEpisodes.length > 0 && (
                          <div className="flex items-center gap-3">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-900 overflow-hidden">
                              <div
                                className="h-full bg-emerald-400 transition-all"
                                style={{
                                  width: `${Math.round(
                                    (watchedInSeasonCount / Math.max(1, seasonEpisodes.length)) * 100
                                  )}%`
                                }}
                              />
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                              {Math.round(
                                (watchedInSeasonCount / Math.max(1, seasonEpisodes.length)) * 100
                              )}
                              % T{selectedSeason}
                            </span>
                          </div>
                        )}

                        {(nextEpInfo?.nextEpisode || nextEpInfo?.showStatus) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                            {nextEpInfo.nextEpisode && (
                              <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
                                <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  Próximo episodio:{' '}
                                  {nextEpInfo.nextEpisode.season
                                    ? `T${nextEpInfo.nextEpisode.season}:E${nextEpInfo.nextEpisode.episode}`
                                    : `Ep. ${nextEpInfo.nextEpisode.episode}`}
                                  {nextEpInfo.nextEpisode.name
                                    ? ` «${nextEpInfo.nextEpisode.name}»`
                                    : ''}{' '}
                                  · {nextEpInfo.nextEpisode.label}
                                </span>
                              </span>
                            )}
                            {nextEpInfo.showStatus && (
                              <span className="text-slate-400 font-mono text-[11px]">
                                Estado: {nextEpInfo.showStatus}
                                {nextEpInfo.network ? ` · ${nextEpInfo.network}` : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Universal Quick Episode Jump & Cross-Season Search (Absolute #, T17E92, or Title) */}
                    {seriesEpisodeIndex.totalEpisodes > 1 && (
                      <div className="w-full flex flex-col gap-2">
                        <div className="relative flex items-center">
                          <Search className="w-4 h-4 text-amber-400/90 absolute left-3.5 pointer-events-none" />
                          <input
                            type="text"
                            value={episodeSearchQuery}
                            onChange={e => setEpisodeSearchQuery(e.target.value)}
                            onKeyDown={e => {
                              if (e.key === 'Enter' && episodeSearchMatches.length > 0) {
                                e.preventDefault();
                                const top = episodeSearchMatches[0];
                                setSelectedSeason(top.season);
                                setSelectedEpisode(top.episode);
                              }
                            }}
                            placeholder={
                              showGlobalNumbers
                                ? `Ir al cap. # (1–${seriesEpisodeIndex.totalEpisodes}, ej. 720 o T17E92) o buscar título...`
                                : 'Buscar episodio por número o título...'
                            }
                            aria-label="Buscar episodio por número global, temporada o título"
                            className="w-full min-h-[42px] pl-10 pr-10 py-2 rounded-xl bg-slate-950/90 border border-slate-800 focus:border-amber-500/80 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
                          />
                          {trimmedEpQuery && (
                            <button
                              type="button"
                              onClick={() => setEpisodeSearchQuery('')}
                              aria-label="Limpiar búsqueda de episodio"
                              className="absolute right-2.5 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {trimmedEpQuery && (
                          <div className="rounded-xl bg-slate-950/95 border border-amber-500/35 p-3 flex flex-col gap-2">
                            {episodeSearchMatches.length === 0 ? (
                              <p className="text-xs text-slate-400">
                                Sin coincidencias para «{trimmedEpQuery}». Prueba con un número del 1 al{' '}
                                {seriesEpisodeIndex.totalEpisodes}, un código como T2E5 o una palabra del título.
                              </p>
                            ) : (
                              <>
                                <p className="text-[11px] font-semibold text-amber-300">
                                  {episodeSearchMatches[0].matchKind === 'exact_number'
                                    ? 'Coincidencia por número corrido (incluye vecinos ±1 por si hay especiales):'
                                    : `${episodeSearchMatches.length} ${
                                        episodeSearchMatches.length === 1 ? 'resultado encontrado' : 'resultados encontrados'
                                      } en todas las temporadas:`}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-0.5">
                                  {episodeSearchMatches.map(match => {
                                    const isExactHit =
                                      match.matchKind === 'exact_number' ||
                                      match.matchKind === 'season_episode';
                                    return (
                                      <div
                                        key={`search-${match.season}-${match.episode}`}
                                        className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                                          isExactHit
                                            ? 'bg-amber-500/15 border-amber-400/70'
                                            : 'bg-slate-900/90 border-slate-800'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedSeason(match.season);
                                            setSelectedEpisode(match.episode);
                                            setEpisodeSearchQuery('');
                                          }}
                                          className="min-w-0 flex-1 text-left"
                                        >
                                          <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-amber-400">
                                            <span>
                                              T{match.season}:E{match.episode}
                                            </span>
                                            {showGlobalNumbers && (
                                              <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-200 font-bold">
                                                #{match.absoluteNumber}
                                              </span>
                                            )}
                                            {match.duration && (
                                              <span className="text-slate-400">· {match.duration}</span>
                                            )}
                                          </div>
                                          <p className="text-xs font-bold text-white truncate mt-0.5">
                                            {match.title}
                                          </p>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedSeason(match.season);
                                            setSelectedEpisode(match.episode);
                                            onPlayMedia(hydratedItem, match.season, match.episode);
                                          }}
                                          className="min-h-[34px] px-3 py-1 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] flex items-center gap-1 shrink-0"
                                        >
                                          <Play className="w-3 h-3 fill-current" />
                                          <span>Ver</span>
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="w-full flex items-center gap-2 overflow-x-auto pb-1.5">
                      {availableSeasons.map(sNum => {
                        const epCount = hydratedItem.seasons?.[sNum]?.length;
                        const sRange = seriesEpisodeIndex.seasonRanges[sNum];
                        return (
                          <button
                            key={sNum}
                            type="button"
                            onClick={() => {
                              setSelectedSeason(sNum);
                              setSelectedEpisode(1);
                            }}
                            className={`min-h-[40px] px-4 py-1.5 rounded-full text-xs font-bold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                              selectedSeason === sNum
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                            }`}
                          >
                            <span>Temporada {sNum}</span>
                            {showGlobalNumbers && sRange ? (
                              <span
                                className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full ${
                                  selectedSeason === sNum
                                    ? 'bg-slate-950/20 text-slate-950'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                #{sRange.start}–{sRange.end}
                              </span>
                            ) : epCount ? (
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                                  selectedSeason === sNum
                                    ? 'bg-slate-950/20 text-slate-950'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {epCount}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
                    {seasonEpisodes.map(ep => {
                      const isCurrentSelected = ep.episode === selectedEpisode;
                      const isWatched = watchedSet.has(`S${selectedSeason}E${ep.episode}`);
                      const absNum =
                        seriesEpisodeIndex.absoluteByKey[`${selectedSeason}:${ep.episode}`];
                      return (
                        <div
                          key={ep.episode}
                          className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-2.5 transition-colors group ${
                            isCurrentSelected
                              ? 'bg-amber-500/15 border-amber-500 text-white'
                              : isWatched
                              ? 'bg-emerald-950/25 hover:bg-emerald-950/40 border-emerald-800/60 text-slate-200'
                              : 'bg-slate-950/80 hover:bg-slate-900 border-slate-800/90 text-slate-200'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEpisode(ep.episode);
                              onPlayMedia(hydratedItem, selectedSeason, ep.episode);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center flex-wrap gap-1.5 text-xs font-mono tabular-nums text-amber-400">
                              <span>
                                T{selectedSeason} • Episodio {ep.episode}
                              </span>
                              {showGlobalNumbers && absNum ? (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[11px] font-bold">
                                  #{absNum}
                                </span>
                              ) : null}
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-400">{ep.duration || '52m'}</span>
                              {isWatched && (
                                <span className="text-emerald-400 font-semibold">· Visto</span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-white truncate mt-0.5 group-hover:text-amber-300">
                              {ep.title}
                            </p>
                            {ep.overview && (
                              <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                                {ep.overview}
                              </p>
                            )}
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {onToggleEpisodeWatched && (
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleEpisodeWatched(
                                    hydratedItem.imdbId,
                                    selectedSeason,
                                    ep.episode
                                  )
                                }
                                title={isWatched ? 'Marcar como no visto' : 'Marcar capítulo visto'}
                                aria-label={
                                  isWatched
                                    ? `Desmarcar episodio ${ep.episode} como visto`
                                    : `Marcar episodio ${ep.episode} como visto`
                                }
                                className={`min-h-[36px] min-w-[36px] rounded-full border flex items-center justify-center transition-colors ${
                                  isWatched
                                    ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                                    : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-400 hover:text-emerald-300'
                                }`}
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEpisode(ep.episode);
                                onPlayMedia(hydratedItem, selectedSeason, ep.episode);
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 shrink-0"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Ver</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

          {/* 3B. EXTRAS, MAKING OF, INTERVIEWS, MULTI-RATINGS, POST-CREDITS, AWARDS & SOUNDTRACK */}
          <MediaExtrasSection item={hydratedItem} />

          {/* 4. SIMILAR & RECOMMENDED TITLES (Live Paginated IMDb + Same-Saga Engine — prominent above reviews) */}
          {onSelectMedia && (
            <SimilarTitlesSection
              item={hydratedItem}
              catalog={catalog}
              sagas={sagas}
              variant="detail"
              onSelectMedia={nextItem => {
                if (onUpdateCatalogItem) onUpdateCatalogItem(nextItem);
                onSelectMedia(nextItem);
              }}
              onOpenQuickActions={nextItem => {
                if (onUpdateCatalogItem) onUpdateCatalogItem(nextItem);
                if (onOpenQuickActions) onOpenQuickActions(nextItem);
              }}
              onRegisterCatalogItems={onRegisterCatalogItems}
            />
          )}

          {/* 5. REAL LIVE FEATURED IMDb USER REVIEWS & COMMENTS */}
          <div className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <MessageSquareQuote className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-white">
                    Opiniones Destacadas de IMDb ({reviews.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    {reviewsTotal > 0
                      ? `Selección real de ${reviewsTotal.toLocaleString('es-ES')} reseñas públicas en IMDb sobre ${hydratedItem.title}.`
                      : `Opiniones públicas reales de usuarios en IMDb sobre ${hydratedItem.title}.`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {reviews.length > 0 && (
                  <button
                    type="button"
                    onClick={handleTranslateReviewsToSpanish}
                    disabled={isTranslatingReviews}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    {isTranslatingReviews ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                        <span>Traduciendo...</span>
                      </>
                    ) : (
                      <>
                        <Languages className="w-3.5 h-3.5 text-amber-400" />
                        <span>Traducir Comentarios a Español</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowAddComment(prev => !prev)}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-300 transition-colors whitespace-nowrap shrink-0"
                >
                  + Añadir Mi Opinión
                </button>
              </div>
            </div>

            {showAddComment && (
              <form
                onSubmit={handleAddPersonalReview}
                className="p-4 rounded-2xl bg-slate-950 border border-amber-500/40 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-200">
                    Escribir Reseña sobre {hydratedItem.title}
                  </span>
                  <label className="flex items-center gap-2 text-xs text-slate-300 font-mono">
                    <span>Tu Nota:</span>
                    <select
                      value={newCommentRating}
                      onChange={e => setNewCommentRating(Number(e.target.value))}
                      className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-amber-400 font-bold"
                    >
                      {[10, 9, 8, 7, 6, 5].map(n => (
                        <option key={n} value={n}>
                          ★ {n} / 10
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <input
                  type="text"
                  value={newCommentHeadline}
                  onChange={e => setNewCommentHeadline(e.target.value)}
                  placeholder="Titular de tu opinión"
                  className="min-h-[42px] px-3.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-100"
                />
                <textarea
                  rows={3}
                  value={newCommentBody}
                  onChange={e => setNewCommentBody(e.target.value)}
                  placeholder="Escribe aquí tu comentario..."
                  className="p-3.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-100"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddComment(false)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 text-xs text-slate-400"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="min-h-[38px] px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold"
                  >
                    Guardar Nota
                  </button>
                </div>
              </form>
            )}

            {isLoadingReviews ? (
              <div className="py-8 flex items-center justify-center gap-2.5 text-xs text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                <span>Cargando opiniones destacadas reales de IMDb...</span>
              </div>
            ) : reviews.length === 0 ? (
              <div className="py-6 px-4 rounded-xl bg-slate-950/70 border border-slate-800/80 text-center text-xs text-slate-400">
                IMDb todavía no registra opiniones públicas de usuarios para este título. Puedes añadir tu propia nota personal arriba.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {reviews.map(rev => {
                  const isSpoilerHidden = Boolean(rev.spoiler && !revealedSpoilers[rev.id]);
                  const isLong = rev.body.length > 440;
                  const isExpanded = Boolean(expandedReviews[rev.id]);
                  const displayBody =
                    isLong && !isExpanded ? `${rev.body.slice(0, 440).trim()}…` : rev.body;

                  return (
                    <div
                      key={rev.id}
                      className="p-4 rounded-xl bg-slate-950/90 border border-slate-800/90 flex flex-col justify-between gap-3"
                    >
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          {rev.rating > 0 ? (
                            <span className="px-2 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 text-amber-300 font-mono text-xs font-bold flex items-center gap-1">
                              <Star className="w-3 h-3 fill-current" />
                              <span>{rev.rating} / 10</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-slate-300 font-mono text-[11px] font-semibold">
                              Reseña IMDb
                            </span>
                          )}
                          <span className="text-[11px] font-mono text-slate-400 truncate max-w-[65%]">
                            {rev.author} · {rev.date}
                          </span>
                        </div>

                        <h4 className="font-display text-sm font-bold text-slate-100 leading-snug">
                          “{rev.headline}”
                        </h4>

                        {isSpoilerHidden ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSpoilers(prev => ({ ...prev, [rev.id]: true }))
                            }
                            className="self-start mt-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35 text-xs font-semibold text-amber-300 transition-colors"
                          >
                            Contiene spoilers · Pulsa para leer
                          </button>
                        ) : (
                          <>
                            <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                              {displayBody}
                            </p>
                            {isLong && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedReviews(prev => ({
                                    ...prev,
                                    [rev.id]: !prev[rev.id]
                                  }))
                                }
                                className="self-start text-[11px] font-semibold text-amber-400 hover:text-amber-300 transition-colors"
                              >
                                {isExpanded ? 'Ver menos' : 'Leer reseña completa'}
                              </button>
                            )}
                          </>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-slate-800/70 flex items-center gap-1.5 text-[11px] text-slate-400">
                        <ThumbsUp className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>{rev.helpfulCount}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* FIXED BOTTOM QUICK-ACTION BAR ON MOBILE SO USER NEVER GETS STUCK */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0A0C14]/95 backdrop-blur-md border-t border-slate-800 px-4 py-3 flex items-center gap-3 shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 font-semibold text-xs flex items-center justify-center gap-1.5 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 text-amber-400" />
          <span>Volver Atrás</span>
        </button>

        <button
          type="button"
          onClick={() =>
            onPlayMedia(
              hydratedItem,
              hydratedItem.type === 'series' ? selectedSeason : 1,
              hydratedItem.type === 'series' ? selectedEpisode : 1
            )
          }
          className="flex-1 min-h-[46px] px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 shadow-lg"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>
            {hydratedItem.type === 'series'
              ? `Reproducir T${selectedSeason}:E${selectedEpisode}`
              : 'Reproducir Película Ahora'}
          </span>
        </button>
      </div>

      {/* FULL-SCREEN IMDb PHOTO LIGHTBOX VIEWER */}
      {lightboxIndex !== null && validGalleryPhotos[lightboxIndex] && (
        <div
          onClick={() => setLightboxIndex(null)}
          className="fixed inset-0 z-[60] bg-black/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-mono text-xs font-extrabold shrink-0">
                {lightboxIndex + 1} / {validGalleryPhotos.length}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 text-xs font-mono shrink-0">
                {validGalleryPhotos[lightboxIndex].tag}
              </span>
              <p className="text-xs sm:text-sm font-semibold text-white truncate">
                {validGalleryPhotos[lightboxIndex].caption}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLightboxIndex(null)}
              className="min-h-[42px] px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <X className="w-4 h-4" />
              <span>Cerrar</span>
            </button>
          </div>

          <div
            onClick={e => e.stopPropagation()}
            className="relative flex-1 my-4 flex items-center justify-center min-h-0"
          >
            {validGalleryPhotos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex(
                    (lightboxIndex - 1 + validGalleryPhotos.length) %
                      validGalleryPhotos.length
                  )
                }
                aria-label="Foto anterior"
                className="absolute left-0 sm:left-2 z-10 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-950/85 hover:bg-amber-500 text-white hover:text-slate-950 border border-slate-700 flex items-center justify-center shadow-2xl transition-colors"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              src={validGalleryPhotos[lightboxIndex].url}
              alt={validGalleryPhotos[lightboxIndex].caption}
              referrerPolicy="no-referrer"
              className="max-h-[75vh] max-w-full rounded-xl object-contain shadow-2xl border border-slate-800"
            />

            {validGalleryPhotos.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIndex((lightboxIndex + 1) % validGalleryPhotos.length)
                }
                aria-label="Siguiente foto"
                className="absolute right-0 sm:right-2 z-10 w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-slate-950/85 hover:bg-amber-500 text-white hover:text-slate-950 border border-slate-700 flex items-center justify-center shadow-2xl transition-colors"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          {/* Mini Thumbnail Filmstrip inside Lightbox */}
          <div
            onClick={e => e.stopPropagation()}
            className="flex items-center justify-center gap-2 overflow-x-auto pb-1"
          >
            {validGalleryPhotos.map((p, i) => (
              <button
                key={`${p.url}-${i}`}
                type="button"
                onClick={() => setLightboxIndex(i)}
                className={`w-16 h-10 sm:w-20 sm:h-12 rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                  i === lightboxIndex
                    ? 'border-amber-400 scale-105 opacity-100'
                    : 'border-transparent opacity-55 hover:opacity-90'
                }`}
              >
                <img
                  src={p.url}
                  alt={p.caption}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
