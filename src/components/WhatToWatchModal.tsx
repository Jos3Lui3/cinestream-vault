import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Dices,
  Film,
  Heart,
  Info,
  Play,
  RotateCcw,
  Sparkles,
  Tv,
  Users,
  X
} from 'lucide-react';
import { CustomList } from '../../server';
import { MediaItem } from '../data/imdbCatalog';
import { isItemAllowedInKidsMode } from '../utils/profiles';
import { MediaPoster } from './MediaPoster';

type SourceFilter = 'all' | 'lists' | 'movies' | 'series';
type MoodFilter = 'any' | 'action' | 'comedy' | 'mind' | 'drama' | 'short' | 'top';
type RouletteMode = 'wheel' | 'couple';

// Client-side cache for the full live catalog pool so reopening the roulette is instant
const CLIENT_ROULETTE_POOL_TTL_MS = 15 * 60 * 1000;
let cachedLiveRoulettePool: { expiresAt: number; items: MediaItem[] } | null = null;

interface WhatToWatchModalProps {
  catalog: MediaItem[];
  customLists: CustomList[];
  watchedIds?: Set<string>;
  isKidsMode?: boolean;
  onClose: () => void;
  onPlayMedia: (item: MediaItem) => void;
  onSelectMediaDetail: (item: MediaItem) => void;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseRuntimeMinutes(runtime?: string): number | null {
  if (!runtime) return null;
  const clean = runtime.toLowerCase().trim();
  if (!clean || clean === 'n/a') return null;

  const hMatch = clean.match(/(\d+)\s*h/);
  const mMatch = clean.match(/(\d+)\s*m/);
  if (hMatch || mMatch) {
    const total = (hMatch ? Number(hMatch[1]) * 60 : 0) + (mMatch ? Number(mMatch[1]) : 0);
    return total > 0 ? total : null;
  }
  const plain = clean.match(/\b(\d{2,3})\b/);
  if (plain) {
    const n = Number(plain[1]);
    return n > 0 && n < 600 ? n : null;
  }
  return null;
}

function parseImdbRating(rating?: string): number {
  if (!rating) return 0;
  const match = String(rating).match(/\d+(?:[.,]\d+)?/);
  if (!match) return 0;
  const val = parseFloat(match[0].replace(',', '.'));
  return Number.isFinite(val) && val <= 10 ? val : 0;
}

function matchesMood(item: MediaItem, mood: MoodFilter): boolean {
  if (mood === 'any') return true;
  const genresNorm = normalizeText((item.genres || []).join(' '));
  const rating = parseImdbRating(item.imdbRating);

  if (mood === 'top') {
    return rating >= 8.0;
  }

  if (mood === 'short') {
    const mins = parseRuntimeMinutes(item.runtime);
    if (item.type === 'series') {
      // Only short-episode series (sitcoms, anime <= 38m/ep), NOT 60-min dramas
      return mins !== null && mins >= 10 && mins <= 38;
    }
    return mins !== null && mins >= 35 && mins <= 108;
  }

  if (mood === 'action') {
    return /\b(accion|action|aventura|adventure|guerra|war|western|superher|artes marciales)\b/.test(
      genresNorm
    );
  }

  if (mood === 'comedy') {
    const isLight = /\b(comedia|comedy|animacion|animation|familiar|family)\b/.test(genresNorm);
    const isDarkHorror = /\b(terror|horror)\b/.test(genresNorm);
    return isLight && !isDarkHorror;
  }

  if (mood === 'mind') {
    return /\b(misterio|mystery|suspenso|thriller|ciencia ficcion|sci-fi|crimen|crime|psicolog|terror|horror)\b/.test(
      genresNorm
    );
  }

  if (mood === 'drama') {
    const isDramatic = /\b(drama|biografia|biography|historia|history|belico)\b/.test(genresNorm);
    const isLightComedy = /\b(comedia|comedy|animacion|animation)\b/.test(genresNorm);
    return isDramatic && !isLightComedy;
  }

  return true;
}

function shufflePick<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, count);
}

const SOURCE_OPTIONS: Array<{ id: SourceFilter; label: string }> = [
  { id: 'all', label: 'Todo el catálogo' },
  { id: 'movies', label: 'Películas' },
  { id: 'series', label: 'Series' },
  { id: 'lists', label: 'Mis listas' }
];

const MOOD_OPTIONS: Array<{ id: MoodFilter; label: string }> = [
  { id: 'any', label: 'Sorpréndeme' },
  { id: 'top', label: 'Joyas (8.0+)' },
  { id: 'action', label: 'Adrenalina' },
  { id: 'comedy', label: 'Risas y ligero' },
  { id: 'mind', label: 'Misterio / Mente' },
  { id: 'drama', label: 'Drama intenso' },
  { id: 'short', label: 'Cortas (< 108m)' }
];

export const WhatToWatchModal: React.FC<WhatToWatchModalProps> = ({
  catalog,
  customLists,
  watchedIds,
  isKidsMode = false,
  onClose,
  onPlayMedia,
  onSelectMediaDetail
}) => {
  const [mode, setMode] = useState<RouletteMode>('wheel');
  const [source, setSource] = useState<SourceFilter>('all');
  const [mood, setMood] = useState<MoodFilter>('any');
  const [excludeWatched, setExcludeWatched] = useState<boolean>(false);

  // Full live catalog pool fetched from /api/catalog/roulette-pool (hundreds/1000+ titles)
  const [livePool, setLivePool] = useState<MediaItem[]>(() =>
    cachedLiveRoulettePool && cachedLiveRoulettePool.expiresAt > Date.now()
      ? cachedLiveRoulettePool.items
      : []
  );
  const [isLoadingFullCatalog, setIsLoadingFullCatalog] = useState<boolean>(
    () => !(cachedLiveRoulettePool && cachedLiveRoulettePool.expiresAt > Date.now())
  );

  useEffect(() => {
    if (cachedLiveRoulettePool && cachedLiveRoulettePool.expiresAt > Date.now()) {
      setLivePool(cachedLiveRoulettePool.items);
      setIsLoadingFullCatalog(false);
      return;
    }
    let cancelled = false;
    setIsLoadingFullCatalog(true);
    fetch('/api/catalog/roulette-pool')
      .then(res => (res.ok ? res.json() : null))
      .then((data: { items?: MediaItem[] } | null) => {
        if (cancelled) return;
        const fetched = Array.isArray(data?.items) ? data.items : [];
        if (fetched.length > 0) {
          cachedLiveRoulettePool = {
            expiresAt: Date.now() + CLIENT_ROULETTE_POOL_TTL_MS,
            items: fetched
          };
          setLivePool(fetched);
        }
      })
      .catch(() => {
        // Keep local catalog gracefully if offline
      })
      .finally(() => {
        if (!cancelled) setIsLoadingFullCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Wheel state
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [reelItem, setReelItem] = useState<MediaItem | null>(null);
  const [winner, setWinner] = useState<MediaItem | null>(null);
  const spinTimersRef = useRef<number[]>([]);
  const spinRunIdRef = useRef<number>(0);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  // Couple / Family 30-second voting state
  const [voteDeck, setVoteDeck] = useState<MediaItem[]>([]);
  const [votePhase, setVotePhase] = useState<'setup' | 'p1' | 'handoff' | 'p2' | 'results'>('setup');
  const [voteIndex, setVoteIndex] = useState<number>(0);
  const [p1Likes, setP1Likes] = useState<string[]>([]);
  const [p2Likes, setP2Likes] = useState<string[]>([]);

  // Deduplicated full catalog (local + live roulette pool, case-insensitive imdbId, Kids Mode safe)
  const uniqueCatalog = useMemo(() => {
    const seen = new Set<string>();
    const out: MediaItem[] = [];
    const appendItems = (list: MediaItem[]) => {
      for (const item of list) {
        if (!item?.imdbId || !item?.title) continue;
        const key = item.imdbId.toLowerCase();
        if (seen.has(key)) continue;
        if (isKidsMode && !isItemAllowedInKidsMode(item.genres, item.contentRating)) continue;
        seen.add(key);
        out.push(item);
      }
    };
    appendItems(catalog);
    appendItems(livePool);
    return out;
  }, [catalog, livePool, isKidsMode]);

  const listItemIds = useMemo(() => {
    const set = new Set<string>();
    for (const l of customLists) {
      for (const id of l.itemIds || []) {
        if (id) set.add(id.toLowerCase());
      }
    }
    return set;
  }, [customLists]);

  const normalizedWatchedIds = useMemo(() => {
    const set = new Set<string>();
    if (watchedIds) {
      watchedIds.forEach(id => {
        if (id) set.add(id.toLowerCase());
      });
    }
    return set;
  }, [watchedIds]);

  const candidatePool = useMemo(() => {
    return uniqueCatalog.filter(item => {
      const idLower = item.imdbId.toLowerCase();
      if (source === 'lists' && !listItemIds.has(idLower)) return false;
      if (source === 'movies' && item.type !== 'movie') return false;
      if (source === 'series' && item.type !== 'series') return false;
      if (excludeWatched && normalizedWatchedIds.has(idLower)) return false;
      return matchesMood(item, mood);
    });
  }, [uniqueCatalog, source, mood, excludeWatched, listItemIds, normalizedWatchedIds]);

  const clearSpinTimers = () => {
    spinRunIdRef.current += 1;
    for (const t of spinTimersRef.current) {
      window.clearTimeout(t);
    }
    spinTimersRef.current = [];
  };

  // Unmount-only cleanup & topmost-only Escape key handler (NEVER cancel spin timers on parent re-renders
  // and NEVER close the roulette while Detail/Player modal is stacked on top!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const dialogs = document.querySelectorAll('[role="dialog"]');
        if (dialogs.length > 0 && dialogs[dialogs.length - 1] !== modalRootRef.current) {
          return;
        }
        e.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearSpinTimers();
    };
  }, []);

  const handleSpin = (overridePool?: MediaItem[]) => {
    const activePool = overridePool ?? candidatePool;
    if (activePool.length === 0) return;

    clearSpinTimers();
    const runId = spinRunIdRef.current;

    const poolSnapshot = [...activePool];
    // Avoid picking the exact same title twice in a row when multiple options exist
    const nonRepeatPool =
      winner && poolSnapshot.length > 1
        ? poolSnapshot.filter(item => item.imdbId.toLowerCase() !== winner.imdbId.toLowerCase())
        : poolSnapshot;
    const chosenPool = nonRepeatPool.length > 0 ? nonRepeatPool : poolSnapshot;
    const chosen = chosenPool[Math.floor(Math.random() * chosenPool.length)];

    // If only 1 candidate matches the filter, reveal it immediately without fake spinning
    if (poolSnapshot.length === 1) {
      setIsSpinning(false);
      setReelItem(chosen);
      setWinner(chosen);
      return;
    }

    setIsSpinning(true);
    setWinner(null);
    setReelItem(poolSnapshot[Math.floor(Math.random() * poolSnapshot.length)]);

    const steps = 9;
    let elapsed = 0;

    for (let i = 0; i < steps; i++) {
      const delay = 55 + Math.round(Math.pow(i, 1.45) * 8);
      elapsed += delay;
      const timerId = window.setTimeout(() => {
        if (spinRunIdRef.current !== runId) return;
        if (i === steps - 1) {
          spinTimersRef.current = [];
          setReelItem(chosen);
          setWinner(chosen);
          setIsSpinning(false);
        } else {
          const randomPreview = poolSnapshot[Math.floor(Math.random() * poolSnapshot.length)];
          setReelItem(randomPreview);
        }
      }, elapsed);
      spinTimersRef.current.push(timerId);
    }
  };

  const applyFilterReset = () => {
    clearSpinTimers();
    setIsSpinning(false);
    setWinner(null);
    setReelItem(null);
  };

  const handleStartCoupleVote = () => {
    if (candidatePool.length < 2) return;
    clearSpinTimers();
    setIsSpinning(false);
    const deck = shufflePick(candidatePool, Math.min(6, candidatePool.length));
    setVoteDeck(deck);
    setP1Likes([]);
    setP2Likes([]);
    setVoteIndex(0);
    setVotePhase('p1');
  };

  const handleCastVote = (liked: boolean) => {
    const current = voteDeck[voteIndex];
    if (!current) return;
    if (votePhase === 'p1') {
      if (liked) setP1Likes(prev => [...prev, current.imdbId]);
      if (voteIndex + 1 < voteDeck.length) {
        setVoteIndex(voteIndex + 1);
      } else {
        setVoteIndex(0);
        setVotePhase('handoff');
      }
    } else if (votePhase === 'p2') {
      if (liked) setP2Likes(prev => [...prev, current.imdbId]);
      if (voteIndex + 1 < voteDeck.length) {
        setVoteIndex(voteIndex + 1);
      } else {
        setVotePhase('results');
      }
    }
  };

  const coupleMatches = useMemo(() => {
    const p2Set = new Set(p2Likes);
    return voteDeck.filter(item => p1Likes.includes(item.imdbId) && p2Set.has(item.imdbId));
  }, [voteDeck, p1Likes, p2Likes]);

  const coupleFallbackPick = useMemo(() => {
    if (coupleMatches.length > 0) return coupleMatches[0];
    const anyLiked = voteDeck.filter(
      item => p1Likes.includes(item.imdbId) || p2Likes.includes(item.imdbId)
    );
    return anyLiked[0] || voteDeck[0] || null;
  }, [coupleMatches, voteDeck, p1Likes, p2Likes]);

  const activeDisplay = winner || reelItem;
  const hasFiltersApplied = source !== 'all' || mood !== 'any' || excludeWatched;

  return (
    <div
      ref={modalRootRef}
      role="dialog"
      aria-modal="true"
      aria-label="¿Qué vemos hoy?"
      data-tv-modal="true"
      className="fixed inset-0 z-40 bg-black/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 overflow-hidden"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl rounded-3xl bg-[#0D1019] border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800/80 flex items-center justify-between gap-3 bg-[#111522] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Dices className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-xl font-bold text-white truncate">
                ¿Qué vemos hoy?
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                {isLoadingFullCatalog
                  ? 'Preparando sugerencias...'
                  : 'Elige en segundos con la ruleta o votación rápida'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ruleta"
            className="min-h-[42px] min-w-[42px] rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          ref={scrollBodyRef}
          className="p-4 sm:p-6 overflow-y-auto flex-1 flex flex-col gap-4"
        >
          {/* Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setMode('wheel');
                  setVotePhase('setup');
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  mode === 'wheel'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Dices className="w-4 h-4" />
                <span>Ruleta Clásica</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  clearSpinTimers();
                  setIsSpinning(false);
                  setMode('couple');
                  setVotePhase('setup');
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  mode === 'couple'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Pareja / Familia</span>
              </button>
            </div>

            {hasFiltersApplied && (
              <button
                type="button"
                onClick={() => {
                  applyFilterReset();
                  setSource('all');
                  setMood('any');
                  setExcludeWatched(false);
                }}
                className="min-h-[34px] px-3 py-1 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-amber-300 transition-colors"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          {/* Compact Filter Strip (shown in wheel mode and couple setup) */}
          {(mode === 'wheel' || votePhase === 'setup') && (
            <div className="flex flex-col gap-2.5 bg-[#121624] border border-slate-800/80 rounded-2xl p-3">
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-1 shrink-0">
                  Origen:
                </span>
                {SOURCE_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      applyFilterReset();
                      setSource(opt.id);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      source === opt.id
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-950/90 hover:bg-slate-900 border border-slate-800 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                {normalizedWatchedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      applyFilterReset();
                      setExcludeWatched(prev => !prev);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      excludeWatched
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-950/90 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {excludeWatched ? 'Sin ver: Sí' : 'Ocultar vistos'}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-2 border-t border-slate-800/70 pb-0.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-1 shrink-0">
                  Ambiente:
                </span>
                {MOOD_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      applyFilterReset();
                      setMood(opt.id);
                    }}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      mood === opt.id
                        ? 'bg-slate-100 text-slate-950 font-bold'
                        : 'bg-slate-950/90 hover:bg-slate-900 border border-slate-800 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* MODE 1: CLASSIC ROULETTE */}
          {mode === 'wheel' && (
            <div className="flex flex-col gap-3">
              {candidatePool.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-6 text-center flex flex-col items-center gap-2.5">
                  <p className="text-sm font-semibold text-white">
                    No hay títulos con esta combinación de filtros.
                  </p>
                  <p className="text-xs text-slate-400 max-w-sm">
                    {source === 'lists'
                      ? 'Aún no tienes títulos en «Mis listas» que coincidan con este ambiente.'
                      : 'Prueba cambiando el origen a «Todo» o eligiendo «Sorpréndeme».'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      applyFilterReset();
                      setSource('all');
                      setMood('any');
                      setExcludeWatched(false);
                    }}
                    className="mt-1 min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                  >
                    Restablecer filtros
                  </button>
                </div>
              ) : activeDisplay ? (
                <div
                  className={`relative rounded-3xl overflow-hidden border transition-all duration-200 ${
                    winner
                      ? 'border-amber-400/70 bg-[#121625] shadow-xl shadow-amber-950/20'
                      : 'border-slate-700 bg-slate-950/90'
                  }`}
                >
                  {activeDisplay.backdropUrl && (
                    <img
                      src={activeDisplay.backdropUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                        isSpinning ? 'opacity-20 blur-sm' : 'opacity-25'
                      }`}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-r from-[#0B0E17] via-[#0B0E17]/90 to-[#0B0E17]/65" />

                  <div className="relative z-10 p-4 sm:p-5 flex flex-row sm:grid sm:grid-cols-12 gap-4 sm:gap-5 items-center">
                    <div className="w-[104px] sm:w-full sm:col-span-4 shrink-0">
                      <button
                        type="button"
                        disabled={isSpinning || !winner}
                        onClick={() => {
                          if (winner && !isSpinning) onSelectMediaDetail(winner);
                        }}
                        aria-label={`Ver ficha de ${activeDisplay.title}`}
                        className={`block w-full rounded-2xl overflow-hidden border border-white/15 shadow-2xl transition-transform duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                          isSpinning
                            ? 'scale-95 opacity-80 cursor-default'
                            : 'scale-100 opacity-100 hover:border-amber-400/70 cursor-pointer'
                        }`}
                      >
                        <MediaPoster item={activeDisplay} aspectClass="aspect-[2/3]" />
                      </button>
                    </div>

                    <div className="min-w-0 flex-1 sm:col-span-8 flex flex-col gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-mono text-amber-400">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {isSpinning
                            ? 'Girando la ruleta...'
                            : 'Elección sugerida para esta noche'}
                        </span>
                      </div>

                      <h3
                        onClick={() => {
                          if (winner && !isSpinning) onSelectMediaDetail(winner);
                        }}
                        className={`font-display text-lg sm:text-3xl font-extrabold text-white tracking-tight leading-tight line-clamp-2 ${
                          winner && !isSpinning
                            ? 'cursor-pointer hover:text-amber-300 transition-colors'
                            : ''
                        }`}
                      >
                        {activeDisplay.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm text-slate-300 font-mono tabular-nums">
                        <span className="text-amber-400 font-bold">
                          ★ {activeDisplay.imdbRating}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{activeDisplay.year}</span>
                        <span aria-hidden="true">·</span>
                        <span>{activeDisplay.type === 'series' ? 'Serie TV' : 'Película'}</span>
                        {activeDisplay.runtime && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{activeDisplay.runtime}</span>
                          </>
                        )}
                      </div>

                      {activeDisplay.genres?.length > 0 && (
                        <p className="text-[11px] sm:text-xs text-slate-400 line-clamp-1">
                          {activeDisplay.genres.slice(0, 4).join(' · ')}
                        </p>
                      )}

                      {!isSpinning && activeDisplay.synopsis && (
                        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed line-clamp-3">
                          {activeDisplay.synopsis}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl border border-slate-800 bg-gradient-to-b from-[#131829] to-[#0D1019] p-6 sm:p-8 text-center flex flex-col items-center gap-3">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                    <Dices className="w-7 h-7" />
                  </div>
                  <div className="max-w-md">
                    <h3 className="font-display text-lg sm:text-2xl font-bold text-white">
                      ¿Indeciso sobre qué ver esta noche?
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                      Ajusta los filtros si quieres y pulsa{' '}
                      <strong className="text-white">Girar la Ruleta</strong> para elegir al azar.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MODE 2: COUPLE / FAMILY QUICK VOTE */}
          {mode === 'couple' && (
            <div className="flex flex-col gap-4">
              {votePhase === 'setup' && (
                <div className="rounded-3xl border border-slate-800 bg-[#121624] p-6 text-center flex flex-col items-center gap-3.5">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                    <Users className="w-7 h-7" />
                  </div>
                  <div className="max-w-lg">
                    <h3 className="font-display text-lg sm:text-xl font-bold text-white">
                      Votación Rápida para Dos (30 segundos)
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-400 mt-1.5 leading-relaxed">
                      Elegimos 6 opciones al azar con tus filtros. Primero vota la Persona 1 (Sí o Paso), luego la Persona 2 vota las mismas 6, y les mostramos las coincidencias al instante.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={candidatePool.length < 2}
                    onClick={handleStartCoupleVote}
                    className="min-h-[48px] px-7 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm flex items-center gap-2"
                  >
                    <Heart className="w-4 h-4" />
                    <span>
                      Comenzar Votación ({Math.min(6, candidatePool.length)} candidatas)
                    </span>
                  </button>
                </div>
              )}

              {(votePhase === 'p1' || votePhase === 'p2') && voteDeck[voteIndex] && (
                <div className="rounded-3xl border border-slate-800 bg-[#121624] p-4 sm:p-6 flex flex-col gap-4">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-amber-400 font-bold">
                      Turno: {votePhase === 'p1' ? 'Persona 1' : 'Persona 2'}
                    </span>
                    <span className="text-slate-400">
                      Opción {voteIndex + 1} de {voteDeck.length}
                    </span>
                  </div>

                  <div className="flex flex-row sm:grid sm:grid-cols-12 gap-4 items-center">
                    <div className="w-[100px] sm:w-full sm:col-span-4 shrink-0">
                      <div className="rounded-2xl overflow-hidden border border-white/10">
                        <MediaPoster item={voteDeck[voteIndex]} aspectClass="aspect-[2/3]" />
                      </div>
                    </div>

                    <div className="min-w-0 flex-1 sm:col-span-8 flex flex-col gap-2">
                      <h3 className="font-display text-lg sm:text-2xl font-bold text-white line-clamp-2">
                        {voteDeck[voteIndex].title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-300">
                        <span className="text-amber-400 font-bold">
                          ★ {voteDeck[voteIndex].imdbRating}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{voteDeck[voteIndex].year}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {voteDeck[voteIndex].type === 'series' ? 'Serie TV' : 'Película'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-1">
                        {(voteDeck[voteIndex].genres || []).slice(0, 4).join(' · ')}
                      </p>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed line-clamp-3">
                        {voteDeck[voteIndex].synopsis}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => handleCastVote(false)}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-sm flex items-center justify-center gap-2"
                    >
                      <X className="w-5 h-5 text-rose-400" />
                      <span>Paso</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCastVote(true)}
                      className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
                    >
                      <Check className="w-5 h-5" />
                      <span>¡Me apunto!</span>
                    </button>
                  </div>
                </div>
              )}

              {votePhase === 'handoff' && (
                <div className="rounded-3xl border border-amber-500/40 bg-[#121624] p-7 text-center flex flex-col items-center gap-4">
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                    ¡Listo Persona 1! Ahora pasa el control a la Persona 2
                  </h3>
                  <p className="text-sm text-slate-400 max-w-md">
                    Sus votos quedan secretos hasta que ambos terminen. Pulsa continuar cuando la Persona 2 esté lista.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setVoteIndex(0);
                      setVotePhase('p2');
                    }}
                    className="min-h-[50px] px-7 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm"
                  >
                    Empezar Turno de Persona 2
                  </button>
                </div>
              )}

              {votePhase === 'results' && (
                <div className="flex flex-col gap-4">
                  <div className="rounded-2xl bg-[#121624] border border-amber-500/45 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-white">
                        {coupleMatches.length > 0
                          ? `¡Hubo ${coupleMatches.length} ${
                              coupleMatches.length === 1 ? 'coincidencia' : 'coincidencias'
                            }!`
                          : 'No coincidieron exactamente, pero aquí tienes la mejor opción'}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {coupleMatches.length > 0
                          ? 'Ambos votaron que sí a estos títulos.'
                          : 'Puedes elegir esta recomendación o lanzar una nueva ronda rápida.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleStartCoupleVote}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Nueva ronda</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {(coupleMatches.length > 0
                      ? coupleMatches
                      : coupleFallbackPick
                      ? [coupleFallbackPick]
                      : []
                    ).map(match => (
                      <div
                        key={match.imdbId}
                        className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3.5 flex items-center gap-3.5"
                      >
                        <div className="w-16 sm:w-20 shrink-0 rounded-xl overflow-hidden border border-white/10">
                          <MediaPoster item={match} aspectClass="aspect-[2/3]" />
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                          <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                            {match.title}
                          </p>
                          <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                            <span className="text-amber-400 font-bold">★ {match.imdbRating}</span>
                            <span aria-hidden="true">·</span>
                            <span>{match.year}</span>
                            <span aria-hidden="true">·</span>
                            <span className="flex items-center gap-1">
                              {match.type === 'series' ? (
                                <Tv className="w-3 h-3" />
                              ) : (
                                <Film className="w-3 h-3" />
                              )}
                              {match.type === 'series' ? 'Serie' : 'Película'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onPlayMedia(match)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Ver ahora</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectMediaDetail(match)}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
                            >
                              Ficha
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ALWAYS-VISIBLE PINNED FOOTER ACTION BAR FOR ROULETTE (Zero scrolling needed on Mobile, Web & Fire TV!) */}
        {mode === 'wheel' && candidatePool.length > 0 && (
          <div className="px-4 sm:px-6 py-3.5 border-t border-slate-800/90 bg-[#111522] shrink-0">
            {isSpinning ? (
              <div className="flex items-center justify-center gap-2.5 min-h-[48px] text-amber-300 text-sm font-semibold">
                <Sparkles className="w-4 h-4 animate-spin" />
                <span>Girando la ruleta de cine...</span>
              </div>
            ) : winner ? (
              <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
                <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                  <button
                    type="button"
                    data-tv-autofocus="true"
                    onClick={() => onPlayMedia(winner)}
                    className="flex-1 sm:flex-initial min-h-[48px] px-5 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Reproducir</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectMediaDetail(winner)}
                    className="flex-1 sm:flex-initial min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                  >
                    <Info className="w-4 h-4 text-amber-400" />
                    <span>Ver ficha</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => handleSpin()}
                  className="w-full sm:w-auto min-h-[46px] px-5 py-2.5 rounded-2xl bg-slate-950 hover:bg-slate-900 border border-amber-500/45 text-amber-300 hover:text-amber-200 font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Girar otra vez</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-tv-autofocus="true"
                onClick={() => handleSpin()}
                className="w-full min-h-[50px] px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm sm:text-base flex items-center justify-center gap-2.5 shadow-lg shadow-amber-500/20 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
              >
                <Dices className="w-5 h-5" />
                <span>Girar la Ruleta</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
