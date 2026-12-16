import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Calendar,
  Check,
  Edit3,
  ExternalLink,
  Film,
  Globe,
  Home,
  Link2,
  Loader2,
  MapPin,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Trophy,
  Tv,
  X
} from 'lucide-react';
import { LiveHlsPlayer } from './LiveHlsPlayer';
import { LiveSportsAgendaSection } from './LiveSportsAgendaSection';

interface SportsTeam {
  name: string;
  shortName: string;
  logo: string;
  score: string;
  winner?: boolean;
}

interface SportsEvent {
  id: string;
  espnEventId?: string;
  espnPath?: string;
  league: string;
  sport: string;
  name: string;
  shortName: string;
  date: string;
  statusState: 'pre' | 'in' | 'post';
  statusDetail: string;
  home: SportsTeam;
  away: SportsTeam;
  broadcast?: string;
}

interface SportsEventDetail {
  venue: string;
  stats: Array<{ label: string; homeValue: string; awayValue: string }>;
  keyEvents: Array<{ id: string; clock: string; type: string; text: string; team: string }>;
  highlights: Array<{
    id: string;
    headline: string;
    thumbnail: string;
    duration: number;
    mp4Url: string;
  }>;
  news: Array<{ id: string; headline: string; description: string }>;
}

interface LiveSportsChannel {
  id: string;
  name: string;
  url: string;
  logo: string;
  category: string;
  language: 'ES' | 'EN' | 'INT';
  quality: string;
  priority: number;
}

type ProbeState = 'unknown' | 'online' | 'degraded' | 'offline';
type ViewerMode = 'clean_proxy' | 'direct_iframe';

interface CustomSportsSource {
  id: string;
  name: string;
  url: string;
  backupUrls?: string[];
  category: string;
  status?: ProbeState;
  latencyMs?: number;
  blocksIframe?: boolean;
  lastCheckedAt?: string;
}

interface OfficialSportsPortal {
  id: string;
  name: string;
  url: string;
  category: string;
  description: string;
}

const SPORTS_SOURCES_STORAGE_KEY = 'cinestream_custom_sports_sources_v2';

const DEFAULT_USER_SPORTS_SOURCES: CustomSportsSource[] = [
  {
    id: 'sport-src-futbolvivo',
    name: 'Fútbol Vivo (Tu Sitio Principal)',
    url: 'https://futbolvivo.tv/',
    backupUrls: [],
    category: 'Fútbol / General',
    status: 'online',
    blocksIframe: true
  }
];

const OFFICIAL_FREE_PORTALS: OfficialSportsPortal[] = [
  {
    id: 'official-fifa-plus',
    name: 'FIFA+',
    url: 'https://www.plus.fifa.com',
    category: 'Fútbol Oficial',
    description: 'Partidos en vivo oficiales, ligas internacionales y archivo FIFA gratis.'
  },
  {
    id: 'official-pluto-sports',
    name: 'Pluto TV Deportes',
    url: 'https://pluto.tv',
    category: 'Canales 24/7',
    description: 'Canales deportivos gratuitos y abiertos sin suscripción.'
  },
  {
    id: 'official-redbull-tv',
    name: 'Red Bull TV',
    url: 'https://www.redbull.com/es-es/live-events',
    category: 'Motor y Acción',
    description: 'Eventos deportivos internacionales en directo en HD.'
  },
  {
    id: 'official-olympics',
    name: 'Olympics Channel',
    url: 'https://olympics.com/es/olympic-channel',
    category: 'Multideporte',
    description: 'Competiciones clasificatorias, atletismo, natación y torneos oficiales.'
  }
];

const SPORT_CATEGORIES = [
  { id: 'futbol', label: 'Fútbol (Champions · LaLiga · Premier)' },
  { id: 'nba', label: 'NBA Baloncesto' },
  { id: 'nfl', label: 'NFL Fútbol Americano' },
  { id: 'mlb', label: 'MLB Béisbol' },
  { id: 'ufc', label: 'UFC / MMA' }
] as const;

const CHANNEL_CATEGORIES = [
  { id: 'Destacados', label: 'Destacados' },
  { id: 'Español', label: 'Español / Latino' },
  { id: 'Fútbol', label: 'Fútbol' },
  { id: 'Combate', label: 'Combate / UFC' },
  { id: 'Baloncesto', label: 'USA / NBA / NFL' },
  { id: 'Motor', label: 'Motor' },
  { id: 'all', label: 'Todos los Canales' }
] as const;

const isDirectHlsUrl = (url: string): boolean => /\.m3u8(\?|$|#)/i.test(url.trim());

const buildViewerIframeSrc = (url: string, mode: ViewerMode): string => {
  if (mode === 'clean_proxy') {
    return `/api/sports/viewer?url=${encodeURIComponent(url)}`;
  }
  return url;
};

interface SportsHubViewProps {
  isTvMode?: boolean;
}

export const SportsHubView: React.FC<SportsHubViewProps> = ({ isTvMode = false }) => {
  // Live Native HLS Sports Channels state
  const [liveChannels, setLiveChannels] = useState<LiveSportsChannel[]>([]);
  const [totalLiveChannels, setTotalLiveChannels] = useState<number>(0);
  const [isLoadingChannels, setIsLoadingChannels] = useState<boolean>(true);
  const [channelCategory, setChannelCategory] = useState<string>('Destacados');
  const [channelSearch, setChannelSearch] = useState<string>('');
  const [activeHlsChannel, setActiveHlsChannel] = useState<{
    id: string;
    name: string;
    url: string;
    logo?: string;
    quality?: string;
    subtitle?: string;
  } | null>(null);
  const [showQuickStreamInput, setShowQuickStreamInput] = useState<boolean>(false);
  const [quickStreamUrl, setQuickStreamUrl] = useState<string>('');
  const [quickStreamName, setQuickStreamName] = useState<string>('');

  // ESPN Scoreboard state
  const [selectedSport, setSelectedSport] = useState<string>('futbol');
  const [onlyLiveFilter, setOnlyLiveFilter] = useState<boolean>(false);
  const [events, setEvents] = useState<SportsEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Internal Match Center Modal state
  const [selectedEvent, setSelectedEvent] = useState<SportsEvent | null>(null);
  const [eventDetail, setEventDetail] = useState<SportsEventDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState<boolean>(false);
  const [activeHighlightUrl, setActiveHighlightUrl] = useState<string | null>(null);
  const [modalVideoTab, setModalVideoTab] = useState<'source' | 'channels'>('source');
  const [modalSourceIndex, setModalSourceIndex] = useState<number>(0);
  const [modalViewerMode, setModalViewerMode] = useState<ViewerMode>('clean_proxy');
  const [modalIframeNonce, setModalIframeNonce] = useState<number>(0);
  const [modalCurrentViewerUrl, setModalCurrentViewerUrl] = useState<string>('');
  const [modalViewerMatchTitle, setModalViewerMatchTitle] = useState<string>('');
  const [modalActiveChannel, setModalActiveChannel] = useState<LiveSportsChannel | null>(null);

  const isAndroidDevice =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const isNativeApp =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { __CINESTREAM_NATIVE_ANDROID__?: { isNativeApp?: boolean } })
        .__CINESTREAM_NATIVE_ANDROID__?.isNativeApp ||
        window.CineStreamNative?.isNativeApp?.()
    );

  // User's personal custom sports sources (websites + .m3u8 streams)
  const [customSources, setCustomSources] = useState<CustomSportsSource[]>(() => {
    try {
      const raw = localStorage.getItem(SPORTS_SOURCES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
      const legacy = localStorage.getItem('cinestream_custom_sports_sources_v1');
      if (legacy) {
        const parsedLegacy = JSON.parse(legacy) as CustomSportsSource[];
        if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
          const hasFutbolVivo = parsedLegacy.some(s => s.url.includes('futbolvivo'));
          return hasFutbolVivo
            ? parsedLegacy
            : [...DEFAULT_USER_SPORTS_SOURCES, ...parsedLegacy];
        }
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_USER_SPORTS_SOURCES;
  });

  const [newSourceName, setNewSourceName] = useState<string>('');
  const [newSourceUrl, setNewSourceUrl] = useState<string>('');
  const [newSourceBackupUrl, setNewSourceBackupUrl] = useState<string>('');
  const [newSourceCategory, setNewSourceCategory] = useState<string>('Fútbol / General');
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editingUrlValue, setEditingUrlValue] = useState<string>('');
  const [editingBackupValue, setEditingBackupValue] = useState<string>('');
  const [isProbingSources, setIsProbingSources] = useState<boolean>(false);

  // Inline Source Viewer state (anti-block clean proxy or native HLS)
  const [activeViewerSource, setActiveViewerSource] = useState<{
    name: string;
    url: string;
    mode: ViewerMode;
    nonce: number;
  } | null>(null);
  const [inlineCurrentViewerUrl, setInlineCurrentViewerUrl] = useState<string>('');
  const [inlineViewerMatchTitle, setInlineViewerMatchTitle] = useState<string>('');
  const inlineViewerRef = useRef<HTMLDivElement | null>(null);

  const primarySportsSource = customSources[0] || DEFAULT_USER_SPORTS_SOURCES[0];
  const modalSelectedSource = customSources[modalSourceIndex] || primarySportsSource;

  // Listen to viewer navigation updates from our internal /api/sports/viewer shim
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      const data = e.data as {
        type?: string;
        url?: string;
        title?: string;
        isMatch?: boolean;
      } | null;
      if (
        data?.type === 'cinestream:sports-viewer-nav' &&
        typeof data.url === 'string' &&
        /^https?:\/\//i.test(data.url.trim()) &&
        data.url.length <= 2048
      ) {
        const safeUrl = data.url.trim();
        const safeTitle =
          typeof data.title === 'string' ? data.title.trim().slice(0, 120) : 'Partido en Vivo';
        if (selectedEvent) {
          setModalCurrentViewerUrl(safeUrl);
          setModalViewerMatchTitle(data.isMatch ? safeTitle || 'Partido en Vivo' : '');
        } else if (activeViewerSource) {
          setInlineCurrentViewerUrl(safeUrl);
          setInlineViewerMatchTitle(data.isMatch ? safeTitle || 'Partido en Vivo' : '');
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [selectedEvent, activeViewerSource]);

  // Fetch free public live HLS sports channels
  const fetchLiveChannels = useCallback(async (category: string, query: string) => {
    setIsLoadingChannels(true);
    try {
      const params = new URLSearchParams();
      params.set('category', category);
      if (query.trim()) params.set('q', query.trim());
      const res = await fetch(`/api/sports/channels?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as {
          channels?: LiveSportsChannel[];
          totalAvailable?: number;
        };
        setLiveChannels(Array.isArray(data.channels) ? data.channels : []);
        if (typeof data.totalAvailable === 'number') {
          setTotalLiveChannels(data.totalAvailable);
        }
      }
    } catch {
      // Keep previous list on transient network issue
    } finally {
      setIsLoadingChannels(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchLiveChannels(channelCategory, channelSearch);
    }, channelSearch ? 220 : 0);
    return () => clearTimeout(timer);
  }, [channelCategory, channelSearch, fetchLiveChannels]);

  // Fetch ESPN Scoreboard
  const fetchScoreboard = useCallback(async (sportId: string, silent = false) => {
    if (!silent) {
      setIsLoading(true);
      setErrorMsg(null);
    }
    try {
      const res = await fetch(`/api/sports/scoreboard?sport=${encodeURIComponent(sportId)}`);
      if (!res.ok) throw new Error('No se pudo consultar la agenda deportiva.');
      const data = await res.json();
      setEvents(Array.isArray(data.events) ? data.events : []);
    } catch {
      if (!silent) {
        setErrorMsg('No se pudieron cargar los marcadores en este momento.');
        setEvents([]);
      }
    } finally {
      if (!silent) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchScoreboard(selectedSport);
  }, [selectedSport, fetchScoreboard]);

  const liveEventCount = useMemo(
    () => events.filter(ev => ev.statusState === 'in').length,
    [events]
  );

  // Auto-refresh scoreboard every 60s whenever live matches are underway
  useEffect(() => {
    if (liveEventCount === 0) return;
    const interval = setInterval(() => {
      fetchScoreboard(selectedSport, true);
    }, 60000);
    return () => clearInterval(interval);
  }, [liveEventCount, selectedSport, fetchScoreboard]);

  const visibleEvents = useMemo(() => {
    if (!onlyLiveFilter) return events;
    return events.filter(ev => ev.statusState === 'in');
  }, [events, onlyLiveFilter]);

  useEffect(() => {
    const handleRemoteSync = () => {
      try {
        const raw = localStorage.getItem(SPORTS_SOURCES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setCustomSources(parsed);
          }
        }
      } catch {
        // Ignore storage error
      }
    };
    window.addEventListener('cinestream:remote-vault-applied', handleRemoteSync);
    return () => window.removeEventListener('cinestream:remote-vault-applied', handleRemoteSync);
  }, []);

  const fetchEventDetail = async (ev: SportsEvent) => {
    if (!ev.espnPath || !ev.espnEventId) {
      setEventDetail({ venue: '', stats: [], keyEvents: [], highlights: [], news: [] });
      return;
    }
    setIsLoadingDetail(true);
    try {
      const res = await fetch(
        `/api/sports/event?path=${encodeURIComponent(ev.espnPath)}&eventId=${encodeURIComponent(
          ev.espnEventId
        )}`
      );
      if (res.ok) {
        const data = (await res.json()) as SportsEventDetail;
        setEventDetail(data);
        if (data.highlights && data.highlights.length > 0) {
          setActiveHighlightUrl(data.highlights[0].mp4Url);
        }
      }
    } catch {
      setEventDetail({ venue: '', stats: [], keyEvents: [], highlights: [], news: [] });
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const handleOpenInternalEvent = (ev: SportsEvent) => {
    setSelectedEvent(ev);
    setEventDetail(null);
    setActiveHighlightUrl(null);
    setModalSourceIndex(0);
    setModalVideoTab('source');
    setModalViewerMode('clean_proxy');
    setModalIframeNonce(n => n + 1);
    setModalCurrentViewerUrl(primarySportsSource.url);
    setModalActiveChannel(null);
    fetchEventDetail(ev);
  };

  const persistSources = (next: CustomSportsSource[]) => {
    setCustomSources(next);
    try {
      localStorage.setItem(SPORTS_SOURCES_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('cinestream:local-vault-updated'));
    } catch {
      // Ignore storage error
    }
  };

  const normalizeUrl = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  };

  const inferNameFromUrl = (rawUrl: string) => {
    try {
      const parsed = new URL(normalizeUrl(rawUrl));
      return parsed.hostname.replace(/^www\./, '');
    } catch {
      return 'Mi Fuente Deportiva';
    }
  };

  const handleAddCustomSource = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = normalizeUrl(newSourceUrl);
    if (!cleanUrl) return;
    const cleanName = newSourceName.trim() || inferNameFromUrl(cleanUrl);
    const cleanBackup = normalizeUrl(newSourceBackupUrl);

    const created: CustomSportsSource = {
      id: `sport-src-${Date.now()}`,
      name: cleanName,
      url: cleanUrl,
      backupUrls: cleanBackup ? [cleanBackup] : [],
      category: isDirectHlsUrl(cleanUrl) ? 'Señal Directa .m3u8' : newSourceCategory,
      status: 'unknown'
    };
    persistSources([created, ...customSources]);
    setNewSourceName('');
    setNewSourceUrl('');
    setNewSourceBackupUrl('');
  };

  const handlePlayQuickStream = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = normalizeUrl(quickStreamUrl);
    if (!cleanUrl) return;
    const title = quickStreamName.trim() || inferNameFromUrl(cleanUrl);
    setActiveHlsChannel({
      id: `custom-${Date.now()}`,
      name: title,
      url: cleanUrl,
      subtitle: 'Señal directa introducida por ti'
    });
    setShowQuickStreamInput(false);
    setQuickStreamUrl('');
    setQuickStreamName('');
  };

  const handleOpenSourceHere = (src: CustomSportsSource) => {
    if (isDirectHlsUrl(src.url)) {
      setActiveViewerSource(null);
      setActiveHlsChannel({
        id: src.id,
        name: src.name,
        url: src.url,
        subtitle: `Señal Directa · ${src.category}`
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setActiveViewerSource({
      name: src.name,
      url: src.url,
      mode: 'clean_proxy',
      nonce: Date.now()
    });
    setInlineCurrentViewerUrl(src.url);
    setInlineViewerMatchTitle('');
    window.setTimeout(() => {
      inlineViewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleTryNextLiveChannel = () => {
    if (!activeHlsChannel || liveChannels.length === 0) return;
    const currentIdx = liveChannels.findIndex(c => c.id === activeHlsChannel.id);
    const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % liveChannels.length : 0;
    const next = liveChannels[nextIdx];
    if (next) {
      setActiveHlsChannel({
        id: next.id,
        name: next.name,
        url: next.url,
        logo: next.logo,
        quality: next.quality,
        subtitle: `${next.category} · ${next.language === 'ES' ? 'Español' : next.language}`
      });
    }
  };

  const handleSaveEditedDomain = (sourceId: string) => {
    const cleanUrl = normalizeUrl(editingUrlValue);
    if (!cleanUrl) return;
    const backups = editingBackupValue
      .split(',')
      .map(u => normalizeUrl(u))
      .filter(Boolean);

    const updated = customSources.map(src =>
      src.id === sourceId
        ? {
            ...src,
            url: cleanUrl,
            backupUrls: backups,
            status: 'unknown' as ProbeState
          }
        : src
    );
    persistSources(updated);
    setEditingSourceId(null);
  };

  const handleSwapToBackupMirror = (sourceId: string) => {
    const updated = customSources.map(src => {
      if (src.id !== sourceId || !src.backupUrls || src.backupUrls.length === 0) return src;
      const [nextPrimary, ...rest] = src.backupUrls;
      return {
        ...src,
        url: nextPrimary,
        backupUrls: [...rest, src.url],
        status: 'unknown' as ProbeState
      };
    });
    persistSources(updated);
  };

  const handleProbeAllSources = async () => {
    if (customSources.length === 0) return;
    setIsProbingSources(true);
    try {
      const res = await fetch('/api/sports/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          urls: customSources.map(s => s.url)
        })
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results: Array<{
            url: string;
            status: ProbeState;
            latencyMs: number;
            blocksIframe?: boolean;
          }>;
          checkedAt: string;
        };
        const resultMap = new Map(data.results.map(r => [r.url, r]));
        const next = customSources.map(src => {
          const hit = resultMap.get(src.url);
          if (!hit) return src;
          return {
            ...src,
            status: hit.status,
            latencyMs: hit.latencyMs,
            blocksIframe: Boolean(hit.blocksIframe),
            lastCheckedAt: data.checkedAt
          };
        });
        persistSources(next);
      }
    } catch {
      // Keep current state on network failure
    } finally {
      setIsProbingSources(false);
    }
  };

  const handleDeleteSource = (id: string) => {
    const target = customSources.find(s => s.id === id);
    persistSources(customSources.filter(s => s.id !== id));
    if (target && activeViewerSource?.url === target.url) {
      setActiveViewerSource(null);
    }
  };

  const formatMatchTime = (isoDate: string) => {
    try {
      const d = new Date(isoDate);
      return d.toLocaleString('es-ES', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return isoDate;
    }
  };

  const getLaunchHref = (url: string, preferFirefox: boolean) => {
    if (preferFirefox && isAndroidDevice && url.startsWith('https://')) {
      return `intent://${url.replace(/^https:\/\//, '')}#Intent;scheme=https;package=org.mozilla.firefox;end`;
    }
    return url;
  };

  // Match-relevant live HLS channels inside Match Center Modal
  const modalSuggestedChannels = useMemo(() => {
    if (!selectedEvent) return liveChannels.slice(0, 12);
    const sport = selectedEvent.sport.toLowerCase();
    const scoreChannel = (c: LiveSportsChannel) => {
      let s = c.priority;
      if (sport === 'futbol' && (c.category === 'Fútbol' || c.language === 'ES')) s += 40;
      if (sport === 'ufc' && c.category === 'Combate') s += 55;
      if ((sport === 'nba' || sport === 'nfl' || sport === 'mlb') && c.category === 'Baloncesto') {
        s += 45;
      }
      return s;
    };
    return [...liveChannels].sort((a, b) => scoreChannel(b) - scoreChannel(a)).slice(0, 12);
  }, [selectedEvent, liveChannels]);

  return (
    <div className="flex flex-col gap-7">
      {/* Header Banner */}
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-mono uppercase tracking-wider mb-1.5">
            <Radio className="w-4 h-4 animate-pulse" />
            <span>VIDEO DIRECTO EN LA APP · CANALES EN VIVO Y VISOR ANTI-BLOQUEO</span>
          </div>
          <h2 className="font-display text-2xl font-bold text-white">
            Deportes en Directo, Canales TV y Marcadores
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
            Reproduce canales deportivos <strong>en vivo directamente dentro de La App</strong> sin
            anuncios, pega cualquier señal <span className="font-mono text-amber-300">.m3u8</span> o
            abre <span className="font-mono text-amber-300">futbolvivo.tv</span> y tus fuentes con
            el <strong>Visor Interno Limpio</strong> sin bloqueos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleOpenSourceHere(primarySportsSource)}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Tv className="w-4 h-4" />
            <span>Abrir {primarySportsSource.name.split(' ')[0]} Aquí</span>
          </button>
          <button
            type="button"
            onClick={() => fetchScoreboard(selectedSport)}
            disabled={isLoading}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Actualizar Marcadores</span>
          </button>
        </div>
      </div>

      {/* SECTION 0: NATIVE FIRE TV / MOBILE LIVE MATCHES AGENDA (D-PAD READY) */}
      <LiveSportsAgendaSection isTvMode={isTvMode} />

      {/* SECTION 1: LIVE NATIVE HLS SPORTS TV CHANNELS (DIRECT VIDEO INSIDE LA APP) */}
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <h3 className="font-display text-base sm:text-lg font-bold text-white">
                Canales Deportivos en Vivo — Reproductor Nativo Directo
              </h3>
              {totalLiveChannels > 0 && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-[11px] font-bold">
                  {totalLiveChannels} señales
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Toca cualquier canal para ver video real en directo aquí mismo, sin ventanas externas
              ni popups.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowQuickStreamInput(v => !v)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              showQuickStreamInput
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-amber-300'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>Pegar Enlace .m3u8</span>
          </button>
        </div>

        {/* Optional Quick Paste .m3u8 Direct Stream Bar */}
        {showQuickStreamInput && (
          <form
            onSubmit={handlePlayQuickStream}
            className="p-3.5 rounded-xl bg-slate-950 border border-amber-500/40 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch"
          >
            <input
              type="text"
              value={quickStreamName}
              onChange={e => setQuickStreamName(e.target.value)}
              placeholder="Nombre del partido o canal (opcional)"
              className="sm:col-span-3 min-h-[42px] px-3 py-2 bg-[#11141E] border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-500"
            />
            <input
              type="url"
              value={quickStreamUrl}
              onChange={e => setQuickStreamUrl(e.target.value)}
              placeholder="Pega tu enlace directo en vivo (https://.../stream.m3u8)"
              required
              className="sm:col-span-7 min-h-[42px] px-3 py-2 bg-[#11141E] border border-slate-800 rounded-xl text-xs text-white placeholder:text-slate-500 font-mono"
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Reproducir</span>
            </button>
          </form>
        )}

        {/* Active Native HLS Video Player */}
        {activeHlsChannel && (
          <LiveHlsPlayer
            title={activeHlsChannel.name}
            subtitle={activeHlsChannel.subtitle}
            streamUrl={activeHlsChannel.url}
            logo={activeHlsChannel.logo}
            quality={activeHlsChannel.quality}
            onClose={() => setActiveHlsChannel(null)}
            onTryNextChannel={handleTryNextLiveChannel}
          />
        )}

        {/* Channel Category Tabs + Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {CHANNEL_CATEGORIES.map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setChannelCategory(cat.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  channelCategory === cat.id
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-950 hover:bg-slate-900 text-slate-300 border border-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={channelSearch}
              onChange={e => setChannelSearch(e.target.value)}
              placeholder="Buscar canal (beIN, FIFA, DAZN...)"
              className="w-full min-h-[36px] pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Live Channels Grid */}
        {isLoadingChannels ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
            <span>Cargando señales deportivas en directo...</span>
          </div>
        ) : liveChannels.length === 0 ? (
          <div className="p-6 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
            No encontramos canales con ese filtro. Prueba con &quot;Destacados&quot; o limpia la
            búsqueda.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
            {liveChannels.slice(0, 32).map(ch => {
              const isSelected = activeHlsChannel?.id === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    setActiveHlsChannel({
                      id: ch.id,
                      name: ch.name,
                      url: ch.url,
                      logo: ch.logo,
                      quality: ch.quality,
                      subtitle: `${ch.category} · ${ch.language === 'ES' ? 'Español' : ch.language}`
                    })
                  }
                  className={`p-3 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                    isSelected
                      ? 'bg-emerald-500/15 border-emerald-500 shadow-md shadow-emerald-950/30'
                      : 'bg-slate-950/85 border-slate-800/90 hover:border-emerald-500/50 hover:bg-slate-900'
                  }`}
                >
                  {ch.logo ? (
                    <img
                      src={ch.logo}
                      alt={ch.name}
                      loading="lazy"
                      className="w-10 h-10 rounded-lg object-contain bg-slate-900 p-1 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0">
                      <Tv className="w-4 h-4 text-emerald-400" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">{ch.name}</p>
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 text-amber-300 font-mono text-[10px] font-bold">
                        {ch.quality}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 font-mono text-[10px]">
                        {ch.language}
                      </span>
                      <span className="text-[10px] text-slate-400 truncate">{ch.category}</span>
                    </div>
                  </div>

                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: SPORT FILTER TABS & LIVE SCOREBOARD */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {SPORT_CATEGORIES.map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSelectedSport(cat.id);
                  setOnlyLiveFilter(false);
                }}
                className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  selectedSport === cat.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#11141E] hover:bg-slate-900 text-slate-300 border border-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyLiveFilter(v => !v)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              onlyLiveFilter
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-[#11141E] hover:bg-slate-900 text-emerald-300 border border-emerald-500/40'
            }`}
          >
            <Radio className={`w-3.5 h-3.5 ${liveEventCount > 0 ? 'animate-pulse' : ''}`} />
            <span>Solo En Vivo ({liveEventCount})</span>
          </button>
        </div>

        {/* Live & Upcoming Matches Grid */}
        {isLoading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400">
            <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
            <span className="text-xs">Cargando partidos y marcadores en tiempo real...</span>
          </div>
        ) : errorMsg ? (
          <div className="p-5 rounded-2xl bg-rose-950/30 border border-rose-800/50 text-xs text-rose-200">
            {errorMsg}
          </div>
        ) : visibleEvents.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#11141E] border border-slate-800 text-center text-sm text-slate-400">
            {onlyLiveFilter
              ? 'No hay partidos jugándose en este instante en esta liga. Desactiva "Solo En Vivo" para ver los próximos encuentros.'
              : 'No hay partidos programados hoy en esta competición. Prueba con otra liga arriba.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleEvents.map(ev => {
              const isLive = ev.statusState === 'in';
              const isFinished = ev.statusState === 'post';
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => handleOpenInternalEvent(ev)}
                  className={`p-4 rounded-2xl border bg-[#11141E] hover:bg-[#161A28] text-left flex flex-col justify-between gap-3.5 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                    isLive
                      ? 'border-emerald-500/60 shadow-lg shadow-emerald-950/30'
                      : 'border-slate-800/90 hover:border-amber-500/50'
                  }`}
                >
                  <div className="flex flex-col gap-3 w-full">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-amber-400 font-semibold truncate">{ev.league}</span>
                      {isLive ? (
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-1 shrink-0">
                          <Radio className="w-3 h-3 animate-pulse" />
                          <span>EN VIVO · {ev.statusDetail}</span>
                        </span>
                      ) : isFinished ? (
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                          {ev.statusDetail || 'Finalizado'}
                        </span>
                      ) : (
                        <span className="text-slate-400 flex items-center gap-1 shrink-0">
                          <Calendar className="w-3 h-3 text-amber-400" />
                          <span>{formatMatchTime(ev.date)}</span>
                        </span>
                      )}
                    </div>

                    {/* Teams & Scores */}
                    <div className="flex flex-col gap-2.5">
                      {[ev.home, ev.away].map((team, idx) => (
                        <div
                          key={`${ev.id}-${idx}`}
                          className="flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {team.logo ? (
                              <img
                                src={team.logo}
                                alt={team.name}
                                className="w-7 h-7 object-contain shrink-0"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-slate-800 shrink-0" />
                            )}
                            <span
                              className={`text-sm truncate ${
                                team.winner ? 'font-bold text-white' : 'font-medium text-slate-200'
                              }`}
                            >
                              {team.name}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-base tabular-nums font-bold ${
                              isLive
                                ? 'text-emerald-300'
                                : team.winner
                                ? 'text-amber-400'
                                : 'text-slate-300'
                            }`}
                          >
                            {ev.statusState === 'pre' ? '—' : team.score}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Internal Open Match Center CTA */}
                  <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 w-full">
                    <span className="text-[11px] text-slate-400 truncate">
                      {ev.broadcast ? `TV: ${ev.broadcast}` : 'Centro de Partido'}
                    </span>
                    <span
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 shrink-0 ${
                        isLive
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-amber-500/20 border border-amber-500/40 text-amber-300'
                      }`}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{isLive ? 'Ver En Vivo' : 'Abrir Partido'}</span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 3: PERSONAL SPORTS SOURCES + INTERNAL CLEAN ANTI-BLOCK VIEWER */}
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">
                Mis Fuentes Deportivas y Enlaces Directos ({customSources.length})
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Guarda sitios como <span className="font-mono text-amber-300">futbolvivo.tv</span> o
              enlaces directos <span className="font-mono text-emerald-300">.m3u8</span>. Ahora{' '}
              <strong>Abrir Aquí</strong> usa el <strong>Visor Interno Limpio</strong> para saltar
              bloqueos y quitar ventanas emergentes dentro de La App.
            </p>
          </div>

          {customSources.length > 0 && (
            <button
              type="button"
              onClick={handleProbeAllSources}
              disabled={isProbingSources}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Activity className={`w-3.5 h-3.5 ${isProbingSources ? 'animate-pulse' : ''}`} />
              <span>{isProbingSources ? 'Comprobando...' : 'Comprobar Estado (Ping)'}</span>
            </button>
          )}
        </div>

        <form
          onSubmit={handleAddCustomSource}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch"
        >
          <input
            type="text"
            value={newSourceName}
            onChange={e => setNewSourceName(e.target.value)}
            placeholder="Nombre (ej: Fútbol Vivo, Canal HD...)"
            className="sm:col-span-3 min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-500"
          />
          <input
            type="text"
            value={newSourceUrl}
            onChange={e => setNewSourceUrl(e.target.value)}
            placeholder="URL web o señal directa .m3u8 (https://...)"
            required
            className="sm:col-span-4 min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-500 font-mono"
          />
          <input
            type="text"
            value={newSourceBackupUrl}
            onChange={e => setNewSourceBackupUrl(e.target.value)}
            placeholder="Espejo de respaldo (opcional)"
            className="sm:col-span-3 min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs sm:text-sm text-white placeholder:text-slate-500 font-mono"
          />
          <select
            value={newSourceCategory}
            onChange={e => setNewSourceCategory(e.target.value)}
            aria-label="Categoría deportiva"
            className="sm:col-span-2 min-h-[44px] px-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200"
          >
            <option value="Fútbol / General">Fútbol</option>
            <option value="NBA / Basket">NBA</option>
            <option value="NFL / MLB">NFL / MLB</option>
            <option value="UFC / Boxeo">UFC / Boxeo</option>
            <option value="Multideporte">Multideporte</option>
          </select>
          <div className="sm:col-span-12 flex justify-end">
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Añadir Nueva Fuente</span>
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {customSources.map((src, idx) => {
            const isEditing = editingSourceId === src.id;
            const isHls = isDirectHlsUrl(src.url);
            return (
              <div
                key={src.id}
                className={`p-3.5 rounded-xl bg-slate-950/85 border flex flex-col justify-between gap-3 ${
                  idx === 0 ? 'border-amber-500/50' : 'border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-mono uppercase text-amber-400">
                        {idx === 0 ? '★ Principal · ' : ''}
                        {src.category}
                      </span>
                      {isHls ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-mono font-bold">
                          VIDEO NATIVO .M3U8
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-mono">
                          Visor Interno Limpio
                        </span>
                      )}
                      {src.status && src.status !== 'unknown' && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                            src.status === 'online'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : src.status === 'degraded'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {src.status === 'online'
                            ? `ONLINE${src.latencyMs ? ` · ${src.latencyMs}ms` : ''}`
                            : src.status === 'degraded'
                            ? 'LENTO'
                            : 'CAÍDO'}
                        </span>
                      )}
                    </div>
                    <h4 className="font-display text-sm font-bold text-white truncate mt-0.5">
                      {src.name}
                    </h4>
                    <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                      {src.url}
                    </p>
                    {src.backupUrls && src.backupUrls.length > 0 && (
                      <p className="text-[10px] font-mono text-slate-500 truncate mt-0.5">
                        Respaldo: {src.backupUrls[0]}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) {
                          setEditingSourceId(null);
                        } else {
                          setEditingSourceId(src.id);
                          setEditingUrlValue(src.url);
                          setEditingBackupValue((src.backupUrls || []).join(', '));
                        }
                      }}
                      title="Actualizar dominio o espejos"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-slate-900"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {customSources.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSource(src.id)}
                        aria-label={`Eliminar ${src.name}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-900"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {isEditing ? (
                  <div className="flex flex-col gap-2 pt-2 border-t border-slate-800">
                    <input
                      type="text"
                      value={editingUrlValue}
                      onChange={e => setEditingUrlValue(e.target.value)}
                      placeholder="Nuevo dominio principal (https://...)"
                      className="min-h-[36px] px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-white font-mono"
                    />
                    <input
                      type="text"
                      value={editingBackupValue}
                      onChange={e => setEditingBackupValue(e.target.value)}
                      placeholder="Espejos separados por coma"
                      className="min-h-[36px] px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs text-slate-200 font-mono"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingSourceId(null)}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 text-xs text-slate-400"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEditedDomain(src.id)}
                        className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Guardar Dominio</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenSourceHere(src)}
                      className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{isHls ? 'Reproducir Directo' : 'Abrir Aquí'}</span>
                    </button>
                    {!isNativeApp && (
                      <a
                        href={getLaunchHref(src.url, true)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>{isAndroidDevice ? 'Firefox' : 'Pestaña'}</span>
                        <ExternalLink className="w-3 h-3 text-amber-400" />
                      </a>
                    )}
                    {src.backupUrls && src.backupUrls.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSwapToBackupMirror(src.id)}
                        title="Cambiar al dominio de respaldo"
                        className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 text-xs font-semibold flex items-center gap-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Espejo</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Inline Anti-Block Internal Sports Viewer */}
        {activeViewerSource && (
          <div
            ref={inlineViewerRef}
            className="mt-2 rounded-2xl overflow-hidden border border-amber-500/40 bg-black flex flex-col"
          >
            <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2.5">
                {inlineViewerMatchTitle && (
                  <button
                    type="button"
                    onClick={() => {
                      setInlineCurrentViewerUrl(activeViewerSource.url);
                      setInlineViewerMatchTitle('');
                      setActiveViewerSource(prev =>
                        prev ? { ...prev, nonce: Date.now() } : null
                      );
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Volver a la Agenda</span>
                  </button>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {inlineViewerMatchTitle
                      ? `En Vivo: ${inlineViewerMatchTitle}`
                      : `Visor Interno Deportivo: ${activeViewerSource.name}`}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 truncate">
                    {inlineCurrentViewerUrl || activeViewerSource.url}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setActiveViewerSource(prev =>
                      prev
                        ? {
                            ...prev,
                            mode: prev.mode === 'clean_proxy' ? 'direct_iframe' : 'clean_proxy',
                            nonce: Date.now()
                          }
                        : null
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 text-xs font-semibold"
                >
                  {activeViewerSource.mode === 'clean_proxy'
                    ? 'Modo: Visor Limpio'
                    : 'Modo: Iframe Directo'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInlineCurrentViewerUrl(activeViewerSource.url);
                    setInlineViewerMatchTitle('');
                    setActiveViewerSource(prev => (prev ? { ...prev, nonce: Date.now() } : null));
                  }}
                  title="Volver al inicio de la agenda"
                  className="p-1.5 rounded-lg bg-slate-900 text-slate-300 hover:text-amber-300 border border-slate-700"
                >
                  <Home className="w-4 h-4" />
                </button>
                {!isNativeApp && (
                  <a
                    href={getLaunchHref(inlineCurrentViewerUrl || activeViewerSource.url, true)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1"
                  >
                    <span>{isAndroidDevice ? 'Firefox' : 'Pestaña'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setInlineViewerMatchTitle('');
                    setActiveViewerSource(null);
                  }}
                  className="p-1.5 rounded-lg bg-slate-900 text-slate-300 hover:text-white border border-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <iframe
              key={`${activeViewerSource.url}-${activeViewerSource.mode}-${activeViewerSource.nonce}`}
              src={buildViewerIframeSrc(activeViewerSource.url, activeViewerSource.mode)}
              title={activeViewerSource.name}
              referrerPolicy="origin"
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              className="w-full min-h-[540px] h-[68vh] border-0 bg-black"
            />
          </div>
        )}
      </div>

      {/* SECTION 4: OFFICIAL FREE PUBLIC SPORTS PORTALS */}
      <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <h3 className="font-display text-base font-bold text-white">
            Portales Deportivos Oficiales y Gratuitos
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {OFFICIAL_FREE_PORTALS.map(portal => (
            <div
              key={portal.id}
              className="p-3.5 rounded-xl bg-slate-950/85 border border-slate-800 flex flex-col justify-between gap-3"
            >
              <div>
                <span className="text-[10px] font-mono uppercase text-emerald-400 block">
                  {portal.category}
                </span>
                <h4 className="font-display text-sm font-bold text-white mt-0.5">{portal.name}</h4>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">{portal.description}</p>
              </div>
              <a
                href={portal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Abrir Portal Oficial</span>
                <ExternalLink className="w-3.5 h-3.5 text-emerald-400" />
              </a>
            </div>
          ))}
        </div>
      </div>

      {/* INTERNAL SPORTS MATCH CENTER MODAL (WITH REAL DIRECT VIDEO + ANTI-BLOCK VIEWER) */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-[#07080D] overflow-y-auto flex flex-col">
          {/* Sticky Top Bar */}
          <div className="sticky top-0 z-40 bg-[#0A0C14]/95 backdrop-blur-md border-b border-slate-800/90 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shadow-lg">
            <button
              type="button"
              onClick={() => setSelectedEvent(null)}
              className="min-h-[42px] px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-amber-400" />
              <span>Volver Atrás</span>
            </button>

            <div className="min-w-0 flex-1 text-center">
              <p className="font-display text-xs sm:text-sm font-bold text-white truncate">
                {selectedEvent.shortName}{' '}
                <span className="text-amber-400 font-mono">({selectedEvent.league})</span>
              </p>
            </div>

            <button
              type="button"
              onClick={() => fetchEventDetail(selectedEvent)}
              disabled={isLoadingDetail}
              className="min-h-[42px] px-3.5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDetail ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Actualizar</span>
            </button>
          </div>

          {/* Match Center Content */}
          <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6 pb-20">
            {/* 1. Live Scoreboard Hero Card */}
            <div className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="text-amber-400 font-bold">{selectedEvent.league}</span>
                {selectedEvent.statusState === 'in' ? (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5 animate-pulse" />
                    <span>EN VIVO · {selectedEvent.statusDetail}</span>
                  </span>
                ) : selectedEvent.statusState === 'post' ? (
                  <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                    {selectedEvent.statusDetail || 'Finalizado'}
                  </span>
                ) : (
                  <span className="text-slate-300 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    <span>{formatMatchTime(selectedEvent.date)}</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 items-center gap-3 py-2">
                <div className="flex flex-col items-center text-center gap-2">
                  {selectedEvent.home.logo ? (
                    <img
                      src={selectedEvent.home.logo}
                      alt={selectedEvent.home.name}
                      className="w-14 h-14 sm:w-16 sm:h-16 object-contain"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-slate-800" />
                  )}
                  <span className="font-display text-xs sm:text-base font-bold text-white leading-tight">
                    {selectedEvent.home.name}
                  </span>
                </div>

                <div className="flex flex-col items-center justify-center gap-1">
                  <div className="font-mono text-3xl sm:text-5xl font-extrabold text-white tabular-nums tracking-tight">
                    {selectedEvent.statusState === 'pre'
                      ? 'VS'
                      : `${selectedEvent.home.score} - ${selectedEvent.away.score}`}
                  </div>
                  {selectedEvent.broadcast && (
                    <span className="text-[11px] font-mono text-slate-400 text-center">
                      TV: {selectedEvent.broadcast}
                    </span>
                  )}
                </div>

                <div className="flex flex-col items-center text-center gap-2">
                  {selectedEvent.away.logo ? (
                    <img
                      src={selectedEvent.away.logo}
                      alt={selectedEvent.away.name}
                      className="w-14 h-14 sm:w-16 sm:h-16 object-contain"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-slate-800" />
                  )}
                  <span className="font-display text-xs sm:text-base font-bold text-white leading-tight">
                    {selectedEvent.away.name}
                  </span>
                </div>
              </div>

              {eventDetail?.venue && (
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-center gap-1.5 text-xs text-slate-400">
                  <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>{eventDetail.venue}</span>
                </div>
              )}
            </div>

            {/* 2. UNIFIED DIRECT VIDEO PLAYER PANEL (ANTI-BLOCK VIEWER + NATIVE HLS CHANNELS) */}
            <div className="bg-[#11141E] border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
              {/* Top Video Mode Selector */}
              <div className="px-4 sm:px-5 py-3 bg-[#0C0F18] border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalVideoTab('source')}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      modalVideoTab === 'source'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 text-slate-300 border border-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <Tv className="w-3.5 h-3.5" />
                    <span>Visor Interno ({modalSelectedSource.name.split(' ')[0]})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalVideoTab('channels');
                      if (!modalActiveChannel && modalSuggestedChannels.length > 0) {
                        setModalActiveChannel(modalSuggestedChannels[0]);
                      }
                    }}
                    className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                      modalVideoTab === 'channels'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-900 text-emerald-300 border border-emerald-500/40 hover:bg-slate-800'
                    }`}
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Canales en Vivo (Video Directo)</span>
                  </button>
                </div>

                {modalVideoTab === 'source' && customSources.length > 1 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    {customSources.map((src, i) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => {
                          setModalSourceIndex(i);
                          setModalCurrentViewerUrl(src.url);
                          setModalIframeNonce(n => n + 1);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap ${
                          i === modalSourceIndex
                            ? 'bg-amber-500/20 border border-amber-400 text-amber-300'
                            : 'bg-slate-900 text-slate-300 border border-slate-700'
                        }`}
                      >
                        {src.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {modalVideoTab === 'source' ? (
                isDirectHlsUrl(modalSelectedSource.url) ? (
                  <div className="p-3 bg-black">
                    <LiveHlsPlayer
                      title={modalSelectedSource.name}
                      subtitle={selectedEvent.name}
                      streamUrl={modalSelectedSource.url}
                    />
                  </div>
                ) : (
                  <div className="flex flex-col">
                    <iframe
                      key={`${modalSelectedSource.url}-${modalViewerMode}-${modalIframeNonce}`}
                      src={buildViewerIframeSrc(modalSelectedSource.url, modalViewerMode)}
                      title={`Visor ${modalSelectedSource.name}`}
                      referrerPolicy="origin"
                      allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="w-full min-h-[500px] h-[64vh] border-0 bg-black"
                    />
                    <div className="px-4 py-2.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <div className="flex flex-wrap items-center gap-2">
                        {modalViewerMatchTitle && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalCurrentViewerUrl(modalSelectedSource.url);
                              setModalViewerMatchTitle('');
                              setModalIframeNonce(n => n + 1);
                            }}
                            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-1"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Volver a la Agenda</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setModalViewerMode(m =>
                              m === 'clean_proxy' ? 'direct_iframe' : 'clean_proxy'
                            );
                            setModalViewerMatchTitle('');
                            setModalIframeNonce(n => n + 1);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 font-semibold"
                        >
                          {modalViewerMode === 'clean_proxy'
                            ? 'Visor Limpio Activo (Sin Bloqueo)'
                            : 'Iframe Directo'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setModalCurrentViewerUrl(modalSelectedSource.url);
                            setModalViewerMatchTitle('');
                            setModalIframeNonce(n => n + 1);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center gap-1"
                        >
                          <Home className="w-3 h-3" />
                          <span>Inicio</span>
                        </button>
                      </div>
                      {!isNativeApp && (
                        <a
                          href={getLaunchHref(
                            modalCurrentViewerUrl || modalSelectedSource.url,
                            true
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-amber-400 hover:underline font-semibold flex items-center gap-1"
                        >
                          <span>{isAndroidDevice ? 'Abrir en Firefox Anti-Ad' : 'Abrir en Pestaña'}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                )
              ) : (
                <div className="p-4 bg-[#0B0E17] flex flex-col gap-3.5">
                  {modalActiveChannel ? (
                    <LiveHlsPlayer
                      title={modalActiveChannel.name}
                      subtitle={`${modalActiveChannel.category} · Video en directo dentro de La App`}
                      streamUrl={modalActiveChannel.url}
                      logo={modalActiveChannel.logo}
                      quality={modalActiveChannel.quality}
                      onTryNextChannel={() => {
                        const idx = modalSuggestedChannels.findIndex(
                          c => c.id === modalActiveChannel.id
                        );
                        const next =
                          modalSuggestedChannels[(idx + 1) % modalSuggestedChannels.length];
                        if (next) setModalActiveChannel(next);
                      }}
                    />
                  ) : (
                    <div className="p-6 rounded-xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
                      Elige un canal deportivo abajo para reproducir video en vivo al instante.
                    </div>
                  )}

                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {modalSuggestedChannels.map(ch => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setModalActiveChannel(ch)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                          modalActiveChannel?.id === ch.id
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                            : 'bg-slate-950 hover:bg-slate-900 text-slate-200 border-slate-800'
                        }`}
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{ch.name}</span>
                        <span className="opacity-75 font-mono text-[10px]">{ch.quality}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3. OFFICIAL VIDEO HIGHLIGHTS (Played Natively Inside La App when available) */}
            {eventDetail && eventDetail.highlights.length > 0 && (
              <div className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <Film className="w-5 h-5 text-amber-400" />
                  <h3 className="font-display text-base font-bold text-white">
                    Resúmenes y Mejores Jugadas en Video ({eventDetail.highlights.length})
                  </h3>
                </div>
                {activeHighlightUrl && (
                  <video
                    key={activeHighlightUrl}
                    src={activeHighlightUrl}
                    controls
                    playsInline
                    className="w-full aspect-video rounded-xl bg-black border border-slate-800"
                  />
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {eventDetail.highlights.map(clip => (
                    <button
                      key={clip.id}
                      type="button"
                      onClick={() => setActiveHighlightUrl(clip.mp4Url)}
                      className={`p-2.5 rounded-xl border text-left flex items-center gap-3 transition-colors ${
                        activeHighlightUrl === clip.mp4Url
                          ? 'bg-amber-500/15 border-amber-500 text-white'
                          : 'bg-slate-950 border-slate-800 hover:border-slate-700 text-slate-200'
                      }`}
                    >
                      {clip.thumbnail && (
                        <img
                          src={clip.thumbnail}
                          alt={clip.headline}
                          className="w-20 h-12 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <span className="text-xs font-semibold line-clamp-2">{clip.headline}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 4. LIVE MATCH STATS & KEY PLAYS */}
            {isLoadingDetail ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
                <span>Cargando estadísticas y jugadas en directo...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {eventDetail && eventDetail.stats.length > 0 && (
                  <div className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-3.5">
                    <div className="flex items-center gap-2">
                      <BarChart3 className="w-5 h-5 text-amber-400" />
                      <h3 className="font-display text-base font-bold text-white">
                        Estadísticas del Partido
                      </h3>
                    </div>
                    <div className="flex flex-col gap-2.5">
                      {eventDetail.stats.map(st => (
                        <div
                          key={st.label}
                          className="px-3.5 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800/80 grid grid-cols-3 items-center text-xs gap-2"
                        >
                          <span className="font-mono font-bold text-white text-left">
                            {st.homeValue}
                          </span>
                          <span className="text-slate-400 text-center truncate">{st.label}</span>
                          <span className="font-mono font-bold text-amber-300 text-right">
                            {st.awayValue}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {eventDetail && eventDetail.keyEvents.length > 0 && (
                  <div className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-3.5">
                    <div className="flex items-center gap-2">
                      <Activity className="w-5 h-5 text-emerald-400" />
                      <h3 className="font-display text-base font-bold text-white">
                        Minuto a Minuto e Incidencias
                      </h3>
                    </div>
                    <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-1">
                      {eventDetail.keyEvents.map(ke => (
                        <div
                          key={ke.id}
                          className="p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 flex items-start gap-3 text-xs"
                        >
                          {ke.clock && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono font-bold shrink-0">
                              {ke.clock}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-white">{ke.type}</p>
                            {ke.text && (
                              <p className="text-slate-300 mt-0.5 leading-relaxed">{ke.text}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {eventDetail && eventDetail.news.length > 0 && (
                  <div className="lg:col-span-2 bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-3">
                    <h3 className="font-display text-base font-bold text-white">
                      Crónica y Noticias del Encuentro
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {eventDetail.news.map(item => (
                        <div
                          key={item.id}
                          className="p-3.5 rounded-xl bg-slate-950/85 border border-slate-800/80"
                        >
                          <p className="text-sm font-bold text-white leading-snug">
                            {item.headline}
                          </p>
                          {item.description && (
                            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                              {item.description}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
