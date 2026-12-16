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
import { MediaPoster } from './MediaPoster';

type SourceFilter = 'all' | 'lists' | 'movies' | 'series';
type MoodFilter = 'any' | 'action' | 'comedy' | 'mind' | 'drama' | 'short' | 'top';
type RouletteMode = 'wheel' | 'couple';

interface WhatToWatchModalProps {
  catalog: MediaItem[];
  customLists: CustomList[];
  watchedIds?: Set<string>;
  onClose: () => void;
  onPlayMedia: (item: MediaItem) => void;
  onSelectMediaDetail: (item: MediaItem) => void;
}

function parseRuntimeMinutes(runtime?: string): number | null {
  if (!runtime) return null;
  const hMatch = runtime.match(/(\d+)\s*h/i);
  const mMatch = runtime.match(/(\d+)\s*m/i);
  if (hMatch || mMatch) {
    return (hMatch ? Number(hMatch[1]) * 60 : 0) + (mMatch ? Number(mMatch[1]) : 0);
  }
  const plain = runtime.match(/^(\d{2,3})$/);
  return plain ? Number(plain[1]) : null;
}

function matchesMood(item: MediaItem, mood: MoodFilter): boolean {
  if (mood === 'any') return true;
  const genresText = (item.genres || []).join(' ').toLowerCase();
  const rating = parseFloat(item.imdbRating || '0') || 0;
  if (mood === 'top') return rating >= 8.0;
  if (mood === 'short') {
    if (item.type === 'series') return true;
    const mins = parseRuntimeMinutes(item.runtime);
    return mins !== null ? mins <= 108 : false;
  }
  if (mood === 'action') {
    return /acci|action|aventur|adventure|sci-fi|ciencia|super|thriller|guerra|war/.test(genresText);
  }
  if (mood === 'comedy') {
    return /comedi|comedy|animaci|animation|famil|family|romanc/.test(genresText);
  }
  if (mood === 'mind') {
    return /mister|mystery|suspens|thriller|ciencia|sci-fi|crimen|crime|psicol/.test(genresText);
  }
  if (mood === 'drama') {
    return /drama|biograf|biography|histori|history|romanc/.test(genresText);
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
  { id: 'lists', label: 'Mis listas' },
  { id: 'movies', label: 'Solo películas' },
  { id: 'series', label: 'Solo series' }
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
  onClose,
  onPlayMedia,
  onSelectMediaDetail
}) => {
  const [mode, setMode] = useState<RouletteMode>('wheel');
  const [source, setSource] = useState<SourceFilter>('all');
  const [mood, setMood] = useState<MoodFilter>('any');
  const [excludeWatched, setExcludeWatched] = useState<boolean>(false);

  // Wheel state
  const [isSpinning, setIsSpinning] = useState<boolean>(false);
  const [reelItem, setReelItem] = useState<MediaItem | null>(null);
  const [winner, setWinner] = useState<MediaItem | null>(null);
  const spinTimersRef = useRef<number[]>([]);

  // Couple / Family 30-second voting state
  const [voteDeck, setVoteDeck] = useState<MediaItem[]>([]);
  const [votePhase, setVotePhase] = useState<'setup' | 'p1' | 'handoff' | 'p2' | 'results'>('setup');
  const [voteIndex, setVoteIndex] = useState<number>(0);
  const [p1Likes, setP1Likes] = useState<string[]>([]);
  const [p2Likes, setP2Likes] = useState<string[]>([]);

  const listItemIds = useMemo(() => {
    const set = new Set<string>();
    for (const l of customLists) {
      for (const id of l.itemIds || []) set.add(id);
    }
    return set;
  }, [customLists]);

  const candidatePool = useMemo(() => {
    const filtered = catalog.filter(item => {
      if (source === 'lists' && !listItemIds.has(item.imdbId)) return false;
      if (source === 'movies' && item.type !== 'movie') return false;
      if (source === 'series' && item.type !== 'series') return false;
      if (excludeWatched && watchedIds?.has(item.imdbId)) return false;
      return matchesMood(item, mood);
    });
    return filtered;
  }, [catalog, source, mood, excludeWatched, listItemIds, watchedIds]);

  const clearSpinTimers = () => {
    for (const t of spinTimersRef.current) {
      window.clearTimeout(t);
    }
    spinTimersRef.current = [];
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearSpinTimers();
    };
  }, [onClose]);

  const handleSpin = () => {
    if (candidatePool.length === 0 || isSpinning) return;
    clearSpinTimers();
    setIsSpinning(true);
    setWinner(null);

    const chosen = candidatePool[Math.floor(Math.random() * candidatePool.length)];
    const steps = 16;
    let elapsed = 0;

    for (let i = 0; i < steps; i++) {
      const delay = 55 + Math.round(Math.pow(i, 1.55) * 9);
      elapsed += delay;
      const timerId = window.setTimeout(() => {
        if (i === steps - 1) {
          setReelItem(chosen);
          setWinner(chosen);
          setIsSpinning(false);
        } else {
          const randomPreview = candidatePool[Math.floor(Math.random() * candidatePool.length)];
          setReelItem(randomPreview);
        }
      }, elapsed);
      spinTimersRef.current.push(timerId);
    }
  };

  const handleStartCoupleVote = () => {
    if (candidatePool.length < 2) return;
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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="¿Qué vemos hoy?"
      data-tv-modal="true"
      className="fixed inset-0 z-40 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl rounded-3xl bg-[#0D1019] border border-slate-800 shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 sm:px-7 py-4 border-b border-slate-800/80 flex items-center justify-between gap-4 bg-[#111522]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Dices className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                ¿Qué vemos hoy?
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Elige en segundos con la ruleta o en votación rápida para dos
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ruleta"
            className="min-h-[44px] min-w-[44px] rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center justify-center shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-7 overflow-y-auto flex flex-col gap-6">
          {/* Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-2xl">
              <button
                type="button"
                onClick={() => {
                  setMode('wheel');
                  setVotePhase('setup');
                }}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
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
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                  mode === 'couple'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Votación en Pareja / Familia</span>
              </button>
            </div>

            <span className="text-xs font-mono tabular-nums text-slate-400">
              {candidatePool.length} {candidatePool.length === 1 ? 'opción lista' : 'opciones listas'}
            </span>
          </div>

          {/* Filter Strip (shown in wheel mode and couple setup) */}
          {(mode === 'wheel' || votePhase === 'setup') && (
            <div className="flex flex-col gap-3.5 bg-[#121624] border border-slate-800/80 rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-400 mr-1">Origen:</span>
                {SOURCE_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSource(opt.id);
                      setWinner(null);
                      setReelItem(null);
                    }}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      source === opt.id
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-950/90 hover:bg-slate-900 border border-slate-800 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                {watchedIds && watchedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setExcludeWatched(prev => !prev)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap ml-auto ${
                      excludeWatched
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                        : 'bg-slate-950/90 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {excludeWatched ? 'Solo sin ver: Sí' : 'Ocultar ya vistos'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-800/70">
                <span className="text-xs font-semibold text-slate-400 mr-1">Ambiente:</span>
                {MOOD_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMood(opt.id);
                      setWinner(null);
                      setReelItem(null);
                    }}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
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
            <div className="flex flex-col gap-5">
              {candidatePool.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-8 text-center flex flex-col items-center gap-2">
                  <p className="text-sm font-semibold text-white">
                    No hay títulos que coincidan con esta combinación de filtros.
                  </p>
                  <p className="text-xs text-slate-400">
                    Prueba cambiando el origen a «Todo el catálogo» o eligiendo «Sorpréndeme».
                  </p>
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

                  <div className="relative z-10 p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                    <div className="sm:col-span-4 max-w-[190px] sm:max-w-none mx-auto w-full">
                      <div
                        className={`rounded-2xl overflow-hidden border border-white/15 shadow-2xl transition-transform duration-150 ${
                          isSpinning ? 'scale-95 opacity-80' : 'scale-100 opacity-100'
                        }`}
                      >
                        <MediaPoster item={activeDisplay} aspectClass="aspect-[2/3]" />
                      </div>
                    </div>

                    <div className="sm:col-span-8 flex flex-col gap-3">
                      <div className="flex items-center gap-2 text-xs font-mono text-amber-400">
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span>
                          {isSpinning
                            ? 'Girando la ruleta de cine...'
                            : 'Elección sugerida para esta noche'}
                        </span>
                      </div>

                      <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
                        {activeDisplay.title}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-300 font-mono tabular-nums">
                        <span className="text-amber-400 font-bold">★ {activeDisplay.imdbRating}</span>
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
                        <p className="text-xs text-slate-400">
                          {activeDisplay.genres.slice(0, 4).join(' · ')}
                        </p>
                      )}

                      {!isSpinning && activeDisplay.synopsis && (
                        <p className="text-sm text-slate-200 leading-relaxed line-clamp-3">
                          {activeDisplay.synopsis}
                        </p>
                      )}

                      {!isSpinning && winner && (
                        <div className="flex flex-wrap items-center gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onPlayMedia(winner);
                            }}
                            className="min-h-[48px] px-6 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
                          >
                            <Play className="w-4 h-4 fill-current" />
                            <span>Reproducir ahora</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onSelectMediaDetail(winner);
                            }}
                            className="min-h-[48px] px-5 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
                          >
                            <Info className="w-4 h-4 text-amber-400" />
                            <span>Ver ficha y extras</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleSpin}
                            className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-300 hover:text-white font-semibold text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>Girar otra vez</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl border border-slate-800 bg-gradient-to-b from-[#131829] to-[#0D1019] p-8 sm:p-10 text-center flex flex-col items-center gap-4">
                  <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                    <Dices className="w-8 h-8" />
                  </div>
                  <div className="max-w-md">
                    <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                      ¿Indeciso sobre qué ver esta noche?
                    </h3>
                    <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                      Pulsa el botón para girar la ruleta entre {candidatePool.length} títulos y dejar que la suerte elija tu próxima película o serie.
                    </p>
                  </div>
                  <button
                    type="button"
                    data-tv-autofocus="true"
                    onClick={handleSpin}
                    className="min-h-[52px] px-8 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-base flex items-center gap-2.5 shadow-lg shadow-amber-500/20 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
                  >
                    <Dices className="w-5 h-5" />
                    <span>Girar la Ruleta</span>
                  </button>
                </div>
              )}

              {activeDisplay && isSpinning && (
                <div className="flex justify-center">
                  <span className="text-xs font-mono text-amber-300">
                    Buscando la mejor opción para ti...
                  </span>
                </div>
              )}
            </div>
          )}

          {/* MODE 2: COUPLE / FAMILY QUICK VOTE */}
          {mode === 'couple' && (
            <div className="flex flex-col gap-4">
              {votePhase === 'setup' && (
                <div className="rounded-3xl border border-slate-800 bg-[#121624] p-7 text-center flex flex-col items-center gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
                    <Users className="w-7 h-7" />
                  </div>
                  <div className="max-w-lg">
                    <h3 className="font-display text-xl font-bold text-white">
                      Votación Rápida para Dos (30 segundos)
                    </h3>
                    <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
                      Elegimos 6 opciones al azar con tus filtros. Primero vota la Persona 1 (Sí o Paso), luego la Persona 2 vota las mismas 6, y les mostramos las coincidencias al instante.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={candidatePool.length < 2}
                    onClick={handleStartCoupleVote}
                    className="min-h-[50px] px-7 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm flex items-center gap-2"
                  >
                    <Heart className="w-4 h-4" />
                    <span>Comenzar Votación (6 candidatas)</span>
                  </button>
                </div>
              )}

              {(votePhase === 'p1' || votePhase === 'p2') && voteDeck[voteIndex] && (
                <div className="rounded-3xl border border-slate-800 bg-[#121624] p-5 sm:p-6 flex flex-col gap-5">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-amber-400 font-bold">
                      Turno: {votePhase === 'p1' ? 'Persona 1' : 'Persona 2'}
                    </span>
                    <span className="text-slate-400">
                      Opción {voteIndex + 1} de {voteDeck.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
                    <div className="sm:col-span-4 max-w-[180px] sm:max-w-none mx-auto w-full">
                      <div className="rounded-2xl overflow-hidden border border-white/10">
                        <MediaPoster item={voteDeck[voteIndex]} aspectClass="aspect-[2/3]" />
                      </div>
                    </div>

                    <div className="sm:col-span-8 flex flex-col gap-3">
                      <h3 className="font-display text-2xl font-bold text-white">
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
                      <p className="text-xs text-slate-400">
                        {(voteDeck[voteIndex].genres || []).slice(0, 4).join(' · ')}
                      </p>
                      <p className="text-sm text-slate-200 leading-relaxed line-clamp-3">
                        {voteDeck[voteIndex].synopsis}
                      </p>

                      <div className="grid grid-cols-2 gap-3 pt-3">
                        <button
                          type="button"
                          onClick={() => handleCastVote(false)}
                          className="min-h-[52px] px-4 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-sm flex items-center justify-center gap-2"
                        >
                          <X className="w-5 h-5 text-rose-400" />
                          <span>Paso</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCastVote(true)}
                          className="min-h-[52px] px-4 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
                        >
                          <Check className="w-5 h-5" />
                          <span>¡Me apunto!</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {votePhase === 'handoff' && (
                <div className="rounded-3xl border border-amber-500/40 bg-[#121624] p-8 text-center flex flex-col items-center gap-4">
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
                  <div className="rounded-2xl bg-[#121624] border border-amber-500/45 p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-display text-xl font-bold text-white">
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

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(coupleMatches.length > 0
                      ? coupleMatches
                      : coupleFallbackPick
                      ? [coupleFallbackPick]
                      : []
                    ).map(match => (
                      <div
                        key={match.imdbId}
                        className="rounded-2xl bg-slate-950/90 border border-slate-800 p-4 flex items-center gap-4"
                      >
                        <div className="w-20 shrink-0 rounded-xl overflow-hidden border border-white/10">
                          <MediaPoster item={match} aspectClass="aspect-[2/3]" />
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                          <p className="font-display text-base font-bold text-white truncate">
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
                          <div className="flex items-center gap-2 pt-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onPlayMedia(match);
                              }}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Ver ahora</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onSelectMediaDetail(match);
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold"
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
      </div>
    </div>
  );
};
