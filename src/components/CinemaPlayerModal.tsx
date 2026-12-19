import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Captions,
  Download,
  ExternalLink,
  FastForward,
  Heart,
  Languages,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  Palette,
  Pause,
  Play,
  RefreshCw,
  Rewind,
  Search,
  ShieldCheck,
  SkipForward,
  SlidersHorizontal,
  Tv,
  Upload,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import {
  buildVidSrcEmbedUrl,
  EpisodeInfo,
  formatSecondsToTimestamp,
  MediaItem
} from '../data/imdbCatalog';
import { MovieSaga, sagaEntryToMediaItem } from '../data/movieSagas';
import { buildSeriesEpisodeIndex, searchSeriesEpisodes } from '../utils/episodeIndex';
import { DEFAULT_SUBTITLE_APPEARANCE, SubtitleAppearance } from '../utils/i18n';
import {
  parseSrtOrVtt,
  serializeCuesToSrt,
  SubtitleCue,
  SubtitleTrack
} from '../utils/subtitleParser';
import { readFastCache, writeFastCache } from '../utils/localCache';
import { AdShieldMode, DomainMirror, WatchProgressEntry } from '../../server';
import { SimilarTitlesSection } from './SimilarTitlesSection';
import { MediaPoster } from './MediaPoster';
import { getSubtitleOverlayPresentation, SubtitleStyleEditor } from './SubtitleStyleEditor';

interface CinemaPlayerModalProps {
  item: MediaItem;
  activeDomain: string;
  mirrors: DomainMirror[];
  adShieldLevel: AdShieldMode;
  initialProgress?: WatchProgressEntry;
  deviceLabel: string;
  onClose: () => void;
  onChangeDomain: (domain: string) => void;
  onAutoRotateDomain: () => Promise<void>;
  onChangeAdShield: (level: AdShieldMode) => void;
  onSaveProgress: (entry: WatchProgressEntry, options?: { immediate?: boolean }) => void;
  onToggleListMembership: (listId: string, imdbId: string) => void;
  watchedEpisodeKeys?: string[];
  onToggleEpisodeWatched?: (
    imdbId: string,
    season: number,
    episode: number,
    forceWatched?: boolean
  ) => void;
  favoriteListId?: string;
  isFavorite: boolean;
  defaultSubtitleLang?: string;
  defaultDsLang?: string;
  defaultSubFontSize?: 'normal' | 'large' | 'tv';
  subtitleStyle?: SubtitleAppearance;
  onChangeSubtitleStyle?: (next: SubtitleAppearance) => void;
  catalog?: MediaItem[];
  sagas?: MovieSaga[];
  onSelectSimilarMedia?: (nextItem: MediaItem) => void;
  onPlaySimilarMedia?: (nextItem: MediaItem) => void;
  onOpenQuickActions?: (nextItem: MediaItem) => void;
  onRegisterCatalogItems?: (items: MediaItem[]) => void;
  isTvMode?: boolean;
}

interface RemoteSubtitleResult {
  id: string;
  label: string;
  language: string;
  langCode: string;
  source: string;
  releaseMatch?: boolean;
  downloads?: number;
  srtContent?: string;
  downloadUrl?: string;
}

const TARGET_LANGUAGES = [
  'Español',
  'Español (Latinoamérica)',
  'Español (España)',
  'Portugués',
  'Francés',
  'Italiano',
  'Alemán',
  'Inglés'
];

export const CinemaPlayerModal: React.FC<CinemaPlayerModalProps> = ({
  item,
  activeDomain,
  mirrors,
  adShieldLevel,
  initialProgress,
  deviceLabel,
  onClose,
  onChangeDomain,
  onAutoRotateDomain,
  onChangeAdShield,
  onSaveProgress,
  onToggleListMembership,
  watchedEpisodeKeys = [],
  onToggleEpisodeWatched,
  favoriteListId,
  isFavorite,
  defaultSubtitleLang = 'Español',
  defaultDsLang = 'es,en',
  defaultSubFontSize = 'large',
  subtitleStyle,
  onChangeSubtitleStyle,
  catalog = [],
  sagas,
  onSelectSimilarMedia,
  onPlaySimilarMedia,
  onOpenQuickActions,
  onRegisterCatalogItems,
  isTvMode = false
}) => {
  const [season, setSeason] = useState<number>(initialProgress?.season || 1);
  const [episode, setEpisode] = useState<number>(initialProgress?.episode || 1);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(
    initialProgress?.elapsedSeconds || 0
  );
  const [resumeStartAt, setResumeStartAt] = useState<number>(
    initialProgress?.elapsedSeconds || 0
  );
  const [durationSeconds, setDurationSeconds] = useState<number>(
    initialProgress?.durationSeconds || (item.type === 'series' ? 3480 : 9000)
  );
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [isTheaterFullscreen, setIsTheaterFullscreen] = useState<boolean>(false);
  const [isRotatingMirror, setIsRotatingMirror] = useState<boolean>(false);
  const [syncConfirmedToast, setSyncConfirmedToast] = useState<boolean>(false);
  const [customSeasonCount] = useState<number>(item.totalSeasons || 1);

  // Official vidsrc.sh postMessage Event & External Remote Control State
  const [livePlayerStatus, setLivePlayerStatus] = useState<
    'idle' | 'playing' | 'paused' | 'completed' | 'seeked'
  >('idle');
  const [hasReceivedPlayerEvent, setHasReceivedPlayerEvent] = useState<boolean>(false);
  const [firstPlayHint, setFirstPlayHint] = useState<string | null>(null);
  const [pulseVideoFrame, setPulseVideoFrame] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [dsLangPriority, setDsLangPriority] = useState<string>(defaultDsLang);

  // Sleep Timer (0=Off, 1=30m, 2=60m, 3=90m, 4=End of video) & «¿Sigues viendo?» Guard (Web & Android Mobile)
  const [sleepTimerMode, setSleepTimerMode] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [isStillWatchingOpen, setIsStillWatchingOpen] = useState<boolean>(false);
  const [stillWatchingCountdown, setStillWatchingCountdown] = useState<number>(30);
  const [pendingAutoNextEpisode, setPendingAutoNextEpisode] = useState<number | null>(null);
  const consecutiveAutoEpisodesRef = useRef<number>(0);
  const sleepTimerModeRef = useRef<0 | 1 | 2 | 3 | 4>(0);
  sleepTimerModeRef.current = sleepTimerMode;
  const lastAutoPersistMsRef = useRef<number>(0);
  const lastElapsedUiUpdateMsRef = useRef<number>(0);
  const latestElapsedSecRef = useRef<number>(elapsedSeconds);
  const latestPreciseElapsedSecRef = useRef<number>(elapsedSeconds);
  const loadedSubTracksCacheRef = useRef<Map<string, SubtitleTrack>>(new Map());
  const lastMobileFsSubRef = useRef<string>('');
  const translationJobIdRef = useRef<number>(0);
  const seasonRef = useRef<number>(season);
  seasonRef.current = season;
  const episodeRef = useRef<number>(episode);
  episodeRef.current = episode;
  const durationSecondsRef = useRef<number>(durationSeconds);
  durationSecondsRef.current = durationSeconds;
  const catalogRef = useRef<MediaItem[]>(catalog);
  catalogRef.current = catalog;
  const sagasRef = useRef<MovieSaga[] | undefined>(sagas);
  sagasRef.current = sagas;
  const onRegisterCatalogItemsRef = useRef(onRegisterCatalogItems);
  onRegisterCatalogItemsRef.current = onRegisterCatalogItems;
  const itemGenresRef = useRef<string[]>(item.genres);
  itemGenresRef.current = item.genres;
  const showFloatingSubOverlayRef = useRef<boolean>(false);

  // On-demand Subtitle Search, AI Translation & Optional Overlay State
  // By default, El Sitio's own native subtitles (ds_lang) are used cleanly with ZERO clutter on the video.
  const [availableSubtitles, setAvailableSubtitles] = useState<RemoteSubtitleResult[]>([]);
  const [isSearchingSubs, setIsSearchingSubs] = useState<boolean>(false);
  const [isLoadingSubTrack, setIsLoadingSubTrack] = useState<boolean>(false);
  const [activeSubTrack, setActiveSubTrack] = useState<SubtitleTrack | null>(null);
  const [showFloatingSubOverlay, setShowFloatingSubOverlay] = useState<boolean>(false);
  showFloatingSubOverlayRef.current = showFloatingSubOverlay;
  const [subClockRunning, setSubClockRunning] = useState<boolean>(false);
  const [subClockSeconds, setSubClockSeconds] = useState<number>(0);
  const [subOffsetSeconds, setSubOffsetSeconds] = useState<number>(0);
  const [activeSubStyle, setActiveSubStyle] = useState<SubtitleAppearance>(() =>
    subtitleStyle
      ? { ...subtitleStyle }
      : { ...DEFAULT_SUBTITLE_APPEARANCE, fontSize: defaultSubFontSize }
  );
  const [showSubStyleEditor, setShowSubStyleEditor] = useState<boolean>(false);
  const subFontSize = activeSubStyle.fontSize;

  useEffect(() => {
    if (subtitleStyle) {
      setActiveSubStyle(subtitleStyle);
    }
  }, [subtitleStyle]);

  const handleApplySubStyle = (next: SubtitleAppearance) => {
    setActiveSubStyle(next);
    onChangeSubtitleStyle?.(next);
    try {
      window.CineStreamNative?.setSubtitleStyle?.(JSON.stringify(next));
    } catch {
      // Ignore bridge error
    }
  };

  const setSubFontSize = (sz: 'normal' | 'large' | 'tv') => {
    handleApplySubStyle({ ...activeSubStyle, fontSize: sz });
  };

  const [targetTranslateLang, setTargetTranslateLang] = useState<string>(defaultSubtitleLang);
  const [isTranslatingSubs, setIsTranslatingSubs] = useState<boolean>(false);
  const [subStatusMsg, setSubStatusMsg] = useState<string | null>(null);
  const [subErrorMsg, setSubErrorMsg] = useState<string | null>(null);
  const [iosTipDismissed, setIosTipDismissed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' &&
        window.sessionStorage.getItem('cinestream:ios_adblock_tip_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [copiedIosLink, setCopiedIosLink] = useState<boolean>(false);

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Live complete seasons & episodes guide for series (loads ALL ordered seasons from IMDb/Cinemeta)
  const [liveSeasonsMap, setLiveSeasonsMap] = useState<
    Record<number, EpisodeInfo[]> | undefined
  >(item.seasons);
  const [liveTotalSeasons, setLiveTotalSeasons] = useState<number>(item.totalSeasons || 1);

  useEffect(() => {
    setLiveSeasonsMap(item.seasons);
    setLiveTotalSeasons(item.totalSeasons || 1);
    if (item.type !== 'series') return;

    let active = true;
    fetch(`/api/imdb/meta/series/${item.imdbId}`)
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active || !data?.meta?.seasons) return;
        const incoming = data.meta.seasons as Record<number, EpisodeInfo[]>;
        const countEp = (s?: Record<number, EpisodeInfo[]>) =>
          s
            ? Object.values(s).reduce(
                (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
                0
              )
            : 0;
        if (countEp(incoming) >= countEp(item.seasons)) {
          setLiveSeasonsMap(incoming);
          setLiveTotalSeasons(
            Object.keys(incoming).length || data.meta.totalSeasons || item.totalSeasons || 1
          );
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [item.imdbId, item.type, item.seasons, item.totalSeasons]);

  const rawSeasonKeys = liveSeasonsMap
    ? Object.keys(liveSeasonsMap)
        .map(Number)
        .filter(n => Number.isFinite(n) && n > 0)
    : [];
  const maxSeasonNum =
    rawSeasonKeys.length > 0
      ? Math.max(liveTotalSeasons, ...rawSeasonKeys)
      : Math.max(1, item.totalSeasons || customSeasonCount);
  const availableSeasons: number[] = Array.from(
    { length: Math.max(1, maxSeasonNum) },
    (_, idx) => idx + 1
  );

  const currentSeasonEpisodes: EpisodeInfo[] =
    liveSeasonsMap &&
    Array.isArray(liveSeasonsMap[season]) &&
    liveSeasonsMap[season].length > 0
      ? [...liveSeasonsMap[season]].sort((a, b) => a.episode - b.episode)
      : Array.from({ length: 10 }, (_, idx) => ({
          episode: idx + 1,
          title: `Episodio ${idx + 1}`,
          duration: '52m'
        }));

  const currentEpisodeObj = currentSeasonEpisodes.find(ep => ep.episode === episode);
  const currentSeasonEpisodesLenRef = useRef<number>(currentSeasonEpisodes.length);
  currentSeasonEpisodesLenRef.current = currentSeasonEpisodes.length;

  const [playerEpisodeSearch, setPlayerEpisodeSearch] = useState<string>('');
  useEffect(() => {
    setPlayerEpisodeSearch('');
  }, [item.imdbId]);

  const seriesEpisodeIndex = useMemo(
    () => buildSeriesEpisodeIndex(liveSeasonsMap, availableSeasons),
    [liveSeasonsMap, maxSeasonNum]
  );

  const playerEpisodeMatches = useMemo(
    () => searchSeriesEpisodes(seriesEpisodeIndex, playerEpisodeSearch, 12),
    [seriesEpisodeIndex, playerEpisodeSearch]
  );

  const showGlobalEpisodeNumbers =
    availableSeasons.length > 1 && seriesEpisodeIndex.totalEpisodes > 1;

  const embedUrl = buildVidSrcEmbedUrl({
    domain: activeDomain,
    imdbId: item.imdbId,
    type: item.type,
    season,
    episode,
    adShieldLevel,
    dsLang: dsLangPriority,
    startAtSeconds: resumeStartAt,
    autoNext: true
  });

  const progressPercent = Math.min(
    100,
    Math.max(1, Math.round((elapsedSeconds / Math.max(1, durationSeconds)) * 100))
  );

  useEffect(() => {
    setHasReceivedPlayerEvent(false);
    setLivePlayerStatus('idle');
    setFirstPlayHint(null);
  }, [embedUrl, iframeKey]);

  // Send official postMessage Player Controls command into El Sitio's native iframe
  const sendVidSrcCommand = (action: string, value?: number) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const payload: Record<string, unknown> = { player: true, action };
    if (value !== undefined) {
      payload.value = value;
    }
    win.postMessage(payload, '*');
  };

  // Start or resume playback from Mando Directo (including first-time launch via Native APK tap bridge)
  const handleDirectPlayClick = () => {
    setFirstPlayHint(null);
    sendVidSrcCommand('play');

    if (hasReceivedPlayerEvent) {
      setLivePlayerStatus('playing');
      setSubClockRunning(true);
      return;
    }

    const triggerNativeCenterTap = () => {
      const rect = iframeRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const xRatio = (rect.left + rect.width / 2) / vw;
      const yRatio = (rect.top + rect.height / 2) / vh;
      window.CineStreamNative?.tapViewportPoint?.(xRatio, yRatio);
      // Follow up with postMessage play once El Sitio mounts the stream
      setTimeout(() => sendVidSrcCommand('play'), 650);
    };

    if (typeof window !== 'undefined' && typeof window.CineStreamNative?.tapViewportPoint === 'function') {
      const rect = iframeRef.current?.getBoundingClientRect();
      const isFullyVisible =
        rect && rect.top >= 0 && rect.bottom <= (window.innerHeight || 9999);
      if (!isFullyVisible && playerContainerRef.current) {
        playerContainerRef.current.scrollIntoView({ behavior: 'auto', block: 'center' });
        setTimeout(triggerNativeCenterTap, 120);
      } else {
        triggerNativeCenterTap();
      }
      setLivePlayerStatus('playing');
      setSubClockRunning(true);
      return;
    }

    // Fallback for Web browsers or APK v1.0.2 (cross-origin iframes block JS clicks until first real tap)
    setTimeout(() => sendVidSrcCommand('play'), 450);
    playerContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setPulseVideoFrame(true);
    setTimeout(() => setPulseVideoFrame(false), 1800);
    const isOlderApk = Boolean(
      typeof window !== 'undefined' &&
        (window.__CINESTREAM_NATIVE_ANDROID__?.isNativeApp || window.CineStreamNative?.isNativeApp?.())
    );
    setFirstPlayHint(
      isOlderApk
        ? 'Toca el ▶ central una vez para arrancar (o actualiza al APK v1.0.3 para iniciar directo desde este botón).'
        : 'Toca el ▶ central del video una sola vez para arrancar; luego Mando Directo controla todo.'
    );
    setTimeout(() => setFirstPlayHint(null), 5000);
  };

  // Persist watch progress automatically (silent throttled writes during playback; immediate on pause/seek/close)
  const persistCurrentProgress = (
    overrideElapsed?: number,
    overrideSeason?: number,
    overrideEpisode?: number,
    overrideDuration?: number,
    immediate = true
  ) => {
    const targetElapsed = overrideElapsed ?? latestElapsedSecRef.current;
    const targetSeason = overrideSeason ?? season;
    const targetEpisode = overrideEpisode ?? episode;
    const targetDuration = overrideDuration ?? durationSeconds;
    const pct = Math.min(
      100,
      Math.max(2, Math.round((targetElapsed / Math.max(1, targetDuration)) * 100))
    );

    const epList =
      liveSeasonsMap && liveSeasonsMap[targetSeason]
        ? liveSeasonsMap[targetSeason]
        : currentSeasonEpisodes;
    const epObj = epList.find(e => e.episode === targetEpisode);

    onSaveProgress(
      {
        imdbId: item.imdbId,
        title: item.title,
        type: item.type,
        season: item.type === 'series' ? targetSeason : undefined,
        episode: item.type === 'series' ? targetEpisode : undefined,
        episodeTitle:
          item.type === 'series' ? epObj?.title || `Episodio ${targetEpisode}` : undefined,
        progressPercent: pct,
        elapsedSeconds: targetElapsed,
        durationSeconds: targetDuration,
        updatedAt: new Date().toISOString(),
        deviceLabel,
        posterUrl: item.posterUrl,
        year: item.year,
        imdbRating: item.imdbRating
      },
      { immediate }
    );

    if (immediate) {
      setSyncConfirmedToast(true);
      setTimeout(() => setSyncConfirmedToast(false), 2200);
    }
  };

  // Official vidsrc.sh postMessage PLAYER_EVENT listener
  useEffect(() => {
    const handleVidSrcMessage = (event: MessageEvent) => {
      const payload = event.data;
      if (!payload || typeof payload !== 'object' || payload.type !== 'PLAYER_EVENT') {
        return;
      }

      const eventData = payload.data;
      if (!eventData || typeof eventData !== 'object') return;
      setHasReceivedPlayerEvent(true);
      setFirstPlayHint(null);

      const status = eventData.player_status as
        | 'playing'
        | 'paused'
        | 'completed'
        | 'seeked'
        | undefined;
      const progressSec = Number(eventData.player_progress);
      const totalDurSec = Number(eventData.player_duration);
      const info = eventData.player_info as
        | { imdb?: string; tmdb?: string; season?: string | number; episode?: string | number }
        | undefined;

      if (status) {
        setLivePlayerStatus(prev => (prev === status ? prev : status));
        if (status === 'paused') {
          setSubClockRunning(false);
        } else if (status === 'playing') {
          setSubClockRunning(true);
        }
      }

      let nextDuration = durationSecondsRef.current;
      if (!Number.isNaN(totalDurSec) && totalDurSec > 60) {
        const cleanDur = Math.floor(totalDurSec);
        if (cleanDur !== durationSecondsRef.current) {
          nextDuration = cleanDur;
          durationSecondsRef.current = cleanDur;
          setDurationSeconds(cleanDur);
        }
      }

      if (!Number.isNaN(progressSec) && progressSec >= 0) {
        const now = Date.now();
        const cleanSec = Math.floor(progressSec);
        latestElapsedSecRef.current = cleanSec;
        latestPreciseElapsedSecRef.current = progressSec;
        const isCriticalState =
          status === 'paused' || status === 'completed' || status === 'seeked';

        if (isCriticalState || now - lastElapsedUiUpdateMsRef.current >= 5_000) {
          lastElapsedUiUpdateMsRef.current = now;
          setElapsedSeconds(prev => (prev === cleanSec ? prev : cleanSec));
        }
        if (showFloatingSubOverlayRef.current) {
          setSubClockSeconds(progressSec);
        }

        if (isCriticalState || now - lastAutoPersistMsRef.current >= 25_000) {
          lastAutoPersistMsRef.current = now;
          persistCurrentProgress(
            cleanSec,
            info?.season ? Number(info.season) : seasonRef.current,
            info?.episode ? Number(info.episode) : episodeRef.current,
            nextDuration,
            isCriticalState
          );
        }
      }

      if (status === 'completed') {
        if (sleepTimerModeRef.current === 4) {
          executeWebSleepShutdown();
          return;
        }
        if (item.type === 'series') {
          const nextEp = (info?.episode ? Number(info.episode) : episodeRef.current) + 1;
          const maxEpInSeason = currentSeasonEpisodesLenRef.current || 10;
          if (nextEp <= maxEpInSeason) {
            consecutiveAutoEpisodesRef.current += 1;
            if (!isTvMode && consecutiveAutoEpisodesRef.current >= 3) {
              sendVidSrcCommand('pause');
              setLivePlayerStatus('paused');
              setSubClockRunning(false);
              window.CineStreamNative?.setKeepScreenOn?.(false);
              setPendingAutoNextEpisode(nextEp);
              setStillWatchingCountdown(30);
              setIsStillWatchingOpen(true);
            } else {
              setEpisode(nextEp);
              setElapsedSeconds(0);
              setResumeStartAt(0);
              setIframeKey(prev => prev + 1);
            }
          }
        }
      }
    };

    window.addEventListener('message', handleVidSrcMessage);
    return () => window.removeEventListener('message', handleVidSrcMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.type, isTvMode]);

  // Execute clean sleep shutdown: save progress, pause stream, release Android wake lock, and close player
  const executeWebSleepShutdown = () => {
    setSleepTimerMode(0);
    setSleepRemainingSec(0);
    setIsStillWatchingOpen(false);
    setPendingAutoNextEpisode(null);
    sendVidSrcCommand('pause');
    setLivePlayerStatus('paused');
    setSubClockRunning(false);
    persistCurrentProgress();
    window.CineStreamNative?.setKeepScreenOn?.(false);
    onClose();
  };

  // Cycle Sleep Timer mode: Off -> 30m -> 60m -> 90m -> Al terminar -> Off
  const handleCycleSleepTimer = () => {
    const nextMode = ((sleepTimerMode + 1) % 5) as 0 | 1 | 2 | 3 | 4;
    setSleepTimerMode(nextMode);
    if (nextMode === 1) setSleepRemainingSec(30 * 60);
    else if (nextMode === 2) setSleepRemainingSec(60 * 60);
    else if (nextMode === 3) setSleepRemainingSec(90 * 60);
    else setSleepRemainingSec(0);
  };

  // Smart Android Mobile screen wake-lock sync (keep awake ONLY while actively playing)
  useEffect(() => {
    if (isTvMode) return;
    const shouldKeepAwake =
      livePlayerStatus !== 'paused' && livePlayerStatus !== 'completed' && !isStillWatchingOpen;
    window.CineStreamNative?.setKeepScreenOn?.(shouldKeepAwake);
  }, [isTvMode, livePlayerStatus, isStillWatchingOpen]);

  useEffect(() => {
    return () => {
      if (!isTvMode) {
        window.CineStreamNative?.setKeepScreenOn?.(false);
      }
    };
  }, [isTvMode]);

  // Reset unattended consecutive-episode counter on any real user interaction
  useEffect(() => {
    if (isTvMode) return;
    const resetActivity = () => {
      consecutiveAutoEpisodesRef.current = 0;
    };
    window.addEventListener('pointerdown', resetActivity, { passive: true });
    window.addEventListener('keydown', resetActivity);
    return () => {
      window.removeEventListener('pointerdown', resetActivity);
      window.removeEventListener('keydown', resetActivity);
    };
  }, [isTvMode]);

  // Sleep Timer 1-second countdown (modes 1=30m, 2=60m, 3=90m)
  useEffect(() => {
    if (isTvMode || sleepTimerMode < 1 || sleepTimerMode > 3) return;
    const timer = setInterval(() => {
      setSleepRemainingSec(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          executeWebSleepShutdown();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTvMode, sleepTimerMode]);

  // «¿Sigues viendo?» 30-second countdown auto-sleep
  useEffect(() => {
    if (!isStillWatchingOpen) return;
    const timer = setInterval(() => {
      setStillWatchingCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          executeWebSleepShutdown();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isStillWatchingOpen]);

  // Pre-fetch available subtitles in the background (without putting anything over the video unless user requests it!)
  const fetchSubtitlesForMedia = async () => {
    setIsSearchingSubs(true);
    setSubErrorMsg(null);
    try {
      const params = new URLSearchParams({
        imdbId: item.imdbId,
        title: item.title
      });
      if (item.type === 'series') {
        params.set('season', String(season));
        params.set('episode', String(episode));
      }
      const res = await fetch(`/api/subtitles/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.subtitles)) {
          setAvailableSubtitles(data.subtitles);
        }
      }
    } catch {
      // Ignore network error
    } finally {
      setIsSearchingSubs(false);
    }
  };

  useEffect(() => {
    fetchSubtitlesForMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.imdbId, season, episode]);

  // Fallback progress timer only when actively playing and iframe hasn't emitted PLAYER_EVENT
  useEffect(() => {
    if (livePlayerStatus !== 'playing' || hasReceivedPlayerEvent) return;
    const interval = setInterval(() => {
      setElapsedSeconds(prev => Math.min(durationSeconds, prev + 10));
    }, 10000);
    return () => clearInterval(interval);
  }, [durationSeconds, livePlayerStatus, hasReceivedPlayerEvent]);

  // High-precision subtitle clock only when floating overlay is enabled
  useEffect(() => {
    if (!showFloatingSubOverlay || !activeSubTrack || !subClockRunning) return;
    const timer = setInterval(() => {
      setSubClockSeconds(prev => prev + 0.25);
    }, 250);
    return () => clearInterval(timer);
  }, [showFloatingSubOverlay, activeSubTrack, subClockRunning]);

  const getCurrentSubtitleClockSec = (fallbackCueStart = 0): number => {
    if (latestPreciseElapsedSecRef.current > 0) return latestPreciseElapsedSecRef.current;
    if (latestElapsedSecRef.current > 0) return latestElapsedSecRef.current;
    if (elapsedSeconds > 0) return elapsedSeconds;
    return fallbackCueStart;
  };

  const activateFloatingSubtitleTrack = (track: SubtitleTrack, customStatus?: string) => {
    setActiveSubTrack(track);
    setSubOffsetSeconds(0);
    setSubClockSeconds(getCurrentSubtitleClockSec(track.cues[0]?.startSeconds || 0));
    setShowFloatingSubOverlay(true);
    setSubClockRunning(livePlayerStatus !== 'paused');
    setSubStatusMsg(
      customStatus ||
        `Subtítulo flotante «${track.label}» activado sin cortar el video (${track.cues.length} líneas). Si ves subtítulos dobles, apaga «CC» dentro de El Sitio.`
    );
  };

  const handleLoadRemoteSubtitle = async (
    sub: RemoteSubtitleResult,
    autoActivateFloating = false
  ) => {
    setSubErrorMsg(null);
    setSubStatusMsg(null);

    const cachedTrack = loadedSubTracksCacheRef.current.get(sub.id);
    if (cachedTrack) {
      if (autoActivateFloating) {
        activateFloatingSubtitleTrack(cachedTrack);
      } else {
        setActiveSubTrack(cachedTrack);
        setSubClockSeconds(getCurrentSubtitleClockSec(cachedTrack.cues[0]?.startSeconds || 0));
        setSubStatusMsg(
          `Pista «${cachedTrack.label}» lista (${cachedTrack.cues.length} líneas). Pulsa «Traducir completo y activar flotante» o «Mostrar flotante».`
        );
      }
      return;
    }

    setIsLoadingSubTrack(true);
    try {
      let rawText = sub.srtContent || '';
      if (!rawText && sub.downloadUrl) {
        const res = await fetch(
          `/api/subtitles/fetch?url=${encodeURIComponent(sub.downloadUrl)}`
        );
        const data = await res.json();
        if (!res.ok || !data.srtContent) {
          throw new Error(data.error || 'No se pudo descargar el subtítulo');
        }
        rawText = data.srtContent;
      }

      const cues = parseSrtOrVtt(rawText);
      if (cues.length === 0) {
        setSubErrorMsg('El archivo de subtítulos no contiene líneas válidas.');
        return;
      }

      const newTrack: SubtitleTrack = {
        id: sub.id,
        label: sub.label,
        language: sub.language,
        langCode: sub.langCode,
        source: sub.source,
        cues
      };
      loadedSubTracksCacheRef.current.set(sub.id, newTrack);

      if (autoActivateFloating) {
        activateFloatingSubtitleTrack(newTrack);
        return;
      }

      setActiveSubTrack(newTrack);
      setSubClockSeconds(getCurrentSubtitleClockSec(cues[0]?.startSeconds || 0));
      setSubStatusMsg(
        `Pista «${sub.label}» lista (${cues.length} líneas). Pulsa «Traducir completo y activar flotante» si está en inglés, o «Mostrar flotante» para verla sin reiniciar el video.`
      );
    } catch (err: unknown) {
      setSubErrorMsg(
        err instanceof Error ? err.message : 'Error al cargar el subtítulo seleccionado.'
      );
    } finally {
      setIsLoadingSubTrack(false);
    }
  };

  const handleUploadSubtitleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubErrorMsg(null);
    setSubStatusMsg(null);

    const reader = new FileReader();
    reader.onload = ev => {
      const content = String(ev.target?.result || '');
      const cues = parseSrtOrVtt(content);
      if (cues.length === 0) {
        setSubErrorMsg(
          'No se detectaron tiempos válidos en el archivo. Usa un archivo .srt o .vtt.'
        );
        return;
      }
      const localTrack: SubtitleTrack = {
        id: `local-${Date.now()}`,
        label: file.name,
        language: 'Archivo Local',
        langCode: 'es',
        source: 'Dispositivo Local',
        cues
      };
      activateFloatingSubtitleTrack(
        localTrack,
        `Archivo «${file.name}» activado como subtítulo flotante (${cues.length} líneas).`
      );
    };
    reader.readAsText(file);
  };

  const handleTranslateActiveSubtitle = async () => {
    if (!activeSubTrack || activeSubTrack.cues.length === 0) return;

    const sourceTrack = activeSubTrack;
    const totalCues = sourceTrack.cues.length;
    const translatedId = `${sourceTrack.id}-tr-${targetTranslateLang.toLowerCase()}`;
    const cachedTranslated = loadedSubTracksCacheRef.current.get(translatedId);
    if (cachedTranslated) {
      activateFloatingSubtitleTrack(
        cachedTranslated,
        `Traducción a ${targetTranslateLang} lista desde caché (${cachedTranslated.cues.length} líneas).`
      );
      return;
    }

    const jobId = ++translationJobIdRef.current;
    setIsTranslatingSubs(true);
    setSubErrorMsg(null);
    setSubStatusMsg(
      `Traduciendo pista completa (0/${totalCues} líneas) a ${targetTranslateLang}...`
    );

    const CHUNK_SIZE = 160;
    const chunks: Array<{ start: number; end: number }> = [];
    for (let start = 0; start < totalCues; start += CHUNK_SIZE) {
      chunks.push({ start, end: Math.min(totalCues, start + CHUNK_SIZE) });
    }

    // Prioritize the chunk covering the current playback timestamp so subtitles appear in ~1s right where the user is watching
    const currentSec = getCurrentSubtitleClockSec(0);
    let priorityChunkIdx = 0;
    if (currentSec > 0) {
      const cueIdxAtNow = sourceTrack.cues.findIndex(c => c.endSeconds >= currentSec);
      if (cueIdxAtNow >= 0) {
        priorityChunkIdx = Math.floor(cueIdxAtNow / CHUNK_SIZE);
      }
    }
    const orderedChunks = [
      chunks[priorityChunkIdx],
      ...chunks.filter((_, idx) => idx !== priorityChunkIdx)
    ];

    const workingCues: SubtitleCue[] = sourceTrack.cues.map(c => ({ ...c }));
    let completedLines = 0;
    let totalTranslatedOk = 0;
    let activatedLive = false;

    const buildProgressTrack = (): SubtitleTrack => ({
      ...sourceTrack,
      id: translatedId,
      label: `${sourceTrack.label} [${targetTranslateLang}]`,
      language: targetTranslateLang,
      langCode: targetTranslateLang.toLowerCase().startsWith('es') ? 'es' : sourceTrack.langCode,
      cues: workingCues.map(c => ({ ...c })),
      isTranslated: true
    });

    const translateOneChunk = async (
      chunk: { start: number; end: number },
      attempt = 0
    ): Promise<number> => {
      const sliceTexts = sourceTrack.cues.slice(chunk.start, chunk.end).map(c => c.text);
      const res = await fetch('/api/subtitles/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          texts: sliceTexts,
          targetLanguage: targetTranslateLang,
          mediaTitle: item.title
        })
      });

      const rawBody = await res.text();
      let data: {
        translatedTexts?: string[];
        translatedCount?: number;
        error?: string;
      } | null = null;
      try {
        data = JSON.parse(rawBody);
      } catch {
        data = null;
      }

      if (!res.ok || !data || !Array.isArray(data.translatedTexts)) {
        if (attempt < 1) {
          await new Promise(resolve => window.setTimeout(resolve, 450));
          return translateOneChunk(chunk, attempt + 1);
        }
        throw new Error(
          data?.error ||
            `El servidor tardó demasiado en traducir este bloque (HTTP ${res.status}). Intenta de nuevo.`
        );
      }

      for (let i = 0; i < data.translatedTexts.length; i++) {
        const targetPos = chunk.start + i;
        if (targetPos < workingCues.length && data.translatedTexts[i]) {
          workingCues[targetPos] = {
            ...workingCues[targetPos],
            text: data.translatedTexts[i]
          };
        }
      }
      return typeof data.translatedCount === 'number'
        ? data.translatedCount
        : data.translatedTexts.length;
    };

    try {
      // Step 1: Translate priority chunk first so floating subtitles activate immediately (~1s)
      const firstChunk = orderedChunks[0];
      const firstOk = await translateOneChunk(firstChunk);
      if (jobId !== translationJobIdRef.current) return;

      completedLines += firstChunk.end - firstChunk.start;
      totalTranslatedOk += firstOk;
      const firstTrack = buildProgressTrack();
      activatedLive = true;

      if (orderedChunks.length === 1) {
        loadedSubTracksCacheRef.current.set(translatedId, firstTrack);
        activateFloatingSubtitleTrack(
          firstTrack,
          `Traducción completa a ${targetTranslateLang} lista (${totalTranslatedOk}/${totalCues} líneas) y activada como subtítulo flotante.`
        );
        return;
      }

      activateFloatingSubtitleTrack(
        firstTrack,
        `Subtítulos en ${targetTranslateLang} ya activos (${completedLines}/${totalCues} líneas traducidas, completando el resto...)`
      );

      // Step 2: Translate remaining chunks in pairs (fast, tiny ~6KB payloads, zero timeouts)
      const rest = orderedChunks.slice(1);
      let cursor = 0;
      const runWorker = async () => {
        while (cursor < rest.length) {
          const nextChunk = rest[cursor++];
          if (jobId !== translationJobIdRef.current) return;
          const okCount = await translateOneChunk(nextChunk);
          if (jobId !== translationJobIdRef.current) return;
          completedLines += nextChunk.end - nextChunk.start;
          totalTranslatedOk += okCount;
          const updatedTrack = buildProgressTrack();
          setActiveSubTrack(updatedTrack);
          const pct = Math.min(99, Math.round((completedLines / totalCues) * 100));
          setSubStatusMsg(
            `Subtítulos en ${targetTranslateLang} activos · completando película (${completedLines}/${totalCues} · ${pct}%)...`
          );
        }
      };

      await Promise.all([runWorker(), runWorker()]);
      if (jobId !== translationJobIdRef.current) return;

      const finalTrack = buildProgressTrack();
      loadedSubTracksCacheRef.current.set(translatedId, finalTrack);
      setActiveSubTrack(finalTrack);
      setSubStatusMsg(
        `Traducción completa a ${targetTranslateLang} lista (${totalTranslatedOk}/${totalCues} líneas) y activada como subtítulo flotante sin reiniciar el video.`
      );
    } catch (err: unknown) {
      if (jobId !== translationJobIdRef.current) return;
      if (!activatedLive) {
        setSubStatusMsg(null);
      }
      setSubErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo completar la traducción automática.'
      );
    } finally {
      if (jobId === translationJobIdRef.current) {
        setIsTranslatingSubs(false);
      }
    }
  };

  const handleDownloadActiveSrt = () => {
    if (!activeSubTrack) return;
    const srtText = serializeCuesToSrt(activeSubTrack.cues);
    const blob = new Blob([srtText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${item.imdbId}-${activeSubTrack.language}.srt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const effectiveSubTime = Math.max(0, subClockSeconds + subOffsetSeconds);
  const currentActiveCue: SubtitleCue | undefined =
    showFloatingSubOverlay && activeSubTrack
      ? activeSubTrack.cues.find(
          c => effectiveSubTime >= c.startSeconds && effectiveSubTime <= c.endSeconds
        )
      : undefined;

  // Stream live floating subtitle line to Android Mobile native fullscreen overlay
  useEffect(() => {
    if (isTvMode) return;
    const text = showFloatingSubOverlay && currentActiveCue ? currentActiveCue.text : '';
    const sig = `${subFontSize}|${text}`;
    if (lastMobileFsSubRef.current === sig) return;
    lastMobileFsSubRef.current = sig;
    window.CineStreamNative?.setMobileFullscreenSubtitle?.(text, subFontSize);
  }, [isTvMode, showFloatingSubOverlay, currentActiveCue, subFontSize]);

  useEffect(() => {
    if (isTvMode) return;
    return () => {
      lastMobileFsSubRef.current = '';
      window.CineStreamNative?.setMobileFullscreenSubtitle?.('', 'large');
    };
  }, [isTvMode]);

  const getCurrentFullscreenElement = (): Element | null => {
    if (typeof document === 'undefined') return null;
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    return document.fullscreenElement || doc.webkitFullscreenElement || null;
  };

  useEffect(() => {
    const syncFullscreenState = () => {
      setIsTheaterFullscreen(Boolean(getCurrentFullscreenElement()));
    };
    document.addEventListener('fullscreenchange', syncFullscreenState);
    document.addEventListener('webkitfullscreenchange', syncFullscreenState);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenState);
      document.removeEventListener('webkitfullscreenchange', syncFullscreenState);
    };
  }, []);

  const handleToggleFullscreen = () => {
    const container = playerContainerRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!container) return;

    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const activeFsEl = getCurrentFullscreenElement();

    // Always exit when currently in native fullscreen OR expanded theater mode
    if (activeFsEl || isTheaterFullscreen) {
      setIsTheaterFullscreen(false);
      if (activeFsEl) {
        if (typeof document.exitFullscreen === 'function') {
          document.exitFullscreen().catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          try {
            doc.webkitExitFullscreen();
          } catch {
            // Non-blocking
          }
        }
      }
      return;
    }

    // Enter native fullscreen first (synchronous inside user gesture), falling back cleanly to expanded theater mode
    const fallbackExpand = () => {
      setIsTheaterFullscreen(true);
    };

    if (typeof container.requestFullscreen === 'function') {
      try {
        const result = container.requestFullscreen();
        if (result && typeof result.then === 'function') {
          result
            .then(() => {
              setIsTheaterFullscreen(true);
            })
            .catch(() => {
              if (typeof container.webkitRequestFullscreen === 'function') {
                try {
                  container.webkitRequestFullscreen();
                } catch {
                  // Fallback below
                }
              }
              fallbackExpand();
            });
        } else {
          setIsTheaterFullscreen(true);
        }
      } catch {
        fallbackExpand();
      }
    } else if (typeof container.webkitRequestFullscreen === 'function') {
      try {
        container.webkitRequestFullscreen();
      } catch {
        // Fallback below
      }
      fallbackExpand();
    } else {
      fallbackExpand();
    }
  };

  const handleNextEpisode = () => {
    if (onToggleEpisodeWatched) {
      onToggleEpisodeWatched(item.imdbId, season, episode, true);
    }
    const nextEp = episode + 1;
    const maxEpInSeason = currentSeasonEpisodes.length || 10;
    if (nextEp <= maxEpInSeason) {
      setEpisode(nextEp);
      setElapsedSeconds(0);
      setResumeStartAt(0);
      setIframeKey(prev => prev + 1);
    } else {
      const currentSeasonIdx = availableSeasons.indexOf(season);
      if (currentSeasonIdx >= 0 && currentSeasonIdx + 1 < availableSeasons.length) {
        const nextSeason = availableSeasons[currentSeasonIdx + 1];
        setSeason(nextSeason);
        setEpisode(1);
        setElapsedSeconds(0);
        setResumeStartAt(0);
        setIframeKey(prev => prev + 1);
      }
    }
  };

  const handleTriggerAutoRotate = async () => {
    setIsRotatingMirror(true);
    await onAutoRotateDomain();
    setIframeKey(prev => prev + 1);
    setIsRotatingMirror(false);
  };

  const handleRemoteSeekDelta = (deltaSeconds: number) => {
    sendVidSrcCommand(deltaSeconds < 0 ? 'seek-10' : 'seek+10');
    const nextSec = Math.max(0, Math.min(durationSeconds, elapsedSeconds + deltaSeconds));
    setElapsedSeconds(nextSec);
    setSubClockSeconds(nextSec);
  };

  // TV Mode Fullscreen HUD & Episodes Drawer State
  const [showTvHud, setShowTvHud] = useState<boolean>(true);
  const [showTvEpisodesDrawer, setShowTvEpisodesDrawer] = useState<boolean>(false);
  const [tvBrowsingSeason, setTvBrowsingSeason] = useState<number>(season);
  const tvHudHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tvEpisodesDrawerRef = useRef<HTMLDivElement | null>(null);
  const tvEpisodesTriggerRef = useRef<HTMLButtonElement | null>(null);

  const tvDrawerEpisodes: EpisodeInfo[] =
    liveSeasonsMap &&
    Array.isArray(liveSeasonsMap[tvBrowsingSeason]) &&
    liveSeasonsMap[tvBrowsingSeason].length > 0
      ? [...liveSeasonsMap[tvBrowsingSeason]].sort((a, b) => a.episode - b.episode)
      : Array.from({ length: 10 }, (_, idx) => ({
          episode: idx + 1,
          title: `Episodio ${idx + 1}`,
          duration: '52m'
        }));

  const closeTvEpisodesDrawer = () => {
    setShowTvEpisodesDrawer(false);
    window.requestAnimationFrame(() => {
      tvEpisodesTriggerRef.current?.focus({ preventScroll: true });
    });
  };

  // Sync browsed season and move Fire TV D-pad focus into the episodes drawer when opened
  useEffect(() => {
    if (!isTvMode || !showTvEpisodesDrawer) return;
    setTvBrowsingSeason(season);
    const rafId = window.requestAnimationFrame(() => {
      const target =
        tvEpisodesDrawerRef.current?.querySelector<HTMLElement>('[data-tv-active-episode="true"]') ||
        tvEpisodesDrawerRef.current?.querySelector<HTMLElement>('[data-tv-autofocus="true"]') ||
        tvEpisodesDrawerRef.current?.querySelector<HTMLElement>('button:not([disabled])');
      target?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isTvMode, showTvEpisodesDrawer, season]);

  // Intercept Fire TV physical Back / Escape while Episodes drawer is open so it closes ONLY the drawer and returns to playback
  useEffect(() => {
    if (!isTvMode || !showTvEpisodesDrawer) return;
    const handleBack = (e: Event) => {
      (window as unknown as { __cinestreamBackHandled?: boolean }).__cinestreamBackHandled = true;
      e.stopImmediatePropagation?.();
      closeTvEpisodesDrawer();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' ||
        e.key === 'Backspace' ||
        e.key === 'BrowserBack' ||
        e.key === 'GoBack'
      ) {
        (window as unknown as { __cinestreamBackHandled?: boolean }).__cinestreamBackHandled = true;
        e.preventDefault();
        e.stopImmediatePropagation();
        closeTvEpisodesDrawer();
      }
    };
    window.addEventListener('cinestream:tv-back', handleBack, true);
    window.addEventListener('keydown', handleKey, true);
    return () => {
      window.removeEventListener('cinestream:tv-back', handleBack, true);
      window.removeEventListener('keydown', handleKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTvMode, showTvEpisodesDrawer]);

  const revealTvHud = () => {
    setShowTvHud(true);
    if (tvHudHideTimerRef.current) {
      clearTimeout(tvHudHideTimerRef.current);
      tvHudHideTimerRef.current = null;
    }
    if (livePlayerStatus === 'playing' && !showTvEpisodesDrawer) {
      tvHudHideTimerRef.current = setTimeout(() => {
        setShowTvHud(false);
        sendVidSrcCommand('cs_hide_ui');
      }, 4500);
    }
  };

  useEffect(() => {
    if (!isTvMode) return;
    if (tvHudHideTimerRef.current) {
      clearTimeout(tvHudHideTimerRef.current);
      tvHudHideTimerRef.current = null;
    }
    if (livePlayerStatus === 'playing' && showTvHud && !showTvEpisodesDrawer) {
      tvHudHideTimerRef.current = setTimeout(() => {
        setShowTvHud(false);
        sendVidSrcCommand('cs_hide_ui');
      }, 4500);
    }
    return () => {
      if (tvHudHideTimerRef.current) clearTimeout(tvHudHideTimerRef.current);
    };
  }, [isTvMode, livePlayerStatus, showTvHud, showTvEpisodesDrawer]);

  // Lock underlying page scroll at top while Fire TV player is open so Fire OS WebView never offsets the hardware video surface
  useEffect(() => {
    if (!isTvMode) return;
    const savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.scrollTo(0, savedScrollY);
    };
  }, [isTvMode]);

  // Restore focus cleanly into the bottom TV HUD whenever it wakes from unmounted hidden state
  const tvPlayBtnRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!isTvMode || !showTvHud || showTvEpisodesDrawer) return;
    const rafId = window.requestAnimationFrame(() => {
      const active = document.activeElement as HTMLElement | null;
      if (!active || active === document.body || active.tagName === 'IFRAME') {
        tvPlayBtnRef.current?.focus({ preventScroll: true });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [isTvMode, showTvHud, showTvEpisodesDrawer]);

  useEffect(() => {
    if (!isTvMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'Enter'
      ) {
        revealTvHud();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTvMode, livePlayerStatus, showTvEpisodesDrawer]);

  // Instant 1-tap mirror cycling for Fire TV (resets Native ExoPlayer session & skips same-backend clones)
  const handleCycleNextMirror = () => {
    const validMirrors =
      mirrors.length > 0
        ? mirrors.map(m => m.domain)
        : ['vidsrc.sh', 'vidsrc2.ru', 'vidsrc.ir', 'vidsrc.cc', 'vidsrc.icu'];
    const idx = validMirrors.indexOf(activeDomain);
    const sameBackendFamily = new Set(['vidsrc.sh', 'vidsrc2.ru', 'vidsrc.ir']);

    let nextDomain = validMirrors[(idx + 1) % validMirrors.length];
    // When stuck in Fire TV WebView fallback on a vidsrc.sh family mirror, jump straight to an independent backend (e.g. vidsrc.cc / vidsrc.icu)
    if (isTvMode && sameBackendFamily.has(activeDomain.toLowerCase())) {
      const independentMirror = validMirrors.find(d => !sameBackendFamily.has(d.toLowerCase()));
      if (independentMirror) {
        nextDomain = independentMirror;
      }
    }

    window.CineStreamNative?.resetNativePlayerSession?.();
    if (nextDomain && nextDomain !== activeDomain) {
      setIsRotatingMirror(true);
      onChangeDomain(nextDomain);
      setResumeStartAt(elapsedSeconds);
      setIframeKey(prev => prev + 1);
      setTimeout(() => setIsRotatingMirror(false), 500);
    } else {
      void handleTriggerAutoRotate();
    }
  };

  // Notify native Android / Fire TV APK that the player is open so popup ads are 100% blocked
  // and Fire TV's Native Media3 ExoPlayer can take over HLS playback seamlessly
  useEffect(() => {
    window.CineStreamNative?.setTvPlayerOpen?.(true);
    return () => {
      window.CineStreamNative?.setTvPlayerOpen?.(false);
    };
  }, []);

  // Sync current title + resume timestamp into Native Fire TV ExoPlayer whenever content or mirror changes
  useEffect(() => {
    if (!isTvMode) return;
    const displayTitle =
      item.type === 'series' ? `${item.title} · T${season}:E${episode}` : item.title;
    window.CineStreamNative?.setTvPlayerMeta?.(
      displayTitle,
      Math.max(0, Math.round(resumeStartAt || 0))
    );
  }, [isTvMode, item.title, item.type, season, episode, embedUrl, iframeKey, resumeStartAt]);

  // Sync full seasons & episodes map into Native Fire TV ExoPlayer drawer
  useEffect(() => {
    if (!isTvMode) return;
    try {
      const payload = item.type === 'series' ? JSON.stringify(liveSeasonsMap || {}) : '{}';
      window.CineStreamNative?.setTvSeriesData?.(item.type === 'series', season, episode, payload);
    } catch {
      window.CineStreamNative?.setTvSeriesData?.(item.type === 'series', season, episode, '{}');
    }
  }, [isTvMode, item.type, season, episode, liveSeasonsMap]);

  // Fetch Skip Intro / Exact Credits / Post-Credits markers (TheIntroDB v2 + IntroDB + IMDb + AniSkip)
  const [skipMarkers, setSkipMarkers] = useState<{
    intro: { startSec: number; endSec: number } | null;
    creditsStartSec: number | null;
    creditsEndSec: number | null;
    postCredits: {
      hasMidCredits: boolean;
      hasAfterCredits: boolean;
      startSec: number | null;
      endSec: number | null;
      summary: string;
    } | null;
  }>({ intro: null, creditsStartSec: null, creditsEndSec: null, postCredits: null });
  const [introDismissedForKey, setIntroDismissedForKey] = useState<string>('');
  const [postCreditsDismissedForKey, setPostCreditsDismissedForKey] = useState<string>('');
  const [nextEpisodeDismissedForKey, setNextEpisodeDismissedForKey] = useState<string>('');
  const [endCreditsDismissed, setEndCreditsDismissed] = useState<boolean>(false);
  const [endCreditsMovies, setEndCreditsMovies] = useState<
    Array<{ media: MediaItem; badge?: string }>
  >([]);
  const endCreditsMediaMapRef = useRef<Map<string, MediaItem>>(new Map());

  const currentPlaybackKey = `${item.imdbId}|${season}|${episode}`;

  const [liveReportedDurationSec, setLiveReportedDurationSec] = useState<number>(0);

  // When a movie has no explicit credits timestamp from TheIntroDB v2 / IntroDB, estimate end-credits start
  // (last 5%, clamped to 3-5 min) once real player duration is known so Fire TV triggers cleanly!
  useEffect(() => {
    if (!isTvMode || item.type !== 'movie') return;
    if (skipMarkers.creditsStartSec !== null && skipMarkers.creditsStartSec > 180) return;
    if (liveReportedDurationSec < 1200) return;
    const creditsOffset = Math.min(300, Math.max(180, Math.round(liveReportedDurationSec * 0.05)));
    const estimatedCreditsStart = Math.max(181, liveReportedDurationSec - creditsOffset);
    window.CineStreamNative?.setTvSkipSegments?.(
      skipMarkers.intro?.startSec ?? -1,
      skipMarkers.intro?.endSec ?? -1,
      estimatedCreditsStart
    );
  }, [isTvMode, item.type, liveReportedDurationSec, skipMarkers.intro, skipMarkers.creditsStartSec]);

  useEffect(() => {
    setEndCreditsDismissed(false);
    setLiveReportedDurationSec(0);
    let cancelled = false;

    const loadSkipSegments = async () => {
      const isAnimeTitle = (itemGenresRef.current || []).some(g =>
        /anime|animaci|animation/i.test(g)
      );
      const cacheKey = `skip_v2:${item.imdbId}:${item.type}:${season}:${episode}`;
      const cached = await readFastCache<{
        intro: { startSec: number; endSec: number } | null;
        creditsStartSec: number | null;
        creditsEndSec: number | null;
        postCredits: {
          hasMidCredits: boolean;
          hasAfterCredits: boolean;
          startSec: number | null;
          endSec: number | null;
          summary: string;
        } | null;
      }>(cacheKey);

      if (!cancelled && cached) {
        setSkipMarkers(cached);
        if (isTvMode) {
          window.CineStreamNative?.setTvSkipSegments?.(
            cached.intro?.startSec ?? -1,
            cached.intro?.endSec ?? -1,
            cached.creditsStartSec ?? -1
          );
          window.CineStreamNative?.setTvPostCreditsInfo?.(
            Boolean(cached.postCredits),
            cached.postCredits?.startSec ?? -1,
            cached.postCredits?.summary || ''
          );
        }
        return;
      }

      try {
        const qs = new URLSearchParams({
          imdbId: item.imdbId,
          type: item.type,
          season: String(season),
          episode: String(episode),
          title: item.title,
          isAnime: isAnimeTitle ? 'true' : 'false'
        });
        const res = await fetch(`/api/media/skip-segments?${qs.toString()}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          intro?: { startSec: number; endSec: number } | null;
          creditsStartSec?: number | null;
          creditsEndSec?: number | null;
          postCredits?: {
            hasMidCredits: boolean;
            hasAfterCredits: boolean;
            startSec: number | null;
            endSec: number | null;
            summary: string;
          } | null;
        };
        if (cancelled) return;
        const parsed = {
          intro: data.intro || null,
          creditsStartSec: typeof data.creditsStartSec === 'number' ? data.creditsStartSec : null,
          creditsEndSec: typeof data.creditsEndSec === 'number' ? data.creditsEndSec : null,
          postCredits: data.postCredits || null
        };
        setSkipMarkers(parsed);
        void writeFastCache(cacheKey, parsed, 6 * 60 * 60 * 1000);
        if (isTvMode) {
          window.CineStreamNative?.setTvSkipSegments?.(
            parsed.intro?.startSec ?? -1,
            parsed.intro?.endSec ?? -1,
            parsed.creditsStartSec ?? -1
          );
          window.CineStreamNative?.setTvPostCreditsInfo?.(
            Boolean(parsed.postCredits),
            parsed.postCredits?.startSec ?? -1,
            parsed.postCredits?.summary || ''
          );
        }
      } catch {
        // Non-blocking
      }
    };

    if (isTvMode) {
      window.CineStreamNative?.setTvSkipSegments?.(-1, -1, -1);
      window.CineStreamNative?.setTvPostCreditsInfo?.(false, -1, '');
    }
    void loadSkipSegments();

    return () => {
      cancelled = true;
    };
  }, [isTvMode, item.imdbId, item.type, item.title, season, episode]);

  // Precompute End-Credits Recommendations for Movies (prioritizing exact next entry in a Saga, then live IMDb similars)
  useEffect(() => {
    if (item.type !== 'movie') {
      setEndCreditsMovies([]);
      endCreditsMediaMapRef.current.clear();
      if (isTvMode) {
        window.CineStreamNative?.setTvEndCreditsSimilars?.('[]');
      }
      return;
    }

    let cancelled = false;
    const targetId = item.imdbId.toLowerCase();
    const seeded: Array<{ media: MediaItem; badge?: string }> = [];
    const seen = new Set<string>([targetId]);

    // 1. Check if movie belongs to any Saga -> put exact NEXT entry first!
    for (const saga of sagasRef.current || []) {
      const flat = saga.subLevels.flatMap(lvl => lvl.entries);
      const currentIdx = flat.findIndex(e => e.imdbId.toLowerCase() === targetId);
      if (currentIdx >= 0) {
        if (currentIdx + 1 < flat.length) {
          const nextEntry = flat[currentIdx + 1];
          const nextId = nextEntry.imdbId.toLowerCase();
          if (!seen.has(nextId)) {
            seen.add(nextId);
            seeded.push({
              media: sagaEntryToMediaItem(saga, nextEntry),
              badge: 'Siguiente en la saga'
            });
          }
        }
        for (let i = currentIdx + 2; i < flat.length && seeded.length < 3; i++) {
          const entry = flat[i];
          const eid = entry.imdbId.toLowerCase();
          if (!seen.has(eid)) {
            seen.add(eid);
            seeded.push({
              media: sagaEntryToMediaItem(saga, entry),
              badge: saga.title
            });
          }
        }
        break;
      }
    }

    const publishEndCreditsList = (list: Array<{ media: MediaItem; badge?: string }>) => {
      const top = list.slice(0, 6);
      setEndCreditsMovies(top);
      const map = new Map<string, MediaItem>();
      top.forEach(entry => map.set(entry.media.imdbId.toLowerCase(), entry.media));
      endCreditsMediaMapRef.current = map;

      if (isTvMode) {
        try {
          const nativePayload = top.map(({ media, badge }) => ({
            imdbId: media.imdbId,
            title: media.title,
            year: (media.year || '').slice(0, 4),
            rating: media.imdbRating || '',
            posterUrl:
              media.posterUrl ||
              (/^tt\d{6,10}$/i.test(media.imdbId)
                ? `https://images.metahub.space/poster/medium/${media.imdbId}/img`
                : ''),
            badge: badge || ''
          }));
          window.CineStreamNative?.setTvEndCreditsSimilars?.(JSON.stringify(nativePayload));
        } catch {
          // Ignore serialization failure
        }
      }
    };

    const appendLocalCatalogFallbacks = (
      base: Array<{ media: MediaItem; badge?: string }>,
      usedIds: Set<string>
    ): Array<{ media: MediaItem; badge?: string }> => {
      const next = [...base];
      const latestCatalog = catalogRef.current || [];
      if (next.length >= 6 || latestCatalog.length === 0) return next;
      const curGenres = new Set((itemGenresRef.current || []).map(g => g.toLowerCase()));
      // First pass: same-genre movies
      for (const cand of latestCatalog) {
        if (cand.type !== 'movie') continue;
        const cid = cand.imdbId.toLowerCase();
        if (usedIds.has(cid)) continue;
        if ((cand.genres || []).some(g => curGenres.has(g.toLowerCase()))) {
          usedIds.add(cid);
          next.push({ media: cand });
        }
        if (next.length >= 6) break;
      }
      // Second pass: top-rated movies from catalog so Fire TV end-credits carousel is never empty
      if (next.length < 4) {
        for (const cand of latestCatalog) {
          if (cand.type !== 'movie') continue;
          const cid = cand.imdbId.toLowerCase();
          if (usedIds.has(cid)) continue;
          usedIds.add(cid);
          next.push({ media: cand });
          if (next.length >= 6) break;
        }
      }
      return next;
    };

    // Publish saga + local catalog matches immediately so Native ExoPlayer always has movies ready on ms 0
    const initialList = appendLocalCatalogFallbacks(seeded, new Set(seen));
    if (initialList.length > 0) {
      publishEndCreditsList(initialList);
    }

    const loadLiveSimilars = async () => {
      try {
        const params = new URLSearchParams({
          imdbId: item.imdbId,
          type: 'movie',
          genres: (itemGenresRef.current || []).join(','),
          year: String(item.year || '').slice(0, 4),
          offset: '0',
          limit: '10'
        });
        const res = await fetch(`/api/catalog/similar?${params.toString()}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { items?: MediaItem[] };
        if (cancelled) return;
        const liveSeen = new Set(seen);
        const merged = [...seeded];
        const liveItems = Array.isArray(data.items) ? data.items : [];
        if (liveItems.length > 0 && onRegisterCatalogItemsRef.current) {
          onRegisterCatalogItemsRef.current(liveItems);
        }
        for (const cand of liveItems) {
          const cid = cand.imdbId.toLowerCase();
          if (!liveSeen.has(cid)) {
            liveSeen.add(cid);
            merged.push({ media: cand });
          }
          if (merged.length >= 6) break;
        }
        const finalMerged = appendLocalCatalogFallbacks(merged, liveSeen);
        if (finalMerged.length > 0) {
          publishEndCreditsList(finalMerged);
        }
      } catch {
        // Keep initialList already published to Fire TV / Web
      }
    };

    void loadLiveSimilars();
    return () => {
      cancelled = true;
    };
  }, [isTvMode, item.imdbId, item.type, item.year]);

  // Bridge Native Fire TV ExoPlayer events (started, progress, next server, select episode, play similar, closed, fallback) & VTT subtitles
  const nativeBridgeCallbacksRef = useRef({
    onStarted: () => {},
    onProgress: (_cur: number, _dur: number, _playing: boolean) => {},
    onNextServer: () => {},
    onSelectEpisode: (_nextSeason: number, _nextEpisode: number) => {},
    onPlaySimilar: (_imdbId: string) => {},
    onClosed: (_cur: number, _dur: number) => {},
    onFallback: () => {}
  });

  nativeBridgeCallbacksRef.current = {
    onStarted: () => {
      sendVidSrcCommand('cs_pause_webview_video');
      window.setTimeout(() => sendVidSrcCommand('cs_pause_webview_video'), 700);
      window.setTimeout(() => sendVidSrcCommand('cs_pause_webview_video'), 1800);
    },
    onProgress: (cur: number, dur: number, playing: boolean) => {
      if (cur > 0) {
        latestElapsedSecRef.current = cur;
        setElapsedSeconds(prev => (prev === cur ? prev : cur));
      }
      if (dur > 60) {
        if (dur !== durationSeconds) {
          setDurationSeconds(dur);
        }
        setLiveReportedDurationSec(prev => (Math.abs(prev - dur) >= 15 ? dur : prev));
      }
      const nextStatus = playing ? 'playing' : 'paused';
      setLivePlayerStatus(prev => (prev === nextStatus ? prev : nextStatus));
      if (cur >= 5) {
        const now = Date.now();
        const isImmediate = !playing;
        if (isImmediate || now - lastAutoPersistMsRef.current >= 25_000) {
          lastAutoPersistMsRef.current = now;
          persistCurrentProgress(
            cur,
            season,
            episode,
            dur > 60 ? dur : durationSeconds,
            isImmediate
          );
        }
      }
    },
    onNextServer: () => {
      handleCycleNextMirror();
    },
    onSelectEpisode: (nextSeason: number, nextEpisode: number) => {
      const safeS = Math.max(1, Math.round(nextSeason || 1));
      const safeE = Math.max(1, Math.round(nextEpisode || 1));
      setSeason(safeS);
      setEpisode(safeE);
      setResumeStartAt(0);
      setElapsedSeconds(0);
      setSubClockSeconds(0);
      setIframeKey(prev => prev + 1);
      persistCurrentProgress(0, safeS, safeE, durationSeconds);
    },
    onPlaySimilar: (imdbId: string) => {
      const key = imdbId.trim().toLowerCase();
      const target =
        endCreditsMediaMapRef.current.get(key) ||
        (catalog || []).find(m => m.imdbId.toLowerCase() === key);
      if (target) {
        persistCurrentProgress();
        if (onPlaySimilarMedia) {
          onPlaySimilarMedia(target);
        } else if (onSelectSimilarMedia) {
          onSelectSimilarMedia(target);
        }
      }
    },
    onClosed: (cur: number, dur: number) => {
      if (cur >= 5) {
        persistCurrentProgress(cur, season, episode, dur > 60 ? dur : durationSeconds);
      } else {
        persistCurrentProgress();
      }
      onClose();
    },
    onFallback: () => {
      sendVidSrcCommand('cs_resume_webview_video');
      revealTvHud();
    }
  };

  useEffect(() => {
    if (!isTvMode) return;
    const onNativeStarted = () => nativeBridgeCallbacksRef.current.onStarted();
    const onNativeProgress = (e: Event) => {
      const detail = (e as CustomEvent<{ currentTime?: number; duration?: number; playing?: boolean }>).detail;
      if (!detail) return;
      nativeBridgeCallbacksRef.current.onProgress(
        Number(detail.currentTime || 0),
        Number(detail.duration || 0),
        Boolean(detail.playing)
      );
    };
    const onNativeNextServer = () => nativeBridgeCallbacksRef.current.onNextServer();
    const onNativeSelectEpisode = (e: Event) => {
      const detail = (e as CustomEvent<{ season?: number; episode?: number }>).detail;
      if (!detail) return;
      nativeBridgeCallbacksRef.current.onSelectEpisode(
        Number(detail.season || 1),
        Number(detail.episode || 1)
      );
    };
    const onNativePlaySimilar = (e: Event) => {
      const detail = (e as CustomEvent<{ imdbId?: string }>).detail;
      if (!detail?.imdbId) return;
      nativeBridgeCallbacksRef.current.onPlaySimilar(String(detail.imdbId));
    };
    const onNativeClosed = (e: Event) => {
      const detail = (e as CustomEvent<{ currentTime?: number; duration?: number }>).detail;
      nativeBridgeCallbacksRef.current.onClosed(
        Number(detail?.currentTime || 0),
        Number(detail?.duration || 0)
      );
    };
    const onNativeFallback = () => nativeBridgeCallbacksRef.current.onFallback();
    const onVttMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (
        data &&
        typeof data === 'object' &&
        data.type === 'CS_NATIVE_VTT' &&
        typeof data.vtt === 'string' &&
        data.vtt.length <= 2 * 1024 * 1024 &&
        (data.vtt.trimStart().startsWith('WEBVTT') || data.vtt.includes('-->'))
      ) {
        window.CineStreamNative?.onNativeSubtitleVtt?.(data.vtt);
      }
    };

    const onNativeSelectSubtitle = async (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string }>).detail;
      const optionId = String(detail?.id || '').trim();
      if (!optionId) return;

      const cachedRaw = nativeSubRawCacheRef.current.get(optionId);
      if (cachedRaw) {
        window.CineStreamNative?.onNativeExternalSubtitleVtt?.(optionId, cachedRaw);
        return;
      }

      const match = availableSubtitlesRef.current.find(s => s.id === optionId);
      if (!match) {
        window.CineStreamNative?.onNativeExternalSubtitleVtt?.(optionId, '');
        return;
      }

      try {
        let rawText = match.srtContent || '';
        if (!rawText && match.downloadUrl) {
          const res = await fetch(
            `/api/subtitles/fetch?url=${encodeURIComponent(match.downloadUrl)}`
          );
          if (res.ok) {
            const data = await res.json();
            rawText = String(data?.srtContent || '');
          }
        }
        if (rawText.trim()) {
          nativeSubRawCacheRef.current.set(optionId, rawText);
        }
        window.CineStreamNative?.onNativeExternalSubtitleVtt?.(optionId, rawText);
      } catch {
        window.CineStreamNative?.onNativeExternalSubtitleVtt?.(optionId, '');
      }
    };

    window.addEventListener('cinestream:native-player-started', onNativeStarted);
    window.addEventListener('cinestream:native-player-progress', onNativeProgress);
    window.addEventListener('cinestream:native-player-next-server', onNativeNextServer);
    window.addEventListener('cinestream:native-player-select-episode', onNativeSelectEpisode);
    window.addEventListener('cinestream:native-player-play-similar', onNativePlaySimilar);
    window.addEventListener('cinestream:native-player-closed', onNativeClosed);
    window.addEventListener('cinestream:native-player-fallback', onNativeFallback);
    window.addEventListener('cinestream:native-select-subtitle', onNativeSelectSubtitle);
    window.addEventListener('message', onVttMessage);
    return () => {
      window.removeEventListener('cinestream:native-player-started', onNativeStarted);
      window.removeEventListener('cinestream:native-player-progress', onNativeProgress);
      window.removeEventListener('cinestream:native-player-next-server', onNativeNextServer);
      window.removeEventListener('cinestream:native-player-select-episode', onNativeSelectEpisode);
      window.removeEventListener('cinestream:native-player-play-similar', onNativePlaySimilar);
      window.removeEventListener('cinestream:native-player-closed', onNativeClosed);
      window.removeEventListener('cinestream:native-player-fallback', onNativeFallback);
      window.removeEventListener('cinestream:native-select-subtitle', onNativeSelectSubtitle);
      window.removeEventListener('message', onVttMessage);
    };
  }, [isTvMode]);

  // Keep latest OpenSubtitles list in ref & push concise track options to Native Fire TV ExoPlayer
  const availableSubtitlesRef = useRef<RemoteSubtitleResult[]>([]);
  availableSubtitlesRef.current = availableSubtitles;
  const nativeSubRawCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    translationJobIdRef.current += 1;
    nativeSubRawCacheRef.current.clear();
    loadedSubTracksCacheRef.current.clear();
    setAvailableSubtitles([]);
    setActiveSubTrack(null);
    setShowFloatingSubOverlay(false);
    setIsTranslatingSubs(false);
    setSubOffsetSeconds(0);
    setSubStatusMsg(null);
    setSubErrorMsg(null);
    latestPreciseElapsedSecRef.current = 0;
    if (!isTvMode) {
      lastMobileFsSubRef.current = '';
      window.CineStreamNative?.setMobileFullscreenSubtitle?.('', 'large');
    }
    return () => {
      translationJobIdRef.current += 1;
    };
  }, [item.imdbId, season, episode, isTvMode]);

  useEffect(() => {
    if (!isTvMode) return;
    const realSubs = availableSubtitles.filter(
      s => !s.id.startsWith('builtin-') && Boolean(s.downloadUrl)
    );
    const esSubs = realSubs.filter(s => s.langCode === 'es').slice(0, 10);
    const enSubs = realSubs.filter(s => s.langCode === 'en').slice(0, 2);

    const detectReleaseTag = (sub: RemoteSubtitleResult): string => {
      if (sub.releaseMatch) return '★ Exacta';
      const lower = (sub.label || '').toLowerCase();
      if (lower.includes('web-dl') || lower.includes('webdl')) return 'WEB-DL';
      if (lower.includes('webrip')) return 'WEBRip';
      if (lower.includes('bluray') || lower.includes('brrip') || lower.includes('bdrip')) return 'BluRay';
      if (lower.includes('hdrip')) return 'HDRip';
      if (lower.includes('hdtv')) return 'HDTV';
      return 'OpenSub';
    };

    const nativeOptions = [
      ...esSubs.map((s, idx) => ({
        id: s.id,
        label: `Esp #${idx + 1} · ${detectReleaseTag(s)}`,
        langCode: 'es'
      })),
      ...enSubs.map((s, idx) => ({
        id: s.id,
        label: `Eng #${idx + 1} · ${detectReleaseTag(s)}`,
        langCode: 'en'
      }))
    ];

    try {
      window.CineStreamNative?.setTvSubtitleOptions?.(JSON.stringify(nativeOptions));
    } catch {
      // Ignore bridge error on older APKs
    }
  }, [isTvMode, availableSubtitles]);

  // Compute exact next episode target for Series/Anime (used by both Web/Mobile banner & Android Mobile fullscreen overlay)
  const nextEpisodePreview: { season: number; episode: number; title: string } | null = (() => {
    if (item.type !== 'series') return null;
    const nextEpNum = episode + 1;
    const maxEpInSeason = currentSeasonEpisodes.length || 10;
    if (nextEpNum <= maxEpInSeason) {
      const found = currentSeasonEpisodes.find(e => e.episode === nextEpNum);
      return {
        season,
        episode: nextEpNum,
        title: found?.title || `Episodio ${nextEpNum}`
      };
    }
    const currentSeasonIdx = availableSeasons.indexOf(season);
    if (currentSeasonIdx >= 0 && currentSeasonIdx + 1 < availableSeasons.length) {
      const nextSeason = availableSeasons[currentSeasonIdx + 1];
      const nextSeasonEps = liveSeasonsMap?.[nextSeason];
      const firstEp = Array.isArray(nextSeasonEps)
        ? nextSeasonEps.find(e => e.episode === 1) || nextSeasonEps[0]
        : undefined;
      return {
        season: nextSeason,
        episode: firstEp?.episode || 1,
        title: firstEp?.title || 'Episodio 1'
      };
    }
    return null;
  })();

  const showMobileIntroPrompt =
    !isTvMode &&
    Boolean(skipMarkers.intro) &&
    introDismissedForKey !== currentPlaybackKey &&
    elapsedSeconds >= (skipMarkers.intro?.startSec ?? Infinity) &&
    elapsedSeconds < (skipMarkers.intro?.endSec ?? 0) - 2;

  const showMobileNextEpisodePrompt =
    !isTvMode &&
    item.type === 'series' &&
    Boolean(nextEpisodePreview) &&
    nextEpisodeDismissedForKey !== currentPlaybackKey &&
    durationSeconds >= 120 &&
    (livePlayerStatus === 'completed' ||
      (skipMarkers.creditsStartSec !== null &&
        skipMarkers.creditsStartSec > 120 &&
        elapsedSeconds >= skipMarkers.creditsStartSec) ||
      elapsedSeconds >= durationSeconds - 75 ||
      elapsedSeconds / durationSeconds >= 0.93);

  const atMovieCredits =
    item.type === 'movie' &&
    durationSeconds >= 300 &&
    (livePlayerStatus === 'completed' ||
      (skipMarkers.creditsStartSec !== null &&
        skipMarkers.creditsStartSec > 180 &&
        elapsedSeconds >= skipMarkers.creditsStartSec) ||
      elapsedSeconds >= durationSeconds - 180 ||
      elapsedSeconds / durationSeconds >= 0.93);

  const validPostCreditsJumpSec = (() => {
    const raw = skipMarkers.postCredits?.startSec;
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 180) return null;
    const creditsRef =
      skipMarkers.creditsStartSec !== null && skipMarkers.creditsStartSec > 180
        ? skipMarkers.creditsStartSec
        : durationSeconds >= 300
          ? durationSeconds - 210
          : 180;
    if (raw <= creditsRef + 12) return null;
    if (durationSeconds > 0 && raw >= durationSeconds - 10) return null;
    return Math.floor(raw);
  })();

  const showMobilePostCreditsPrompt =
    !isTvMode &&
    item.type === 'movie' &&
    Boolean(skipMarkers.postCredits) &&
    postCreditsDismissedForKey !== currentPlaybackKey &&
    atMovieCredits &&
    livePlayerStatus !== 'completed' &&
    (validPostCreditsJumpSec === null
      ? durationSeconds <= 0 || elapsedSeconds < durationSeconds - 20
      : elapsedSeconds < validPostCreditsJumpSec - 4);

  const shouldHoldEndCreditsForPostCredits =
    item.type === 'movie' &&
    Boolean(skipMarkers.postCredits) &&
    postCreditsDismissedForKey !== currentPlaybackKey &&
    livePlayerStatus !== 'completed' &&
    (validPostCreditsJumpSec !== null
      ? elapsedSeconds < validPostCreditsJumpSec + 10
      : durationSeconds > 0 && elapsedSeconds < durationSeconds - 25);

  const showMobileEndCreditsPrompt =
    !isTvMode &&
    item.type === 'movie' &&
    !endCreditsDismissed &&
    endCreditsMovies.length > 0 &&
    atMovieCredits &&
    !shouldHoldEndCreditsForPostCredits;

  // Sync active mobile prompt into Android APK's native fullscreen floating card (no-op on Web/iOS/Fire TV)
  const mobileFsPromptPayload = (() => {
    if (isTvMode) return '';
    if (showMobileIntroPrompt && skipMarkers.intro) {
      return JSON.stringify({
        type: 'intro',
        eyebrow: '',
        title: '',
        cta: '⏭ Saltar Intro',
        targetSec: Math.floor(skipMarkers.intro.endSec)
      });
    }
    if (showMobilePostCreditsPrompt && validPostCreditsJumpSec !== null) {
      return JSON.stringify({
        type: 'intro',
        eyebrow: 'ESCENA POST-CRÉDITOS',
        title: `Salta al ${formatSecondsToTimestamp(validPostCreditsJumpSec)}`,
        cta: '⏭ Ir a escena',
        targetSec: validPostCreditsJumpSec
      });
    }
    if (showMobileNextEpisodePrompt && nextEpisodePreview) {
      return JSON.stringify({
        type: 'next_episode',
        eyebrow: 'SIGUIENTE CAPÍTULO',
        title: `T${nextEpisodePreview.season}:E${nextEpisodePreview.episode} · ${nextEpisodePreview.title}`,
        cta: '▶ Siguiente'
      });
    }
    if (showMobileEndCreditsPrompt && endCreditsMovies.length > 0) {
      const topPick = endCreditsMovies[0];
      const yearShort = String(topPick.media.year || '').slice(0, 4);
      return JSON.stringify({
        type: 'next_movie',
        eyebrow: topPick.badge ? topPick.badge.toUpperCase() : 'A CONTINUACIÓN · SIMILAR',
        title: yearShort ? `${topPick.media.title} (${yearShort})` : topPick.media.title,
        cta: '▶ Ver ahora',
        imdbId: topPick.media.imdbId
      });
    }
    return '';
  })();

  const lastMobileFsPayloadRef = useRef<string>('');
  useEffect(() => {
    if (isTvMode) return;
    if (lastMobileFsPayloadRef.current === mobileFsPromptPayload) return;
    lastMobileFsPayloadRef.current = mobileFsPromptPayload;
    window.CineStreamNative?.setMobileFullscreenPrompt?.(mobileFsPromptPayload);
  }, [isTvMode, mobileFsPromptPayload]);

  useEffect(() => {
    if (isTvMode) return;
    return () => {
      lastMobileFsPayloadRef.current = '';
      window.CineStreamNative?.setMobileFullscreenPrompt?.('');
    };
  }, [isTvMode]);

  const mobileFsActionHandlersRef = useRef({
    onSkipIntro: (_targetSec: number) => {},
    onNextEpisode: () => {},
    onPlaySimilar: (_imdbId: string) => {},
    onDismiss: (_promptType: string) => {}
  });

  mobileFsActionHandlersRef.current = {
    onSkipIntro: (targetSec: number) => {
      const isPostCreditsJump = showMobilePostCreditsPrompt && validPostCreditsJumpSec !== null;
      const target =
        targetSec > 0
          ? targetSec
          : isPostCreditsJump
            ? validPostCreditsJumpSec
            : skipMarkers.intro?.endSec ?? elapsedSeconds;
      setElapsedSeconds(target);
      setSubClockSeconds(target);
      sendVidSrcCommand(`seek${Math.floor(target)}`);
      persistCurrentProgress(target);
      if (isPostCreditsJump) {
        setPostCreditsDismissedForKey(currentPlaybackKey);
      } else {
        setIntroDismissedForKey(currentPlaybackKey);
      }
    },
    onNextEpisode: () => {
      setNextEpisodeDismissedForKey(currentPlaybackKey);
      handleNextEpisode();
    },
    onPlaySimilar: (imdbId: string) => {
      const key = imdbId.trim().toLowerCase();
      const target =
        endCreditsMediaMapRef.current.get(key) ||
        endCreditsMovies[0]?.media ||
        (catalog || []).find(m => m.imdbId.toLowerCase() === key);
      if (target) {
        persistCurrentProgress();
        if (onPlaySimilarMedia) {
          onPlaySimilarMedia(target);
        } else if (onSelectSimilarMedia) {
          onSelectSimilarMedia(target);
        }
      }
    },
    onDismiss: (promptType: string) => {
      if (promptType === 'intro') {
        if (showMobilePostCreditsPrompt) {
          setPostCreditsDismissedForKey(currentPlaybackKey);
        } else {
          setIntroDismissedForKey(currentPlaybackKey);
        }
      } else if (promptType === 'next_episode') {
        setNextEpisodeDismissedForKey(currentPlaybackKey);
      } else if (promptType === 'next_movie') {
        setEndCreditsDismissed(true);
      }
    }
  };

  useEffect(() => {
    if (isTvMode) return;
    const onMobileFsAction = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          action?: string;
          targetSec?: number;
          imdbId?: string;
          promptType?: string;
        }>
      ).detail;
      if (!detail?.action) return;
      if (detail.action === 'skip_intro') {
        mobileFsActionHandlersRef.current.onSkipIntro(Number(detail.targetSec || 0));
      } else if (detail.action === 'next_episode') {
        mobileFsActionHandlersRef.current.onNextEpisode();
      } else if (detail.action === 'play_similar' && detail.imdbId) {
        mobileFsActionHandlersRef.current.onPlaySimilar(String(detail.imdbId));
      } else if (detail.action === 'dismiss' && detail.promptType) {
        mobileFsActionHandlersRef.current.onDismiss(String(detail.promptType));
      }
    };
    window.addEventListener('cinestream:mobile-fs-action', onMobileFsAction);
    return () => window.removeEventListener('cinestream:mobile-fs-action', onMobileFsAction);
  }, [isTvMode]);

  // Wire physical Fire TV Stick remote media buttons (Play/Pause, Rewind, Fast-Forward) directly to Mando Directo
  const tvMediaHandlersRef = useRef<{
    togglePlayPause: () => void;
    play: () => void;
    pause: () => void;
    rewind: () => void;
    fastForward: () => void;
  }>({
    togglePlayPause: () => {},
    play: () => {},
    pause: () => {},
    rewind: () => {},
    fastForward: () => {}
  });

  tvMediaHandlersRef.current = {
    togglePlayPause: () => {
      revealTvHud();
      if (livePlayerStatus === 'playing') {
        sendVidSrcCommand('pause');
        setLivePlayerStatus('paused');
        setSubClockRunning(false);
      } else {
        handleDirectPlayClick();
      }
    },
    play: () => {
      revealTvHud();
      handleDirectPlayClick();
    },
    pause: () => {
      revealTvHud();
      sendVidSrcCommand('pause');
      setLivePlayerStatus('paused');
      setSubClockRunning(false);
    },
    rewind: () => {
      revealTvHud();
      handleRemoteSeekDelta(-10);
    },
    fastForward: () => {
      revealTvHud();
      handleRemoteSeekDelta(10);
    }
  };

  useEffect(() => {
    const onTvMediaKey = (e: Event) => {
      const rawDetail = (e as CustomEvent<string | { action?: string }>).detail;
      const action = typeof rawDetail === 'string' ? rawDetail : rawDetail?.action;
      if (!action) return;
      if (action === 'play_pause') tvMediaHandlersRef.current.togglePlayPause();
      else if (action === 'play') tvMediaHandlersRef.current.play();
      else if (action === 'pause') tvMediaHandlersRef.current.pause();
      else if (action === 'rewind') tvMediaHandlersRef.current.rewind();
      else if (action === 'fast_forward') tvMediaHandlersRef.current.fastForward();
    };
    window.addEventListener('cinestream:tv-media-key', onTvMediaKey);
    return () => window.removeEventListener('cinestream:tv-media-key', onTvMediaKey);
  }, []);

  const currentAppUrl = typeof window !== 'undefined' ? window.location.href : '';
  const browserUa = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIosDevice =
    typeof navigator !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(browserUa) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const isAndroidBrowser = /android/i.test(browserUa);
  const isBraveBrowser =
    typeof navigator !== 'undefined' &&
    (Boolean((navigator as unknown as { brave?: unknown }).brave) || /brave/i.test(browserUa));
  const firefoxAndroidIntentUrl = currentAppUrl.startsWith('https://')
    ? `intent://${currentAppUrl.replace(/^https:\/\//, '')}#Intent;scheme=https;package=org.mozilla.firefox;end`
    : currentAppUrl;

  // DEDICATED 100% FULLSCREEN EDGE-TO-EDGE FIRE TV PLAYER (Zero half-screen box, zero clutter)
  if (isTvMode) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Reproductor TV de ${item.title}`}
        className="fixed inset-0 z-50 w-full h-full min-h-dvh bg-black overflow-hidden select-none"
      >
        {/* 100% Full-Screen Edge-to-Edge Video Iframe */}
        <div ref={playerContainerRef} className="fixed inset-0 w-full h-full bg-black">
          {adShieldLevel === 'strict' || adShieldLevel === 'proxy' ? (
            <iframe
              ref={iframeRef}
              key={`${embedUrl}-${adShieldLevel}-${iframeKey}`}
              src={embedUrl}
              title={`Reproductor ${item.title}`}
              tabIndex={-1}
              sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
              referrerPolicy="origin"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope"
              allowFullScreen
              className="block w-full h-full border-0"
            />
          ) : (
            <iframe
              ref={iframeRef}
              key={`${embedUrl}-native-${iframeKey}`}
              src={embedUrl}
              title={`Reproductor ${item.title}`}
              tabIndex={-1}
              referrerPolicy="origin"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope"
              allowFullScreen
              className="block w-full h-full border-0"
            />
          )}
        </div>

        {/* Subtle Top Title Banner (completely unmounted when hidden so zero GPU layers overlap Fire TV hardware video) */}
        {(showTvHud || showTvEpisodesDrawer) && (
          <div className="pointer-events-none absolute top-0 left-0 right-0 z-20 px-8 pt-6 pb-14 bg-gradient-to-b from-black/85 via-black/40 to-transparent">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-bold text-white truncate drop-shadow">
                  {item.title}
                  {item.type === 'series' ? ` · T${season}:E${episode}` : ''}
                </h2>
                <p className="text-xs font-mono text-slate-300 mt-1 tabular-nums">
                  Servidor: {activeDomain} · {formatSecondsToTimestamp(elapsedSeconds)}
                  {livePlayerStatus !== 'playing'
                    ? ' · Si no arranca o sale negro, pulsa «Servidor» o «Pantalla»'
                    : ''}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Optional Clean Series Episodes Overlay Drawer (no backdrop-blur on Fire TV to keep hardware video intact) */}
        {showTvEpisodesDrawer && item.type === 'series' && (
          <div
            ref={tvEpisodesDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={`Selector de temporadas y episodios de ${item.title}`}
            className="absolute inset-x-8 bottom-28 z-30 max-h-[60vh] rounded-2xl bg-[#0D1018] border border-white/20 p-5 shadow-2xl flex flex-col gap-4 overflow-hidden"
          >
            <div
              data-tv-row-section="true"
              data-tv-row-group="true"
              className="flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold text-white truncate">
                  Temporada {tvBrowsingSeason} · {item.title}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Reproduciendo T{season}:E{episode} · Pulsa «Atrás» o «Cerrar» para volver al video
                </p>
              </div>
              <button
                type="button"
                onClick={closeTvEpisodesDrawer}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
              >
                <X className="w-4 h-4 text-amber-400" />
                <span>Cerrar</span>
              </button>
            </div>

            <div
              data-tv-row-section="true"
              data-tv-row-group="true"
              className="flex items-center gap-2 overflow-x-auto py-1 px-1 scrollbar-none"
            >
              {availableSeasons.map(sNum => {
                const sRange = seriesEpisodeIndex.seasonRanges[sNum];
                return (
                  <button
                    key={sNum}
                    type="button"
                    onClick={() => setTvBrowsingSeason(sNum)}
                    className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                      tvBrowsingSeason === sNum
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-900 border border-slate-700 text-slate-200'
                    }`}
                  >
                    Temporada {sNum}
                    {showGlobalEpisodeNumbers && sRange ? ` (#${sRange.start}–${sRange.end})` : ''}
                  </button>
                );
              })}
            </div>

            <div
              data-tv-row-section="true"
              data-tv-row-group="true"
              className="flex items-stretch gap-3 overflow-x-auto py-2 px-1 scrollbar-none"
            >
              {tvDrawerEpisodes.map(ep => {
                const isActiveEp = tvBrowsingSeason === season && ep.episode === episode;
                const absNum =
                  seriesEpisodeIndex.absoluteByKey[`${tvBrowsingSeason}:${ep.episode}`];
                return (
                  <button
                    key={`${tvBrowsingSeason}-${ep.episode}`}
                    type="button"
                    data-tv-active-episode={isActiveEp ? 'true' : undefined}
                    data-tv-autofocus={ep.episode === 1 ? 'true' : undefined}
                    onClick={() => {
                      const changingEpisode =
                        tvBrowsingSeason !== season || ep.episode !== episode;
                      if (changingEpisode) {
                        setSeason(tvBrowsingSeason);
                        setEpisode(ep.episode);
                        setElapsedSeconds(0);
                        setResumeStartAt(0);
                        setIframeKey(prev => prev + 1);
                      }
                      closeTvEpisodesDrawer();
                    }}
                    className={`min-w-[200px] max-w-[220px] p-3.5 rounded-xl border text-left shrink-0 flex flex-col gap-1 transition-colors ${
                      isActiveEp
                        ? 'bg-amber-500/20 border-amber-400 text-white'
                        : 'bg-slate-900/90 border-slate-700 text-slate-200'
                    }`}
                  >
                    <span className="text-xs font-mono text-amber-400 font-bold">
                      T{tvBrowsingSeason}:E{ep.episode}
                      {showGlobalEpisodeNumbers && absNum ? ` · #${absNum}` : ''}
                      {isActiveEp ? ' · En curso' : ''}
                    </span>
                    <span className="text-sm font-semibold truncate">{ep.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Netflix / Prime Video-Style Bottom TV Controls HUD (completely unmounted when hidden so zero GPU layers clip/shrink Fire TV video) */}
        {(showTvHud || showTvEpisodesDrawer) && (
          <div className="absolute bottom-0 left-0 right-0 z-20 px-4 pt-12 pb-6 bg-gradient-to-t from-black/95 via-black/75 to-transparent">
            <div
              data-tv-row-group="true"
              className="flex items-center justify-center flex-nowrap gap-2 overflow-x-auto py-1 px-2 scrollbar-none"
            >
              <button
                ref={tvPlayBtnRef}
                type="button"
                autoFocus
                data-tv-autofocus="true"
              onClick={() => {
                revealTvHud();
                if (livePlayerStatus === 'playing') {
                  sendVidSrcCommand('pause');
                  setLivePlayerStatus('paused');
                  setSubClockRunning(false);
                } else {
                  handleDirectPlayClick();
                }
              }}
              className="min-h-[46px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {livePlayerStatus === 'playing' ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Reproducir</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                revealTvHud();
                handleRemoteSeekDelta(-10);
              }}
              className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Rewind className="w-4 h-4 text-amber-400" />
              <span>-10s</span>
            </button>

            <button
              type="button"
              onClick={() => {
                revealTvHud();
                handleRemoteSeekDelta(10);
              }}
              className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FastForward className="w-4 h-4 text-amber-400" />
              <span>+10s</span>
            </button>

            <button
              type="button"
              onClick={() => {
                revealTvHud();
                const nextMute = !isMuted;
                setIsMuted(nextMute);
                sendVidSrcCommand(nextMute ? 'mute' : 'unmute');
              }}
              className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-4 h-4 text-rose-400" />
                  <span>Audio</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-amber-400" />
                  <span>Silenciar</span>
                </>
              )}
            </button>

            {item.type === 'series' && (
              <>
                <button
                  ref={tvEpisodesTriggerRef}
                  type="button"
                  onClick={() => {
                    revealTvHud();
                    setShowTvEpisodesDrawer(prev => !prev);
                  }}
                  className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Tv className="w-4 h-4 text-amber-400" />
                  <span>Episodios</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    revealTvHud();
                    handleNextEpisode();
                  }}
                  className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <SkipForward className="w-4 h-4 text-amber-400" />
                  <span>Siguiente</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setShowTvHud(false);
                sendVidSrcCommand('cs_hide_ui');
                sendVidSrcCommand('cs_native_fs');
                window.setTimeout(() => {
                  window.CineStreamNative?.tapViewportPoint?.(0.5, 0.5);
                }, 90);
              }}
              className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-4 h-4 text-amber-400" />
              <span>Pantalla</span>
            </button>

            <button
              type="button"
              onClick={() => {
                revealTvHud();
                handleCycleNextMirror();
              }}
              className="min-h-[46px] px-3.5 py-2 rounded-xl bg-white/10 border border-amber-500/40 text-amber-300 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isRotatingMirror ? 'animate-spin' : ''}`} />
              <span>Servidor</span>
            </button>

            <button
              type="button"
              onClick={() => {
                persistCurrentProgress();
                onClose();
              }}
              className="min-h-[46px] px-4 py-2 rounded-xl bg-rose-600/90 text-white font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Salir</span>
            </button>
          </div>
        </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Reproductor de ${item.title}`}
      className="fixed inset-0 z-50 bg-[#090A0F] overflow-y-auto flex flex-col"
    >
      {/* Clean Compact Top Navigation Bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between gap-2.5 px-3 sm:px-6 pt-[calc(0.625rem+env(safe-area-inset-top))] pb-2.5 bg-[#090A0F]/95 border-b border-slate-800/80">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => {
              persistCurrentProgress();
              onClose();
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 text-amber-400" />
            <span>Volver Atrás</span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm sm:text-lg font-bold text-slate-100 truncate">
                {item.title}
              </h2>
              {item.type === 'series' && (
                <span className="text-xs font-mono tabular-nums text-amber-400 whitespace-nowrap shrink-0">
                  T{season}:E{episode}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono tabular-nums truncate">
              <span>{activeDomain}</span>
              <span aria-hidden="true">·</span>
              <span>{formatSecondsToTimestamp(elapsedSeconds)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCycleSleepTimer}
            className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              sleepTimerMode > 0
                ? 'bg-indigo-500/20 border-indigo-400/50 text-indigo-200'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
            }`}
            title="Temporizador para dormir: Off / 30 min / 60 min / 90 min / Al terminar"
          >
            <Moon
              className={`w-3.5 h-3.5 ${sleepTimerMode > 0 ? 'text-indigo-300 fill-current' : 'text-amber-400'}`}
            />
            <span>
              {sleepTimerMode === 0
                ? 'Dormir'
                : sleepTimerMode === 4
                ? 'Al terminar'
                : `${Math.max(1, Math.ceil(sleepRemainingSec / 60))}m`}
            </span>
          </button>

          <button
            type="button"
            onClick={handleTriggerAutoRotate}
            disabled={isRotatingMirror}
            className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            title="Cambiar espejo de El Sitio"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-amber-400 ${isRotatingMirror ? 'animate-spin' : ''}`}
            />
            <span className="hidden sm:inline">Cambiar Espejo</span>
          </button>

          {favoriteListId && (
            <button
              type="button"
              onClick={() => onToggleListMembership(favoriteListId, item.imdbId)}
              className={`min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                isFavorite
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
              }`}
              title={isFavorite ? 'En Favoritos' : 'Añadir a Favoritos'}
            >
              <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current text-amber-400' : ''}`} />
              <span className="hidden sm:inline">{isFavorite ? 'En Favoritos' : 'Favorito'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Cinema Player Area */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 flex flex-col gap-4">
        {/* 100% CLEAN, UNOBSTRUCTED NATIVE PLAYER OF EL SITIO (ZERO OVERLAYS BLOCKING TOUCHES!) */}
        <div
          ref={playerContainerRef}
          className={`relative w-full bg-black border fullscreen:h-screen fullscreen:max-h-none fullscreen:w-screen fullscreen:border-0 ${
            pulseVideoFrame
              ? 'border-amber-400 ring-2 ring-amber-400/60'
              : 'border-slate-800'
          } ${isTheaterFullscreen ? 'h-[85vh]' : 'aspect-video max-h-[75vh]'}`}
        >
          {adShieldLevel === 'strict' || adShieldLevel === 'proxy' ? (
            <iframe
              ref={iframeRef}
              key={`${embedUrl}-${adShieldLevel}-${iframeKey}`}
              src={embedUrl}
              title={`Reproductor ${item.title}`}
              tabIndex={isTvMode ? -1 : undefined}
              sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
              referrerPolicy="origin"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : (
            <iframe
              ref={iframeRef}
              key={`${embedUrl}-native-${iframeKey}`}
              src={embedUrl}
              title={`Reproductor ${item.title}`}
              tabIndex={isTvMode ? -1 : undefined}
              referrerPolicy="origin"
              allow="autoplay; fullscreen; picture-in-picture; encrypted-media; accelerometer; gyroscope"
              allowFullScreen
              className="w-full h-full border-0"
            />
          )}

          {/* Optional Click-Through Floating Subtitle Line (styled by user's SubtitleAppearance editor) */}
          {showFloatingSubOverlay && currentActiveCue && (() => {
            const subStyle = getSubtitleOverlayPresentation(activeSubStyle, false);
            return (
              <div className={subStyle.wrapperClassName}>
                <div
                  className={subStyle.boxClassName}
                  style={subStyle.textShadow ? { textShadow: subStyle.textShadow } : undefined}
                >
                  {currentActiveCue.text}
                </div>
              </div>
            );
          })()}

          {/* «¿Sigues viendo?» Inactivity Guard Overlay (pauses series binge & lets screen sleep after 30s) */}
          {isStillWatchingOpen && (
            <div className="absolute inset-0 z-20 bg-slate-950/92 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="max-w-md w-full bg-[#121726] border border-amber-500/40 rounded-2xl p-6 text-center shadow-2xl space-y-4">
                <div className="w-12 h-12 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 flex items-center justify-center mx-auto">
                  <Moon className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="font-display text-xl font-bold text-white">¿Sigues viendo?</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Pausamos la reproducción para que tu dispositivo pueda descansar. Se cerrará automáticamente en{' '}
                    <span className="font-mono font-bold text-amber-400">{stillWatchingCountdown}s</span>.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      consecutiveAutoEpisodesRef.current = 0;
                      setIsStillWatchingOpen(false);
                      if (pendingAutoNextEpisode !== null) {
                        setEpisode(pendingAutoNextEpisode);
                        setElapsedSeconds(0);
                        setResumeStartAt(0);
                        setIframeKey(prev => prev + 1);
                        setPendingAutoNextEpisode(null);
                      } else {
                        handleDirectPlayClick();
                      }
                    }}
                    className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Sí, seguir viendo</span>
                  </button>
                  <button
                    type="button"
                    onClick={executeWebSleepShutdown}
                    className="w-full sm:w-auto min-h-[44px] px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Moon className="w-4 h-4 text-indigo-300" />
                    <span>Detener y dormir</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* EXTERNAL REMOTE CONTROL BAR ("Mando Directo") — Clean, outside the video frame */}
        <div className="bg-[#11141E] border border-slate-800/90 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-amber-400 uppercase tracking-wider px-1">
              Mando Directo:
            </span>
            <button
              type="button"
              autoFocus={isTvMode}
              data-tv-autofocus="true"
              onClick={handleDirectPlayClick}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Play</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sendVidSrcCommand('pause');
                setLivePlayerStatus('paused');
                setSubClockRunning(false);
              }}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-medium text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Pause className="w-3.5 h-3.5 text-amber-400" />
              <span>Pausa</span>
            </button>
            <button
              type="button"
              onClick={() => handleRemoteSeekDelta(-10)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-mono text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Rewind className="w-3.5 h-3.5 text-amber-400" />
              <span>-10s</span>
            </button>
            <button
              type="button"
              onClick={() => handleRemoteSeekDelta(10)}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-mono text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <FastForward className="w-3.5 h-3.5 text-amber-400" />
              <span>+10s</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const nextMute = !isMuted;
                setIsMuted(nextMute);
                sendVidSrcCommand(nextMute ? 'mute' : 'unmute');
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                  <span>Activar Audio</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Silenciar</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setResumeStartAt(elapsedSeconds);
                setIframeKey(prev => prev + 1);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
              <span>Recargar</span>
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isTheaterFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Salir</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Pantalla Completa</span>
                </>
              )}
            </button>
          </div>
          {firstPlayHint && (
            <p className="w-full text-[11px] text-amber-300/95 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-1.5">
              {firstPlayHint}
            </p>
          )}

          {/* Right side: Speed, Native Subtitle Language (ds_lang) & Open in Firefox */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-1">
              {[1, 1.25, 1.5, 2].map(rate => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    setPlaybackRate(rate);
                    sendVidSrcCommand('rate', rate);
                  }}
                  className={`min-h-[32px] px-2 py-0.5 rounded text-xs font-mono transition-colors ${
                    playbackRate === rate
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>

            <select
              value={dsLangPriority}
              onChange={e => {
                setDsLangPriority(e.target.value);
                setResumeStartAt(elapsedSeconds);
                setIframeKey(prev => prev + 1);
              }}
              aria-label="Idioma de subtítulos nativos de El Sitio"
              className="min-h-[40px] px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-lg text-xs text-slate-200"
            >
              <option value="es,en">Subtítulos de El Sitio: Español / Inglés</option>
              <option value="es">Subtítulos de El Sitio: Solo Español</option>
              <option value="en,es">Subtítulos de El Sitio: Inglés / Español</option>
              <option value="pt,es">Subtítulos de El Sitio: Portugués / Español</option>
            </select>

            {isTvMode ? (
              <button
                type="button"
                onClick={() => {
                  persistCurrentProgress();
                  onClose();
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-900 border border-rose-700/70 text-rose-100 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            ) : isAndroidBrowser &&
              !isIosDevice &&
              !(
                typeof window !== 'undefined' &&
                Boolean(
                  window.__CINESTREAM_NATIVE_ANDROID__?.isNativeApp ||
                    window.CineStreamNative?.isNativeApp?.()
                )
              ) ? (
              <a
                href={firefoxAndroidIntentUrl}
                className="min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors"
                title="Abre La App directamente en tu Firefox con Anti-Ad"
              >
                <span>Abrir en Firefox Anti-Ad</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            ) : null}
          </div>
        </div>

        {/* iPhone / iPad Anti-Ad Browser Guidance (Firefox iOS cannot install adblock extensions) */}
        {!isTvMode && isIosDevice && !isBraveBrowser && !iosTipDismissed && (
          <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-200">
                  ¿Ves anuncios en iPhone o iPad?
                </p>
                <p className="text-[11px] text-slate-200/90 leading-relaxed mt-0.5">
                  Firefox en iOS no permite bloqueadores de anuncios. Para ver sin anuncios, abre
                  La App en <strong className="text-white">Brave</strong> (Escudos en «Agresivo») o
                  en <strong className="text-white">Safari</strong> con la extensión gratuita{' '}
                  <strong className="text-white">uBlock Origin Lite</strong> o{' '}
                  <strong className="text-white">AdGuard</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                    navigator.clipboard
                      .writeText(currentAppUrl)
                      .then(() => {
                        setCopiedIosLink(true);
                        window.setTimeout(() => setCopiedIosLink(false), 2400);
                      })
                      .catch(() => {});
                  }
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap transition-colors"
              >
                {copiedIosLink ? '¡Enlace copiado!' : 'Copiar enlace'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIosTipDismissed(true);
                  try {
                    window.sessionStorage.setItem('cinestream:ios_adblock_tip_dismissed', '1');
                  } catch {
                    // ignore
                  }
                }}
                aria-label="Cerrar recomendación para iPhone y iPad"
                className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Web / Android Mobile Quick Skip Intro Banner (TheIntroDB / AniSkip) */}
        {!isTvMode &&
          skipMarkers.intro &&
          introDismissedForKey !== currentPlaybackKey &&
          elapsedSeconds >= skipMarkers.intro.startSec &&
          elapsedSeconds < skipMarkers.intro.endSec - 2 && (
            <div className="bg-amber-500/15 border border-amber-500/45 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-300">Intro detectada</p>
                <p className="text-[11px] text-slate-300 truncate">
                  Salta directo al minuto {formatSecondsToTimestamp(skipMarkers.intro.endSec)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = skipMarkers.intro?.endSec ?? elapsedSeconds;
                    setElapsedSeconds(target);
                    setSubClockSeconds(target);
                    sendVidSrcCommand(`seek${Math.floor(target)}`);
                    persistCurrentProgress(target);
                    setIntroDismissedForKey(currentPlaybackKey);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Saltar Intro</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIntroDismissedForKey(currentPlaybackKey)}
                  aria-label="Ocultar aviso de intro"
                  className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-900 border border-slate-700 text-slate-300 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

        {/* Web / Android Mobile Quick Next Episode Banner during Episode Credits */}
        {showMobileNextEpisodePrompt && nextEpisodePreview && (
          <div className="bg-amber-500/15 border border-amber-500/45 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Siguiente capítulo
              </p>
              <p className="text-xs sm:text-sm font-bold text-white truncate">
                T{nextEpisodePreview.season}:E{nextEpisodePreview.episode} · {nextEpisodePreview.title}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setNextEpisodeDismissedForKey(currentPlaybackKey);
                  handleNextEpisode();
                }}
                className="min-h-[38px] px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Reproducir</span>
              </button>
              <button
                type="button"
                onClick={() => setNextEpisodeDismissedForKey(currentPlaybackKey)}
                aria-label="Ocultar aviso de siguiente capítulo"
                className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-900 border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Web / Android Mobile Post-Credits Scene Alert / Jump Banner */}
        {showMobilePostCreditsPrompt && skipMarkers.postCredits && (
          <div className="bg-amber-500/15 border border-amber-400/55 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                {validPostCreditsJumpSec !== null
                  ? 'Escena post-créditos detectada'
                  : '¡Quédate! Tiene escena post-créditos'}
              </p>
              <p className="text-xs text-slate-200 truncate">
                {validPostCreditsJumpSec !== null
                  ? `Salta los créditos directo al minuto ${formatSecondsToTimestamp(validPostCreditsJumpSec)}`
                  : skipMarkers.postCredits.summary || 'Esta película incluye escena adicional durante o tras los créditos.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {validPostCreditsJumpSec !== null && (
                <button
                  type="button"
                  onClick={() => {
                    setElapsedSeconds(validPostCreditsJumpSec);
                    setSubClockSeconds(validPostCreditsJumpSec);
                    sendVidSrcCommand(`seek${validPostCreditsJumpSec}`);
                    persistCurrentProgress(validPostCreditsJumpSec);
                    setPostCreditsDismissedForKey(currentPlaybackKey);
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition-colors"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span>Saltar a escena</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPostCreditsDismissedForKey(currentPlaybackKey)}
                aria-label="Ocultar aviso de escena post-créditos"
                className="min-h-[38px] min-w-[38px] rounded-lg bg-slate-900 border border-slate-700 text-slate-300 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Web / Android Mobile End-Credits "A continuación · Siguiente en la saga / Similares" Strip */}
        {showMobileEndCreditsPrompt && (
            <div className="bg-[#111420] border border-amber-500/45 rounded-2xl p-4 flex flex-col gap-3 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                    Créditos finales · A continuación
                  </p>
                  <h3 className="font-display text-sm sm:text-base font-bold text-white">
                    Continúa viendo sin buscar
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEndCreditsDismissed(true)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 hover:text-white flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Ocultar</span>
                </button>
              </div>
              <div className="flex items-stretch gap-3 overflow-x-auto pb-1 scrollbar-none">
                {endCreditsMovies.map(({ media, badge }) => (
                  <button
                    key={`end-credit-${media.imdbId}`}
                    type="button"
                    onClick={() => {
                      persistCurrentProgress();
                      if (onPlaySimilarMedia) {
                        onPlaySimilarMedia(media);
                      } else if (onSelectSimilarMedia) {
                        onSelectSimilarMedia(media);
                      }
                    }}
                    className="w-[138px] sm:w-[152px] shrink-0 text-left bg-slate-950/90 hover:bg-slate-900 border border-slate-800 hover:border-amber-400/70 rounded-xl overflow-hidden flex flex-col transition-all group"
                  >
                    <div className="relative w-full">
                      <MediaPoster item={media} aspectClass="aspect-[2/3]" hideBottomScrim />
                      {badge && (
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold uppercase tracking-wide shadow">
                          {badge}
                        </span>
                      )}
                      <span className="absolute bottom-2 right-2 w-8 h-8 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center shadow-lg">
                        <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-xs font-bold text-white truncate group-hover:text-amber-300">
                        {media.title}
                      </p>
                      <p className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {media.year.slice(0, 4)} · ★ {media.imdbRating}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

        {/* Series Season & Episode Selector Grid — Right below Mando Directo */}
        {item.type === 'series' &&
          (() => {
            const watchedSet = new Set(watchedEpisodeKeys);
            const isCurrentWatched = watchedSet.has(`S${season}E${episode}`);

            return (
              <div className="bg-[#11141E] border border-slate-800/90 rounded-xl p-4 sm:p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Tv className="w-4 h-4 text-amber-400 shrink-0" />
                    <h3 className="font-display text-sm sm:text-base font-semibold text-slate-100 truncate">
                      Temporadas y Episodios · {item.title}
                    </h3>
                    {currentEpisodeObj && (
                      <span className="text-xs text-slate-400 hidden sm:inline truncate">
                        · T{season}:E{episode} {currentEpisodeObj.title}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {onToggleEpisodeWatched && (
                      <button
                        type="button"
                        onClick={() => onToggleEpisodeWatched(item.imdbId, season, episode)}
                        className={`min-h-[40px] px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                          isCurrentWatched
                            ? 'bg-emerald-500/20 border-emerald-500 text-emerald-200'
                            : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                        <span>
                          {isCurrentWatched
                            ? `T${season}:E${episode} Visto`
                            : `Marcar T${season}:E${episode} visto`}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleNextEpisode}
                      className="min-h-[40px] px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                    >
                      <SkipForward className="w-4 h-4" />
                      <span>Siguiente Episodio</span>
                    </button>
                  </div>
                </div>

                {seriesEpisodeIndex.totalEpisodes > 1 && (
                  <div className="flex flex-col gap-2">
                    <div className="relative flex items-center">
                      <Search className="w-4 h-4 text-amber-400/90 absolute left-3 pointer-events-none" />
                      <input
                        type="text"
                        value={playerEpisodeSearch}
                        onChange={e => setPlayerEpisodeSearch(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && playerEpisodeMatches.length > 0) {
                            e.preventDefault();
                            const top = playerEpisodeMatches[0];
                            setSeason(top.season);
                            setEpisode(top.episode);
                            setElapsedSeconds(0);
                            setResumeStartAt(0);
                            setIframeKey(prev => prev + 1);
                            setPlayerEpisodeSearch('');
                          }
                        }}
                        placeholder={
                          showGlobalEpisodeNumbers
                            ? `Ir al cap. # (1–${seriesEpisodeIndex.totalEpisodes}, ej. 720 o T17E92) o buscar título...`
                            : 'Buscar episodio por número o título...'
                        }
                        aria-label="Buscar episodio por número global, temporada o título"
                        className="w-full min-h-[40px] pl-9 pr-9 py-1.5 rounded-lg bg-slate-950/90 border border-slate-800 focus:border-amber-500/80 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
                      />
                      {playerEpisodeSearch.trim() && (
                        <button
                          type="button"
                          onClick={() => setPlayerEpisodeSearch('')}
                          aria-label="Limpiar búsqueda de episodio"
                          className="absolute right-2 p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {playerEpisodeSearch.trim() && (
                      <div className="rounded-lg bg-slate-950/95 border border-amber-500/35 p-2.5 flex flex-col gap-2">
                        {playerEpisodeMatches.length === 0 ? (
                          <p className="text-xs text-slate-400">
                            Sin coincidencias para «{playerEpisodeSearch.trim()}». Prueba con un número del 1 al{' '}
                            {seriesEpisodeIndex.totalEpisodes}, T2E5 o una palabra del título.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-0.5">
                            {playerEpisodeMatches.map(match => {
                              const isExactHit =
                                match.matchKind === 'exact_number' ||
                                match.matchKind === 'season_episode';
                              return (
                                <button
                                  key={`pl-search-${match.season}-${match.episode}`}
                                  type="button"
                                  onClick={() => {
                                    setSeason(match.season);
                                    setEpisode(match.episode);
                                    setElapsedSeconds(0);
                                    setResumeStartAt(0);
                                    setIframeKey(prev => prev + 1);
                                    setPlayerEpisodeSearch('');
                                  }}
                                  className={`p-2.5 rounded-lg border text-left transition-colors ${
                                    isExactHit
                                      ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/70'
                                      : 'bg-slate-900/90 hover:bg-slate-800 border-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-amber-400">
                                    <span>
                                      T{match.season}:E{match.episode}
                                    </span>
                                    {showGlobalEpisodeNumbers && (
                                      <span className="px-1.5 rounded bg-amber-500/20 text-amber-200 font-bold">
                                        #{match.absoluteNumber}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs font-semibold text-white truncate mt-0.5">
                                    {match.title}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {availableSeasons.map(sNum => {
                    const epCount = liveSeasonsMap?.[sNum]?.length;
                    const sRange = seriesEpisodeIndex.seasonRanges[sNum];
                    return (
                      <button
                        key={sNum}
                        type="button"
                        onClick={() => {
                          setSeason(sNum);
                          setEpisode(1);
                          setElapsedSeconds(0);
                          setResumeStartAt(0);
                          setIframeKey(prev => prev + 1);
                        }}
                        className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                          season === sNum
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                        }`}
                      >
                        <span>Temporada {sNum}</span>
                        {showGlobalEpisodeNumbers && sRange ? (
                          <span
                            className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full ${
                              season === sNum
                                ? 'bg-slate-950/20 text-slate-950'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            #{sRange.start}–{sRange.end}
                          </span>
                        ) : epCount ? (
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                              season === sNum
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

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {currentSeasonEpisodes.map(ep => {
                    const isActiveEp = ep.episode === episode;
                    const isWatched = watchedSet.has(`S${season}E${ep.episode}`);
                    const absNum = seriesEpisodeIndex.absoluteByKey[`${season}:${ep.episode}`];
                    return (
                      <div
                        key={ep.episode}
                        className={`min-h-[60px] p-3 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 ${
                          isActiveEp
                            ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                            : isWatched
                            ? 'bg-emerald-950/25 hover:bg-emerald-950/40 border-emerald-800/60 text-slate-200'
                            : 'bg-slate-900/70 hover:bg-slate-900 border-slate-800/90 text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEpisode(ep.episode);
                            setElapsedSeconds(0);
                            setResumeStartAt(0);
                            setIframeKey(prev => prev + 1);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center flex-wrap gap-1.5 text-xs font-mono tabular-nums text-amber-400">
                            <span>Ep. {ep.episode}</span>
                            {showGlobalEpisodeNumbers && absNum ? (
                              <span className="px-1.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px] font-bold">
                                #{absNum}
                              </span>
                            ) : null}
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-400">{ep.duration || '50m'}</span>
                            {isWatched && (
                              <span className="text-emerald-400 font-semibold">· Visto</span>
                            )}
                          </div>
                          <p className="text-sm font-medium text-slate-100 truncate mt-0.5">
                            {ep.title}
                          </p>
                        </button>

                        {onToggleEpisodeWatched ? (
                          <button
                            type="button"
                            onClick={() => onToggleEpisodeWatched(item.imdbId, season, ep.episode)}
                            aria-label={
                              isWatched
                                ? `Desmarcar episodio ${ep.episode}`
                                : `Marcar episodio ${ep.episode} visto`
                            }
                            className={`w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isWatched
                                ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                                : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-400 hover:text-emerald-300'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <ChevronRight
                            className={`w-4 h-4 shrink-0 ${
                              isActiveEp ? 'text-amber-400' : 'text-slate-500'
                            }`}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

        {/* ON-DEMAND SUBTITLE TRANSLATOR (Use El Sitio's native CC first; use this whenever you need to translate English -> Spanish) */}
        <div className="bg-[#11141E] border border-slate-800/90 rounded-xl p-4 sm:p-5 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
            <div className="flex items-center gap-2.5">
              <Captions className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <h3 className="font-display text-sm sm:text-base font-semibold text-slate-100">
                  Subtítulos Flotantes y Traductor Completo
                </h3>
                <p className="text-xs text-slate-400">
                  Elige cualquier versión de OpenSubtitles para activarla al instante como <strong>subtítulo flotante</strong> sin cortar el video, o tradúcela completa al idioma que quieras.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={fetchSubtitlesForMedia}
                disabled={isSearchingSubs}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-amber-400 ${isSearchingSubs ? 'animate-spin' : ''}`}
                />
                <span>Buscar Subtítulos</span>
              </button>

              <label className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                <span>Subir .SRT / .VTT</span>
                <input
                  type="file"
                  accept=".srt,.vtt,text/plain"
                  onChange={handleUploadSubtitleFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {subStatusMsg && (
            <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-200 flex items-center justify-between gap-2">
              <span>{subStatusMsg}</span>
              <button
                type="button"
                onClick={() => setSubStatusMsg(null)}
                className="text-emerald-400 hover:underline whitespace-nowrap"
              >
                Ocultar
              </button>
            </div>
          )}

          {subErrorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-200">
              {subErrorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left 6 Cols: Found OpenSubtitles Tracks */}
            <div className="lg:col-span-6 flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-300">
                Pistas en OpenSubtitles ({availableSubtitles.length}):
              </span>
              <div className="flex flex-col gap-2 max-h-52 overflow-y-auto pr-1">
                {availableSubtitles.map(sub => {
                  const isLoaded = activeSubTrack?.id === sub.id;
                  return (
                    <div
                      key={sub.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
                        isLoaded
                          ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                          : 'bg-slate-950/80 border-slate-800/90 text-slate-300'
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-100 truncate">
                          {sub.label}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5 truncate">
                          {sub.language} · {sub.source}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLoadRemoteSubtitle(sub, sub.langCode === 'es')}
                        disabled={isLoadingSubTrack}
                        className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isLoaded
                            ? 'bg-amber-500 text-slate-950'
                            : sub.langCode === 'es'
                            ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40'
                            : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800'
                        }`}
                      >
                        {isLoaded
                          ? 'Activa'
                          : sub.langCode === 'es'
                          ? 'Usar flotante'
                          : 'Cargar / Traducir'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right 6 Cols: Floating Subtitles & Full-Track Translator */}
            <div className="lg:col-span-6 bg-slate-950/80 border border-slate-800/90 rounded-xl p-4 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-amber-400" />
                  <h4 className="font-display text-sm font-semibold text-slate-100">
                    Subtítulos Flotantes y Traductor Completo
                  </h4>
                </div>
                {showFloatingSubOverlay && (
                  <button
                    type="button"
                    onClick={() => setShowFloatingSubOverlay(false)}
                    className="text-xs text-rose-300 hover:underline"
                  >
                    Ocultar flotante
                  </button>
                )}
              </div>

              {activeSubTrack ? (
                <>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <select
                      value={targetTranslateLang}
                      onChange={e => setTargetTranslateLang(e.target.value)}
                      aria-label="Idioma de destino"
                      className="min-h-[40px] px-3 py-1.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-100"
                    >
                      {TARGET_LANGUAGES.map(lang => (
                        <option key={lang} value={lang}>
                          Traducir a: {lang}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleTranslateActiveSubtitle}
                      disabled={isTranslatingSubs}
                      className="flex-1 min-h-[40px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      {isTranslatingSubs ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Traduciendo pista completa...</span>
                        </>
                      ) : (
                        <>
                          <Languages className="w-4 h-4" />
                          <span>Traducir completo y activar flotante</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!showFloatingSubOverlay) {
                          setSubClockSeconds(
                            getCurrentSubtitleClockSec(activeSubTrack.cues[0]?.startSeconds || 0)
                          );
                          setSubClockRunning(livePlayerStatus !== 'paused');
                          setShowFloatingSubOverlay(true);
                        } else {
                          setShowFloatingSubOverlay(false);
                        }
                      }}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        showFloatingSubOverlay
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-200'
                      }`}
                    >
                      {showFloatingSubOverlay ? 'Ocultar Flotante' : 'Mostrar Flotante'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSubStyleEditor(prev => !prev)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                        showSubStyleEditor
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
                      }`}
                    >
                      <Palette className={`w-3.5 h-3.5 ${showSubStyleEditor ? 'text-slate-950' : 'text-amber-400'}`} />
                      <span>Estilo visual</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadActiveSrt}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400" />
                      <span>Descargar .SRT</span>
                    </button>
                  </div>

                  {showFloatingSubOverlay && (
                    <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1 font-mono tabular-nums">
                        <span className="text-slate-400 mr-1">Sincro:</span>
                        <button
                          type="button"
                          onClick={() => setSubOffsetSeconds(prev => Number((prev - 0.5).toFixed(1)))}
                          className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
                        >
                          -0.5s
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubOffsetSeconds(0)}
                          title="Restablecer sincronización a 0s"
                          className="px-1.5 py-1 text-amber-400 hover:underline"
                        >
                          {subOffsetSeconds >= 0 ? `+${subOffsetSeconds}s` : `${subOffsetSeconds}s`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubOffsetSeconds(prev => Number((prev + 0.5).toFixed(1)))}
                          className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300 hover:text-white"
                        >
                          +0.5s
                        </button>
                      </div>
                      <div className="flex items-center gap-1">
                        {(
                          [
                            { id: 'normal', label: 'A' },
                            { id: 'large', label: 'A+' },
                            { id: 'tv', label: 'TV' }
                          ] as const
                        ).map(sz => (
                          <button
                            key={sz.id}
                            type="button"
                            onClick={() => setSubFontSize(sz.id)}
                            className={`px-2 py-1 rounded text-xs font-semibold ${
                              subFontSize === sz.id
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-slate-900 text-slate-400 border border-slate-800'
                            }`}
                          >
                            {sz.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showSubStyleEditor && (
                    <div className="pt-3 border-t border-slate-800/80">
                      <SubtitleStyleEditor
                        value={activeSubStyle}
                        onChange={handleApplySubStyle}
                        compact
                      />
                    </div>
                  )}

                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Los subtítulos flotantes cambian al instante sin cortar ni recargar el video y también aparecen en pantalla completa. Si ves doble subtítulo, apaga <strong>CC</strong> dentro de El Sitio.
                  </p>
                </>
              ) : (
                <div className="flex flex-col gap-3">
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Elige cualquier versión de la lista para activarla al instante como <strong>subtítulo flotante</strong> sin reiniciar el video, o selecciona una pista en inglés para traducir la película o episodio completo a tu idioma.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowSubStyleEditor(prev => !prev)}
                    className={`w-fit min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                      showSubStyleEditor
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
                    }`}
                  >
                    <Palette className={`w-3.5 h-3.5 ${showSubStyleEditor ? 'text-slate-950' : 'text-amber-400'}`} />
                    <span>{showSubStyleEditor ? 'Ocultar editor visual' : 'Personalizar color, fondo y tamaño'}</span>
                  </button>
                  {showSubStyleEditor && (
                    <div className="pt-3 border-t border-slate-800/80">
                      <SubtitleStyleEditor
                        value={activeSubStyle}
                        onChange={handleApplySubStyle}
                        compact
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Fast Mirror Switcher Strip & Progress Synchronization Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left 7 Cols: Instant Domain Mirror Selector + Mode */}
          <div className="lg:col-span-7 bg-[#11141E] border border-slate-800/90 rounded-xl p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Espejos de El Sitio y Modo de Conexión
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    onChangeAdShield('firefox_native');
                    setIframeKey(prev => prev + 1);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    adShieldLevel === 'firefox_native'
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Directo (Recomendado)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeAdShield('strict');
                    setIframeKey(prev => prev + 1);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    adShieldLevel === 'strict' || adShieldLevel === 'proxy'
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Sandbox (Opcional)
                </button>
              </div>
            </div>

            {adShieldLevel === 'strict' || adShieldLevel === 'proxy' ? (
              <p className="text-[11px] text-amber-300/90 leading-relaxed">
                Modo Sandbox activo: bloquea ventanas emergentes pero muchos servidores de El Sitio
                no reproducen correctamente en este modo. Si falla o se pausa, usa «Directo
                (Recomendado)».
              </p>
            ) : (
              <p className="text-[11px] text-emerald-300/90 leading-relaxed">
                {isIosDevice
                  ? 'Modo Directo activo (100% compatible con El Sitio). En iPhone/iPad, abre La App en Brave (Escudos en Agresivo) o Safari + uBlock Origin Lite / AdGuard, ya que Firefox en iOS no bloquea anuncios.'
                  : 'Modo Directo activo (100% compatible con El Sitio en Web, Firefox y APK). Para bloquear anuncios en navegador Web, usa Firefox o Brave con bloqueador.'}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {mirrors.map(m => {
                const isSelected = m.domain === activeDomain;
                return (
                  <button
                    key={m.domain}
                    type="button"
                    onClick={() => {
                      setResumeStartAt(elapsedSeconds);
                      onChangeDomain(m.domain);
                      setIframeKey(prev => prev + 1);
                    }}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                        : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-slate-800'
                    }`}
                  >
                    <span>{m.domain}</span>
                    {m.latencyMs !== null && (
                      <span className={isSelected ? 'text-slate-900' : 'text-slate-400'}>
                        · {m.latencyMs}ms
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right 5 Cols: Multi-Device Progress Sync Controller */}
          <div className="lg:col-span-5 bg-[#11141E] border border-slate-800/90 rounded-xl p-4 sm:p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Progreso Sincronizado Multi-Dispositivo
                </h3>
              </div>
              {syncConfirmedToast && (
                <span className="text-xs text-emerald-400 flex items-center gap-1 font-medium">
                  <Check className="w-3.5 h-3.5" />
                  <span>Guardado</span>
                </span>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-300 font-mono tabular-nums">
              <span>{formatSecondsToTimestamp(elapsedSeconds)}</span>
              <span>{progressPercent}% visto</span>
            </div>

            <input
              type="range"
              min={0}
              max={durationSeconds}
              step={30}
              value={elapsedSeconds}
              onChange={e => {
                const v = Number(e.target.value);
                setElapsedSeconds(v);
                setSubClockSeconds(v);
              }}
              onMouseUp={() => {
                persistCurrentProgress();
                sendVidSrcCommand(`seek${Math.floor(elapsedSeconds)}`);
              }}
              onTouchEnd={() => {
                persistCurrentProgress();
                sendVidSrcCommand(`seek${Math.floor(elapsedSeconds)}`);
              }}
              aria-label="Ajustar minuto de reproducción"
              className="w-full accent-amber-500 cursor-pointer h-2 bg-slate-800 rounded-lg"
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = Math.min(durationSeconds, elapsedSeconds + 900);
                  setElapsedSeconds(next);
                  setSubClockSeconds(next);
                  persistCurrentProgress(next);
                  sendVidSrcCommand(`seek${Math.floor(next)}`);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 transition-colors"
              >
                +15 min
              </button>
              <button
                type="button"
                onClick={() => persistCurrentProgress()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors ml-auto"
              >
                Guardar Progreso
              </button>
            </div>
          </div>
        </div>

        {/* Live Paginated Similar & Recommended Titles right inside the Player */}
        {onSelectSimilarMedia && (
          <SimilarTitlesSection
            item={item}
            catalog={catalog}
            sagas={sagas}
            variant="player"
            onSelectMedia={nextItem => {
              persistCurrentProgress();
              onSelectSimilarMedia(nextItem);
            }}
            onPlayMedia={
              onPlaySimilarMedia
                ? nextItem => {
                    persistCurrentProgress();
                    onPlaySimilarMedia(nextItem);
                  }
                : undefined
            }
            onOpenQuickActions={onOpenQuickActions}
            onRegisterCatalogItems={onRegisterCatalogItems}
          />
        )}
      </div>
    </div>
  );
};
