import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Tv
} from 'lucide-react';
import { LiveHlsPlayer } from './LiveHlsPlayer';

export interface LiveAgendaStream {
  label: string;
  language: string;
  hd: boolean;
  embedUrl: string;
  providerHost: string;
}

export interface LiveAgendaMatch {
  id: string;
  title: string;
  league: string;
  sportGroup: 'futbol' | 'basketball' | 'usa' | 'combat' | 'other';
  sportName: string;
  live: boolean;
  startsAt: string;
  timestamp: number;
  home?: { name: string; badge?: string };
  away?: { name: string; badge?: string };
  flag?: string;
  streams: LiveAgendaStream[];
}

type AgendaFilter = 'all' | 'live' | 'futbol' | 'basketball' | 'usa' | 'combat';

interface ResolvedStreamState {
  status: 'loading' | 'hls' | 'iframe';
  hlsUrl?: string;
  iframeUrl?: string;
}

interface LiveSportsAgendaSectionProps {
  isTvMode?: boolean;
}

const AGENDA_FILTERS: { id: AgendaFilter; label: string }[] = [
  { id: 'live', label: 'En Vivo Ahora' },
  { id: 'all', label: 'Todos Hoy' },
  { id: 'futbol', label: 'Fútbol' },
  { id: 'basketball', label: 'NBA / Basket' },
  { id: 'usa', label: 'NFL · NHL · MLB' },
  { id: 'combat', label: 'UFC / Boxeo' }
];

const formatKickoffTime = (isoDate: string): string => {
  if (!isoDate) return 'Hoy';
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return 'Hoy';
    const diffMs = d.getTime() - Date.now();
    if (diffMs > 0 && diffMs < 3600_000) {
      return `En ${Math.max(1, Math.round(diffMs / 60_000))} min`;
    }
    return d.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Hoy';
  }
};

const getLanguageFlag = (language: string): string => {
  const lower = language.toLowerCase();
  if (lower.includes('esp') || lower.includes('span') || lower.includes('lat')) return '🇪🇸';
  if (lower.includes('eng') || lower.includes('ingl')) return '🇬🇧';
  if (lower.includes('port') || lower.includes('bra')) return '🇧🇷';
  if (lower.includes('ital')) return '🇮🇹';
  if (lower.includes('fran') || lower.includes('fren')) return '🇫🇷';
  if (lower.includes('alem') || lower.includes('deut') || lower.includes('germ')) return '🇩🇪';
  return '📡';
};

export const LiveSportsAgendaSection: React.FC<LiveSportsAgendaSectionProps> = ({
  isTvMode = false
}) => {
  const [matches, setMatches] = useState<LiveAgendaMatch[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [activeFilter, setActiveFilter] = useState<AgendaFilter>('all');
  const [selectedMatch, setSelectedMatch] = useState<LiveAgendaMatch | null>(null);
  const [activeStreamIndex, setActiveStreamIndex] = useState<number>(0);
  const [streamReloadNonce, setStreamReloadNonce] = useState<number>(0);
  const [resolvedStream, setResolvedStream] = useState<ResolvedStreamState>({ status: 'loading' });
  const [forceIframeMode, setForceIframeMode] = useState<boolean>(false);
  const [isPlayerFullscreen, setIsPlayerFullscreen] = useState<boolean>(false);

  const playerBoxRef = useRef<HTMLDivElement | null>(null);
  const backButtonRef = useRef<HTMLButtonElement | null>(null);

  const isIosDevice = useMemo(() => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return (
      /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }, []);

  const loadAgenda = useCallback(
    async (forceRefresh = false) => {
      setIsLoading(true);
      try {
        const qs = new URLSearchParams();
        if (isIosDevice) qs.set('ios', '1');
        if (forceRefresh) qs.set('refresh', '1');
        const res = await fetch(`/api/sports/live-agenda?${qs.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { matches?: LiveAgendaMatch[] };
        const list = Array.isArray(data.matches) ? data.matches : [];
        setMatches(list);
      } catch {
        // Keep current list on transient error
      } finally {
        setIsLoading(false);
      }
    },
    [isIosDevice]
  );

  useEffect(() => {
    loadAgenda(false);
    const timer = window.setInterval(() => loadAgenda(false), 120_000);
    return () => window.clearInterval(timer);
  }, [loadAgenda]);

  const activeStream = selectedMatch?.streams[activeStreamIndex] || selectedMatch?.streams[0] || null;

  // Resolve verified direct native .m3u8 HLS stream on the server; falls back cleanly to direct embed URL
  useEffect(() => {
    if (!selectedMatch || !activeStream) return;
    let active = true;

    if (forceIframeMode) {
      setResolvedStream({
        status: 'iframe',
        iframeUrl: activeStream.embedUrl
      });
      return;
    }

    setResolvedStream({ status: 'loading' });

    fetch(`/api/sports/resolve-stream?url=${encodeURIComponent(activeStream.embedUrl)}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active) return;
        if (data?.mode === 'hls' && typeof data.hlsUrl === 'string') {
          setResolvedStream({
            status: 'hls',
            hlsUrl: data.hlsUrl,
            iframeUrl: typeof data.iframeUrl === 'string' ? data.iframeUrl : activeStream.embedUrl
          });
        } else {
          setResolvedStream({
            status: 'iframe',
            iframeUrl:
              typeof data?.iframeUrl === 'string' ? data.iframeUrl : activeStream.embedUrl
          });
        }
      })
      .catch(() => {
        if (!active) return;
        setResolvedStream({
          status: 'iframe',
          iframeUrl: activeStream.embedUrl
        });
      });

    return () => {
      active = false;
    };
  }, [selectedMatch, activeStream, streamReloadNonce, forceIframeMode]);

  // Keep Fire TV / Web Back & Escape keys closing the live match player cleanly
  useEffect(() => {
    if (!selectedMatch) return;
    if (isTvMode) {
      window.setTimeout(() => backButtonRef.current?.focus(), 60);
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Backspace') {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        setSelectedMatch(null);
      }
    };
    const onFsChange = () => {
      setIsPlayerFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [selectedMatch, isTvMode]);

  const liveCount = useMemo(() => matches.filter(m => m.live).length, [matches]);

  const filteredMatches = useMemo(() => {
    if (activeFilter === 'live') return matches.filter(m => m.live);
    if (activeFilter === 'all') return matches;
    return matches.filter(m => m.sportGroup === activeFilter);
  }, [matches, activeFilter]);

  const handleOpenMatch = (match: LiveAgendaMatch) => {
    setSelectedMatch(match);
    setActiveStreamIndex(0);
    setForceIframeMode(false);
    setStreamReloadNonce(n => n + 1);
  };

  const handleTryNextSignal = () => {
    if (!selectedMatch || selectedMatch.streams.length <= 1) {
      setStreamReloadNonce(n => n + 1);
      return;
    }
    setActiveStreamIndex(prev => (prev + 1) % selectedMatch.streams.length);
    setForceIframeMode(false);
    setStreamReloadNonce(n => n + 1);
  };

  const handleToggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    playerBoxRef.current?.requestFullscreen?.().catch(() => {});
  };

  return (
    <>
      <section className="bg-[#11141E] border border-emerald-500/30 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <h3 className="font-display text-base sm:text-lg font-bold text-white">
                Partidos en Vivo Hoy — Reproducción Nativa {isTvMode ? '(Control Fire TV)' : ''}
              </h3>
              {liveCount > 0 && (
                <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 font-mono text-[11px] font-bold">
                  {liveCount} EN VIVO
                </span>
              )}
              {matches.length > 0 && (
                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300 font-mono text-[11px]">
                  {matches.length} hoy
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Elige cualquier partido de Fútbol, NBA, NFL, NHL o UFC: reproduce video directo HD sin
              anuncios ni bloqueos en Web, iPhone/iPad, Android y Fire TV Stick.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadAgenda(true)}
            disabled={isLoading}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-all"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar Partidos</span>
          </button>
        </div>

        {/* Focusable Sport Filter Bar (100% Fire TV D-pad friendly) */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {AGENDA_FILTERS.map(filter => {
            const isSelected = activeFilter === filter.id;
            const count =
              filter.id === 'live'
                ? liveCount
                : filter.id === 'all'
                  ? matches.length
                  : matches.filter(m => m.sportGroup === filter.id).length;

            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setActiveFilter(filter.id)}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/20'
                    : 'bg-slate-950 hover:bg-slate-900 text-slate-300 border-slate-800'
                }`}
              >
                {filter.id === 'live' && (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isSelected ? 'bg-rose-700' : 'bg-rose-500 animate-pulse'
                    }`}
                  />
                )}
                <span>{filter.label}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      isSelected ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Match Cards Grid */}
        {isLoading && matches.length === 0 ? (
          <div className="py-10 flex items-center justify-center gap-2 text-slate-400 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
            <span>Cargando agenda de partidos en vivo...</span>
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="py-8 px-4 rounded-xl bg-slate-950/70 border border-slate-800 text-center">
            <p className="text-sm font-semibold text-slate-300">
              No hay partidos en esta categoría en este momento.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Prueba cambiar a «Todos Hoy» o usar los Canales Deportivos en Vivo 24/7 abajo.
            </p>
          </div>
        ) : (
          <div
            className={`grid gap-3 ${
              isTvMode
                ? 'grid-cols-2 lg:grid-cols-3'
                : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {filteredMatches.slice(0, 36).map(match => (
              <button
                key={match.id}
                type="button"
                onClick={() => handleOpenMatch(match)}
                className="group text-left p-4 rounded-2xl bg-slate-950/90 hover:bg-slate-900 border border-slate-800 hover:border-amber-500/60 focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-amber-400 focus:bg-slate-900 transition-all flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {match.flag ? (
                      <img
                        src={match.flag}
                        alt=""
                        className="w-4 h-4 rounded-sm object-cover shrink-0"
                        loading="lazy"
                      />
                    ) : (
                      <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span className="text-[11px] font-semibold text-slate-400 truncate">
                      {match.league || match.sportName}
                    </span>
                  </div>

                  {match.live ? (
                    <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-rose-300 font-mono text-[10px] font-bold flex items-center gap-1 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-pulse" />
                      EN VIVO
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-mono text-[10px] font-semibold flex items-center gap-1 shrink-0">
                      <Calendar className="w-3 h-3" />
                      {formatKickoffTime(match.startsAt)}
                    </span>
                  )}
                </div>

                {/* Teams / Title */}
                <div className="flex items-center gap-2.5 min-w-0">
                  {(match.home?.badge || match.away?.badge) && (
                    <div className="flex items-center -space-x-1.5 shrink-0">
                      {match.home?.badge && (
                        <img
                          src={match.home.badge}
                          alt=""
                          className="w-7 h-7 rounded-full bg-slate-900 border border-slate-700 object-contain p-0.5"
                          loading="lazy"
                        />
                      )}
                      {match.away?.badge && (
                        <img
                          src={match.away.badge}
                          alt=""
                          className="w-7 h-7 rounded-full bg-slate-900 border border-slate-700 object-contain p-0.5"
                          loading="lazy"
                        />
                      )}
                    </div>
                  )}
                  <p className="text-sm font-bold text-white group-hover:text-amber-300 group-focus:text-amber-300 line-clamp-2 leading-snug">
                    {match.title}
                  </p>
                </div>

                {/* Footer CTA */}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <span className="text-[11px] font-mono text-emerald-300 flex items-center gap-1">
                    <Radio className="w-3 h-3" />
                    {match.streams.length}{' '}
                    {match.streams.length === 1 ? 'señal HD' : 'señales HD'}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 group-hover:bg-amber-500 group-focus:bg-amber-500 text-amber-300 group-hover:text-slate-950 group-focus:text-slate-950 text-[11px] font-bold flex items-center gap-1 transition-colors">
                    <Play className="w-3 h-3 fill-current" />
                    <span>Ver Partido</span>
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* NATIVE LIVE MATCH PLAYER MODAL (Verified Direct HTML5 HLS + Clean Direct Embed Fallback) */}
      {selectedMatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Reproductor en vivo de ${selectedMatch.title}`}
          className="fixed inset-0 z-50 bg-[#05060A] flex flex-col overflow-y-auto"
        >
          {/* Sticky Top Bar */}
          <div className="sticky top-0 z-10 bg-[#0B0E17] border-b border-slate-800 px-3 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                ref={backButtonRef}
                type="button"
                onClick={() => setSelectedMatch(null)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 transition-all"
              >
                <ArrowLeft className="w-4 h-4 text-amber-400" />
                <span>Volver</span>
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {selectedMatch.live && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-rose-300 font-mono text-[10px] font-bold shrink-0">
                      EN VIVO
                    </span>
                  )}
                  <h3 className="text-sm sm:text-base font-bold text-white truncate">
                    {selectedMatch.title}
                  </h3>
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  {selectedMatch.league || selectedMatch.sportName}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setForceIframeMode(prev => !prev);
                  setStreamReloadNonce(n => n + 1);
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400 text-emerald-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <Tv className="w-3.5 h-3.5" />
                <span>{forceIframeMode ? 'Modo Web' : 'Modo Auto HD'}</span>
              </button>
              <button
                type="button"
                onClick={() => setStreamReloadNonce(n => n + 1)}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 focus:outline-none focus:ring-2 focus:ring-amber-400 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Recargar</span>
              </button>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                className="min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 focus:outline-none focus:ring-2 focus:ring-white text-slate-950 text-xs font-bold flex items-center gap-1.5"
              >
                {isPlayerFullscreen ? (
                  <>
                    <Minimize2 className="w-4 h-4" />
                    <span>Salir Pantalla Completa</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="w-4 h-4" />
                    <span>Pantalla Completa</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Native D-pad Focusable Signal Switcher Bar */}
          <div className="bg-[#0B0E17]/90 border-b border-slate-800/80 px-3 sm:px-5 py-2.5 flex flex-col gap-2">
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1 shrink-0 mr-1">
                <Tv className="w-3.5 h-3.5 text-amber-400" />
                Señales:
              </span>
              {selectedMatch.streams.map((stream, idx) => {
                const isSelected = idx === activeStreamIndex;
                return (
                  <button
                    key={`${stream.embedUrl}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveStreamIndex(idx);
                      setForceIframeMode(false);
                      setStreamReloadNonce(n => n + 1);
                    }}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-all focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                      isSelected
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-500/20'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                    }`}
                  >
                    <span>{getLanguageFlag(stream.language)}</span>
                    <span>{stream.label}</span>
                    {stream.hd && (
                      <span
                        className={`px-1 py-0.5 rounded text-[9px] font-mono ${
                          isSelected
                            ? 'bg-slate-950/20 text-slate-950'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        HD
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                {resolvedStream.status === 'hls'
                  ? 'Señal directa HD nativa sin anuncios ni bloqueos (compatible con Web, iPhone, Android y Fire TV).'
                  : `Reproductor directo del partido activo. Si una señal tarda, prueba otra señal arriba${isTvMode ? ' con las flechas del control' : ''}.`}
              </span>
            </div>
          </div>

          {/* Video Player Stage */}
          <div
            ref={playerBoxRef}
            className="flex-1 w-full bg-black flex items-center justify-center min-h-[55vh] p-2 sm:p-4"
          >
            {resolvedStream.status === 'loading' ? (
              <div className="flex flex-col items-center justify-center gap-3 text-slate-300 py-16">
                <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
                <p className="text-xs font-semibold">Conectando señal directa HD...</p>
              </div>
            ) : resolvedStream.status === 'hls' && resolvedStream.hlsUrl ? (
              <div className="w-full max-w-6xl">
                <LiveHlsPlayer
                  key={`${resolvedStream.hlsUrl}-${streamReloadNonce}`}
                  title={selectedMatch.title}
                  subtitle={`${selectedMatch.league || selectedMatch.sportName} · ${activeStream?.label || 'Señal HD'} · Video Nativo Directo`}
                  streamUrl={resolvedStream.hlsUrl}
                  quality={activeStream?.hd ? 'HD' : 'LIVE'}
                  onTryNextChannel={
                    selectedMatch.streams.length > 1 ? handleTryNextSignal : undefined
                  }
                  onFatalError={() => {
                    if (activeStream?.embedUrl) {
                      setResolvedStream({
                        status: 'iframe',
                        iframeUrl: activeStream.embedUrl
                      });
                    }
                  }}
                />
              </div>
            ) : resolvedStream.iframeUrl ? (
              <iframe
                key={`${resolvedStream.iframeUrl}-${streamReloadNonce}`}
                src={resolvedStream.iframeUrl}
                title={`En vivo: ${selectedMatch.title}`}
                referrerPolicy="origin"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                className="w-full h-[66vh] min-h-[420px] sm:h-[75vh] border-0 bg-black rounded-xl"
              />
            ) : (
              <div className="p-8 text-center text-sm text-slate-400">
                No hay señal disponible para este partido en este momento.
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
