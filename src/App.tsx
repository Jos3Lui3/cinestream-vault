import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Calendar,
  Cast,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Compass,
  Dices,
  Download,
  Flame,
  Info,
  Layers,
  Link2,
  Loader2,
  Lock,
  LockOpen,
  MoreVertical,
  Play,
  Scale,
  Search,
  Settings,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Tv,
  User,
  X
} from 'lucide-react';
import {
  ALL_GENRES,
  extractImdbIdFromInput,
  HERO_MEDIA_IMAGE,
  IMDB_GENRE_ES_TO_EN,
  INITIAL_IMDB_CATALOG,
  MediaItem,
  normalizeImdbGenreLabel,
  POPULAR_STREAMING_SERVICES,
  StreamingPlatformId
} from './data/imdbCatalog';
import {
  AdShieldMode,
  CustomList,
  DomainMirror,
  TvCastQueueItem,
  UserVaultAccount,
  WatchProgressEntry
} from '../server';
import { MediaPoster } from './components/MediaPoster';
import { CinemaPlayerModal } from './components/CinemaPlayerModal';
import { ImdbResolverModal } from './components/ImdbResolverModal';
import { SettingsHubView, SettingsSubTab } from './components/SettingsHubView';
import { CustomListsView } from './components/CustomListsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { MediaDetailModal } from './components/MediaDetailModal';
import { LegalDisclaimerModal } from './components/LegalDisclaimerModal';
import { SportsHubView } from './components/SportsHubView';
import { AnimeHubView } from './components/AnimeHubView';
import { DramasHubView } from './components/DramasHubView';
import { LongPressCard } from './components/LongPressCard';
import { MediaQuickActionsSheet } from './components/MediaQuickActionsSheet';
import { PersonProfileModal, PersonRoleHint } from './components/PersonProfileModal';
import { ProfileLockModal } from './components/ProfileLockModal';
import { PaginatedSwimlaneRow } from './components/PaginatedSwimlaneRow';
import { ActiveHomeCategory, CategoryCatalogView } from './components/CategoryCatalogView';
import { SagasHubView } from './components/SagasHubView';
import { TvNavigationRail, TvNavSection } from './components/TvNavigationRail';
import { TvQrDisplayModal, TvQrPhoneApproveModal } from './components/TvQrAuthModal';
import { ClearLogoTitle } from './components/ClearLogoTitle';
import { useNativeAppUpdater } from './components/ApkAutoUpdateCard';
import { WhatToWatchModal } from './components/WhatToWatchModal';
import type { TraktPullResult } from './components/TraktConnectCard';
import type { NextEpisodePayload } from '../server/mediaExtrasRouter';
import {
  countSagaEntries,
  getSagaAverageRating,
  loadCustomSagas,
  mergeAllSagas,
  MovieSaga,
  saveCustomSagas
} from './data/movieSagas';
import { useTvDpadNavigation } from './hooks/useTvDpadNavigation';
import {
  createKidSafeDefaultLists,
  hashProfilePin,
  isItemAllowedInKidsMode,
  loadProfilesStore,
  LocalUserProfile,
  PROFILE_AVATAR_STYLES,
  ProfilesStoreState,
  saveProfilesStore
} from './utils/profiles';
import {
  clearWatchHistory,
  loadWatchHistory,
  recordWatchHistoryItem,
  removeWatchHistoryItems,
  saveWatchHistory,
  WatchHistoryItem
} from './utils/watchHistory';
import {
  decryptVaultPayload,
  deriveVaultAuthProof,
  EncryptedVaultPayload,
  encryptVaultPayload,
  SyncedSportsSource
} from './utils/e2eeVault';
import {
  normalizeSubtitleAppearance,
  readStoredUiPreferences,
  saveStoredUiPreferences,
  SubtitleAppearance,
  UI_STRINGS,
  UserUiPreferences
} from './utils/i18n';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  isInsideNativeAndroidApk,
  pendingRedirectResultPromise,
  signInWithGoogle,
  signOutUser
} from './firebase';
import { CloudUserSummary } from './components/DeviceSyncView';
import {
  clearCloudKnownCache,
  clearWatchHistoryCloud,
  clearWatchProgressCloud,
  deleteCustomListCloud,
  deleteCustomSagaCloud,
  deleteWatchHistoryCloud,
  deleteWatchProgressCloud,
  ensureParentUserVault,
  subscribeUserCloudVault,
  syncProfilesToCloud,
  syncSportsSourcesToCloud,
  updateUserVaultPrefs,
  upsertCustomListCloud,
  upsertCustomSagaCloud,
  upsertWatchedSeriesCloud,
  upsertWatchHistoryCloud,
  upsertWatchProgressCloud
} from './utils/cloudSync';

type NavTab = 'explore' | 'trending' | 'anime' | 'dramas' | 'sports' | 'lists' | 'settings';

const LOCAL_STORAGE_KEY = 'cinestream_vault_local_v2';
const SPORTS_SOURCES_STORAGE_KEY = 'cinestream_custom_sports_sources_v2';
const ANIME_EXTERNAL_DOMAIN_KEY = 'cinestream_anime_external_domain_v1';

function readLocalSportsSources(): SyncedSportsSource[] {
  try {
    const raw = localStorage.getItem(SPORTS_SOURCES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage error
  }
  return [];
}

function readLocalAnimeDomain(): string {
  try {
    const raw = localStorage.getItem(ANIME_EXTERNAL_DOMAIN_KEY);
    if (raw && /^https?:\/\//i.test(raw)) return raw;
  } catch {
    // Ignore storage error
  }
  return 'https://animeav1.com';
}

function mergeWatchProgressMaps(
  localMap: Record<string, WatchProgressEntry>,
  remoteMap: Record<string, WatchProgressEntry>
): Record<string, WatchProgressEntry> {
  const merged: Record<string, WatchProgressEntry> = { ...localMap };
  for (const [id, remoteEntry] of Object.entries(remoteMap || {})) {
    const localEntry = merged[id];
    if (!localEntry) {
      merged[id] = remoteEntry;
    } else {
      const remoteTs = new Date(remoteEntry.updatedAt || 0).getTime();
      const localTs = new Date(localEntry.updatedAt || 0).getTime();
      if (remoteTs >= localTs) {
        merged[id] = remoteEntry;
      }
    }
  }
  return merged;
}

const BUILTIN_CATALOG_IDS = new Set(INITIAL_IMDB_CATALOG.map(item => item.imdbId));

function isCachedMediaItem(val: unknown): val is MediaItem {
  if (!val || typeof val !== 'object') return false;
  const candidate = val as Partial<MediaItem>;
  return (
    typeof candidate.imdbId === 'string' &&
    candidate.imdbId.trim().length > 0 &&
    typeof candidate.title === 'string' &&
    candidate.title.trim().length > 0 &&
    (candidate.type === 'movie' || candidate.type === 'series')
  );
}

function extractValidCachedMedia(cache?: Record<string, unknown>): Record<string, MediaItem> {
  const result: Record<string, MediaItem> = {};
  if (!cache || typeof cache !== 'object') return result;
  for (const [id, raw] of Object.entries(cache)) {
    if (isCachedMediaItem(raw)) {
      result[raw.imdbId || id] = {
        ...raw,
        genres: Array.isArray(raw.genres) && raw.genres.length > 0 ? raw.genres : ['Cine IMDb'],
        year: raw.year || '2024',
        imdbRating: raw.imdbRating || '8.0',
        runtime: raw.runtime || (raw.type === 'series' ? '45m / ep' : '2h 00m'),
        synopsis: raw.synopsis || '',
        cast: raw.cast || 'IMDb',
        accentTone: raw.accentTone || 'amber'
      };
    }
  }
  return result;
}

function buildCatalogFromCache(cache?: Record<string, unknown>): MediaItem[] {
  const cachedMap = extractValidCachedMedia(cache);
  const merged: MediaItem[] = [];
  const seen = new Set<string>();

  for (const item of Object.values(cachedMap)) {
    if (!BUILTIN_CATALOG_IDS.has(item.imdbId) && !seen.has(item.imdbId)) {
      seen.add(item.imdbId);
      merged.push(item);
    }
  }
  for (const item of INITIAL_IMDB_CATALOG) {
    if (!seen.has(item.imdbId)) {
      seen.add(item.imdbId);
      merged.push(cachedMap[item.imdbId] ? { ...item, ...cachedMap[item.imdbId] } : item);
    }
  }
  return merged;
}

function sanitizeCustomLists(
  lists: CustomList[],
  knownIds: Set<string>
): CustomList[] {
  return lists.map(list => {
    const seen = new Set<string>();
    const validIds: string[] = [];
    for (const id of list.itemIds || []) {
      if (knownIds.has(id) && !seen.has(id)) {
        seen.add(id);
        validIds.push(id);
      }
    }
    return validIds.length === (list.itemIds || []).length
      ? list
      : { ...list, itemIds: validIds };
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('explore');
  const [listsInitialSection, setListsInitialSection] = useState<'continue' | 'calendar' | 'history' | 'stats'>('continue');
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>('general');
  const [uiPrefs, setUiPrefs] = useState<UserUiPreferences>(() => readStoredUiPreferences());
  const uiPrefsRef = useRef<UserUiPreferences>(uiPrefs);
  const t = UI_STRINGS[uiPrefs.uiLanguage];
  const {
    supportsInAppUpdater,
    updateState: apkUpdateState,
    installNow: installApkUpdateNow
  } = useNativeAppUpdater(true);
  const [dismissedUpdateBanner, setDismissedUpdateBanner] = useState(false);

  const openSettingsSection = useCallback((section: SettingsSubTab = 'general') => {
    setSettingsSubTab(section);
    setActiveTab('settings');
  }, []);

  const openCalendarSection = useCallback(() => {
    setListsInitialSection('calendar');
    setActiveTab('lists');
  }, []);

  const [catalog, setCatalog] = useState<MediaItem[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<UserVaultAccount>;
        return buildCatalogFromCache(parsed?.customMediaCache);
      }
    } catch {
      // Ignore storage error
    }
    return INITIAL_IMDB_CATALOG;
  });
  const [heroIndex, setHeroIndex] = useState<number>(0);
  const [liveHeroItems, setLiveHeroItems] = useState<MediaItem[]>([]);
  const [selectedServiceFilter, setSelectedServiceFilter] =
    useState<StreamingPlatformId>('all');

  // Mirrors & Auto-Update state
  const [mirrors, setMirrors] = useState<DomainMirror[]>([
    {
      domain: 'vidsrc.sh',
      urlTemplateMovie: 'https://vidsrc.sh/embed/movie/{imdbId}',
      urlTemplateSeries: 'https://vidsrc.sh/embed/tv/{imdbId}/{season}/{episode}',
      status: 'online',
      latencyMs: 68,
      lastCheckedAt: new Date().toISOString(),
      isPrimary: true,
      notes: 'Oficial Live · El Sitio principal (vidsrc-domains.me)'
    },
    {
      domain: 'vidsrc2.ru',
      urlTemplateMovie: 'https://vidsrc2.ru/embed/movie/{imdbId}',
      urlTemplateSeries: 'https://vidsrc2.ru/embed/tv/{imdbId}/{season}/{episode}',
      status: 'online',
      latencyMs: 82,
      lastCheckedAt: new Date().toISOString(),
      isPrimary: false,
      notes: 'Oficial Live · Espejo oficial verificado (vidsrc-domains.me)'
    },
    {
      domain: 'vidsrc.ir',
      urlTemplateMovie: 'https://vidsrc.ir/embed/movie/{imdbId}',
      urlTemplateSeries: 'https://vidsrc.ir/embed/tv/{imdbId}/{season}/{episode}',
      status: 'online',
      latencyMs: 88,
      lastCheckedAt: new Date().toISOString(),
      isPrimary: false,
      notes: 'Oficial Live · Espejo oficial verificado (vidsrc-domains.me)'
    },
    {
      domain: 'vidsrc.cc',
      urlTemplateMovie: 'https://vidsrc.cc/v2/embed/movie/{imdbId}',
      urlTemplateSeries: 'https://vidsrc.cc/v2/embed/tv/{imdbId}/{season}/{episode}',
      status: 'online',
      latencyMs: 105,
      lastCheckedAt: new Date().toISOString(),
      isPrimary: false,
      notes: 'Respaldo independiente v2 (útil si El Sitio está en mantenimiento)'
    },
    {
      domain: 'vidsrc.icu',
      urlTemplateMovie: 'https://vidsrc.icu/embed/movie/{imdbId}',
      urlTemplateSeries: 'https://vidsrc.icu/embed/tv/{imdbId}/{season}/{episode}',
      status: 'online',
      latencyMs: 112,
      lastCheckedAt: new Date().toISOString(),
      isPrimary: false,
      notes: 'Respaldo independiente alternativo'
    }
  ]);
  const [activeDomain, setActiveDomain] = useState<string>('vidsrc.sh');
  const officialActiveDomainRef = useRef<string>('vidsrc.sh');
  const retiredDomainsRef = useRef<Set<string>>(
    new Set([
      'vidsrc.xyz',
      'vidsrc.me',
      'vidsrc.to',
      'vidsrc.in',
      'vidsrc.net',
      'vidsrc.pm',
      'vidsrc.vc',
      'vidsrc.mn'
    ])
  );
  const resolveSafeActiveDomain = useCallback(
    (candidate?: string | null, fallback?: string): string => {
      const clean = (candidate || '').trim().toLowerCase();
      if (clean && !retiredDomainsRef.current.has(clean)) {
        return clean;
      }
      const cleanFallback = (fallback || '').trim().toLowerCase();
      if (cleanFallback && !retiredDomainsRef.current.has(cleanFallback)) {
        return cleanFallback;
      }
      return officialActiveDomainRef.current || 'vidsrc.sh';
    },
    []
  );
  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState<boolean>(true);
  const [lastGlobalProbeAt, setLastGlobalProbeAt] = useState<string>(new Date().toISOString());

  // User Vault Account & Multi-Device state
  const [account, setAccount] = useState<UserVaultAccount>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as UserVaultAccount;
        if (parsed && parsed.accountKey) {
          const validCache = extractValidCachedMedia(parsed.customMediaCache);
          const knownIds = new Set<string>([
            ...BUILTIN_CATALOG_IDS,
            ...Object.keys(validCache)
          ]);
          const perDeviceShieldKey = 'cinestream_ad_shield_override_v1';
          const explicitDeviceShield = localStorage.getItem(perDeviceShieldKey) as AdShieldMode | null;
          const effectiveShield: AdShieldMode =
            explicitDeviceShield === 'strict' || explicitDeviceShield === 'firefox_native'
              ? explicitDeviceShield
              : 'firefox_native';
          return {
            ...parsed,
            adShieldLevel: effectiveShield,
            customMediaCache: validCache,
            customLists: sanitizeCustomLists(parsed.customLists || [], knownIds)
          };
        }
      }
    } catch {
      // Ignore storage parse error
    }
    const defaultShieldForBrowser: AdShieldMode = 'firefox_native';
    return {
      accountKey: 'personal-cinema',
      displayName: 'Mi Cine Personal',
      pinCode: '',
      pairingCode: '749204',
      activeDomain: 'vidsrc.sh',
      autoSwitchDomain: true,
      adShieldLevel: defaultShieldForBrowser,
      watchProgress: {
        tt15239678: {
          imdbId: 'tt15239678',
          title: 'Dune: Parte Dos',
          type: 'movie',
          progressPercent: 64,
          elapsedSeconds: 6374,
          durationSeconds: 9960,
          updatedAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
          deviceLabel: 'Amazon Fire TV Stick 4K',
          year: '2024',
          imdbRating: '8.5'
        },
        tt11198330: {
          imdbId: 'tt11198330',
          title: 'La Casa del Dragón',
          type: 'series',
          season: 2,
          episode: 4,
          episodeTitle: 'El Dragón Rojo y el Dorado',
          progressPercent: 82,
          elapsedSeconds: 2952,
          durationSeconds: 3600,
          updatedAt: new Date(Date.now() - 1000 * 60 * 180).toISOString(),
          deviceLabel: 'Firefox Android (Anti-Ad)',
          year: '2022–',
          imdbRating: '8.4'
        },
        tt1856101: {
          imdbId: 'tt1856101',
          title: 'Blade Runner 2049',
          type: 'movie',
          progressPercent: 38,
          elapsedSeconds: 3739,
          durationSeconds: 9840,
          updatedAt: new Date(Date.now() - 1000 * 60 * 720).toISOString(),
          deviceLabel: 'Amazon Fire TV Stick 4K',
          year: '2017',
          imdbRating: '8.0'
        }
      },
      customLists: [
        {
          id: 'list-favs',
          name: 'Favoritos IMDb',
          description: 'Películas y series imprescindibles para ver en pantalla grande',
          iconName: 'star',
          itemIds: ['tt15239678', 'tt0816692', 'tt11198330', 'tt1856101'],
          updatedAt: new Date().toISOString()
        },
        {
          id: 'list-firetv',
          name: 'Fin de Semana en Fire Stick',
          description: 'Seleccionadas para maratón nocturno en la TV de la sala',
          iconName: 'tv',
          itemIds: ['tt2788316', 'tt0903747', 'tt13443470'],
          updatedAt: new Date().toISOString()
        },
        {
          id: 'list-android',
          name: 'Firefox Android en Movimiento',
          description: 'Episodios ágiles y thrillers para continuar desde el móvil',
          iconName: 'smartphone',
          itemIds: ['tt11280740', 'tt7366338', 'tt0468569'],
          updatedAt: new Date().toISOString()
        }
      ],
      customMediaCache: {},
      devices: [
        {
          id: 'dev-firestick-main',
          name: 'Fire TV Stick 4K Max (Sala)',
          platform: 'Fire Stick TV',
          lastSyncAt: new Date(Date.now() - 1000 * 60 * 15).toISOString()
        },
        {
          id: 'dev-android-phone',
          name: 'Firefox Android (Anti-Ad)',
          platform: 'Android',
          lastSyncAt: new Date(Date.now() - 1000 * 60 * 5).toISOString()
        },
        {
          id: 'dev-web-browser',
          name: 'Firefox Desktop Principal',
          platform: 'Web Desktop',
          lastSyncAt: new Date().toISOString()
        }
      ],
      updatedAt: new Date().toISOString()
    };
  });

  const detectHardwareFireTv = (): boolean => {
    if (typeof window !== 'undefined') {
      if (window.CineStreamNative?.isFireTv?.()) return true;
      if (window.__CINESTREAM_NATIVE_ANDROID__?.isFireTv) return true;
    }
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
    return ua.includes('aft') || ua.includes('firetv') || ua.includes('silk');
  };

  const [isHardwareFireTv, setIsHardwareFireTv] = useState<boolean>(() => detectHardwareFireTv());
  const [currentPlatform, setCurrentPlatform] = useState<
    'Fire Stick TV' | 'Android' | 'Web Desktop'
  >(() => {
    if (detectHardwareFireTv()) {
      return 'Fire Stick TV';
    }
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('android')) {
      return 'Android';
    }
    return 'Web Desktop';
  });
  const [currentDeviceName, setCurrentDeviceName] = useState<string>(() => {
    if (detectHardwareFireTv()) {
      return 'Fire TV Stick 4K Max (Sala)';
    }
    const ua = navigator.userAgent.toLowerCase();
    if (ua.includes('android')) {
      return 'Firefox Android (Anti-Ad)';
    }
    return 'Firefox Desktop Principal';
  });
  const [isTvMode, setIsTvMode] = useState<boolean>(() => detectHardwareFireTv());

  // Catalog Filters for Trending Explorer Tab (with progressive "Cargar más" pagination)
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series'>('all');
  const [selectedGenre, setSelectedGenre] = useState<string>('Todos');
  const [liveGenreItems, setLiveGenreItems] = useState<MediaItem[]>([]);
  const [liveGenreNextOffset, setLiveGenreNextOffset] = useState<number>(0);
  const [liveGenreHasMore, setLiveGenreHasMore] = useState<boolean>(false);
  const [isLoadingGenreItems, setIsLoadingGenreItems] = useState<boolean>(false);
  const [isLoadingMoreGenreItems, setIsLoadingMoreGenreItems] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'trending' | 'rating' | 'year'>('trending');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [quickImdbInput, setQuickImdbInput] = useState<string>('');
  const [isQuickResolving, setIsQuickResolving] = useState<boolean>(false);
  const heroManualPauseUntilRef = useRef<number>(0);

  // Active Modals: Detail Sheet (IMDb Info + Reviews) & Video Player
  const [selectedDetailItem, setSelectedDetailItem] = useState<MediaItem | null>(null);
  const [activePlayerItem, setActivePlayerItem] = useState<{
    item: MediaItem;
    season?: number;
    episode?: number;
    startFromZero?: boolean;
  } | null>(null);
  const activePlayerOpenRef = useRef<boolean>(false);
  activePlayerOpenRef.current = Boolean(activePlayerItem);
  const savedPrePlayerScrollYRef = useRef<number>(0);

  useEffect(() => {
    if (activePlayerItem) {
      savedPrePlayerScrollYRef.current = window.scrollY || document.documentElement.scrollTop || 0;
      return;
    }
    if (savedPrePlayerScrollYRef.current > 0) {
      const targetY = savedPrePlayerScrollYRef.current;
      window.requestAnimationFrame(() => {
        window.scrollTo(0, targetY);
      });
    }
  }, [activePlayerItem]);
  const [isImdbModalOpen, setIsImdbModalOpen] = useState<boolean>(false);
  const [isRouletteOpen, setIsRouletteOpen] = useState<boolean>(false);
  const [isLegalModalOpen, setIsLegalModalOpen] = useState<boolean>(false);
  const [nextEpisodeMap, setNextEpisodeMap] = useState<Record<string, NextEpisodePayload>>({});
  const [isTvQrModalOpen, setIsTvQrModalOpen] = useState<boolean>(false);
  const [phoneTvLinkCode, setPhoneTvLinkCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const code = new URLSearchParams(window.location.search).get('tvLink')?.trim().toUpperCase();
      return code && /^[A-Z0-9]{4,10}$/.test(code) ? code : null;
    } catch {
      return null;
    }
  });
  const [quickActionsItem, setQuickActionsItem] = useState<MediaItem | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<{
    name: string;
    role: PersonRoleHint;
  } | null>(null);

  // Local Profiles & PIN Lock State (Shared Fire Stick / Living Room TV)
  const [profilesStore, setProfilesStore] = useState<ProfilesStoreState>(() =>
    loadProfilesStore({
      displayName: account.displayName,
      watchProgress: account.watchProgress || {},
      watchedEpisodes: account.watchedEpisodes || {},
      customLists: account.customLists || []
    })
  );
  const activeProfile =
    profilesStore.profiles.find(p => p.id === profilesStore.activeProfileId) ||
    profilesStore.profiles[0];
  const [pendingUnlockProfileId, setPendingUnlockProfileId] = useState<string | null>(() => {
    const initial =
      profilesStore.profiles.find(p => p.id === profilesStore.activeProfileId) ||
      profilesStore.profiles[0];
    return initial?.pinHash ? initial.id : null;
  });
  const [isInitialProfileLock, setIsInitialProfileLock] = useState<boolean>(() => {
    const initial =
      profilesStore.profiles.find(p => p.id === profilesStore.activeProfileId) ||
      profilesStore.profiles[0];
    return Boolean(initial?.pinHash);
  });

  useEffect(() => {
    saveProfilesStore(profilesStore);
  }, [profilesStore]);

  // Persistent per-profile Watch History (independent of Continue Watching & Custom Lists, synced to Firebase Cloud)
  const [watchHistory, setWatchHistory] = useState<WatchHistoryItem[]>(() =>
    loadWatchHistory(profilesStore.activeProfileId)
  );
  const watchHistoryRef = useRef<WatchHistoryItem[]>(watchHistory);
  const activeProfileIdRef = useRef<string>(profilesStore.activeProfileId);

  // Batch fetch live Next Episode countdowns (TVmaze + AniList) for series in Continuar Viendo
  const activeContinueSeriesKey = useMemo(() => {
    const entries = Object.values(account.watchProgress || {})
      .filter(e => e.type === 'series' && /^tt\d{6,10}$/i.test(e.imdbId))
      .slice(0, 10);
    return entries.map(e => `${e.imdbId}:${e.title}`).join('|');
  }, [account.watchProgress]);

  useEffect(() => {
    if (!activeContinueSeriesKey) return;
    const entries = Object.values(account.watchProgress || {})
      .filter(e => e.type === 'series' && /^tt\d{6,10}$/i.test(e.imdbId))
      .slice(0, 10);
    if (entries.length === 0) return;
    let cancelled = false;
    const items = entries.map(e => {
      const catMatch = catalog.find(c => c.imdbId === e.imdbId);
      const isAnime = Boolean(
        catMatch?.genres?.some(g => /anime|animaci|animation/i.test(g))
      );
      return { imdbId: e.imdbId, title: e.title, isAnime };
    });
    fetch('/api/series/next-episodes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items })
    })
      .then(res => (res.ok ? res.json() : null))
      .then((data: { items?: Record<string, NextEpisodePayload> } | null) => {
        if (!cancelled && data?.items) {
          setNextEpisodeMap(prev => ({ ...prev, ...data.items }));
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      cancelled = true;
    };
  }, [activeContinueSeriesKey]);
  const recentlyDeletedHistoryIdsRef = useRef<Map<string, number>>(new Map());
  const prevCloudHistoryIdsRef = useRef<Set<string>>(new Set());
  const hasAppliedFirstCloudHistoryRef = useRef<boolean>(false);

  useEffect(() => {
    watchHistoryRef.current = watchHistory;
  }, [watchHistory]);

  useEffect(() => {
    activeProfileIdRef.current = profilesStore.activeProfileId;
    setWatchHistory(loadWatchHistory(profilesStore.activeProfileId));
  }, [profilesStore.activeProfileId]);

  useEffect(() => {
    const refreshHistory = () => {
      setWatchHistory(loadWatchHistory(profilesStore.activeProfileId));
    };
    window.addEventListener('cinestream:remote-vault-applied', refreshHistory);
    return () => {
      window.removeEventListener('cinestream:remote-vault-applied', refreshHistory);
    };
  }, [profilesStore.activeProfileId]);

  // Record only played movies/series into permanent History (+ real-time Cloud Sync)
  // Opening a detail card for browsing/reading no longer pollutes History.
  useEffect(() => {
    if (!activePlayerItem?.item?.imdbId) return;
    recentlyDeletedHistoryIdsRef.current.delete(activePlayerItem.item.imdbId);
    const next = recordWatchHistoryItem(
      profilesStore.activeProfileId,
      activePlayerItem.item,
      activePlayerItem.season,
      activePlayerItem.episode
    );
    setWatchHistory(next);
    const uid = cloudUserRef.current?.uid;
    if (uid && cloudUserRef.current?.emailVerified && next[0]) {
      void upsertWatchHistoryCloud(uid, next[0])
        .then(() => {
          if (!activePlayerOpenRef.current) {
            setLastCloudSyncAt(new Date().toISOString());
          }
        })
        .catch(() => {});
    }
  }, [activePlayerItem, profilesStore.activeProfileId]);

  const handleRemoveFromHistory = useCallback(
    (imdbIds: string[]) => {
      const nowMs = Date.now();
      for (const id of imdbIds) {
        recentlyDeletedHistoryIdsRef.current.set(id, nowMs);
        prevCloudHistoryIdsRef.current.delete(id);
      }
      setWatchHistory(removeWatchHistoryItems(profilesStore.activeProfileId, imdbIds));
      const uid = cloudUserRef.current?.uid;
      if (uid && cloudUserRef.current?.emailVerified) {
        void deleteWatchHistoryCloud(uid, imdbIds)
          .then(() => setLastCloudSyncAt(new Date().toISOString()))
          .catch(() => {});
      }
    },
    [profilesStore.activeProfileId]
  );

  const handleClearHistory = useCallback(() => {
    const nowMs = Date.now();
    for (const item of watchHistoryRef.current) {
      recentlyDeletedHistoryIdsRef.current.set(item.imdbId, nowMs);
    }
    prevCloudHistoryIdsRef.current.clear();
    setWatchHistory(clearWatchHistory(profilesStore.activeProfileId));
    const uid = cloudUserRef.current?.uid;
    if (uid && cloudUserRef.current?.emailVerified) {
      void clearWatchHistoryCloud(uid)
        .then(() => setLastCloudSyncAt(new Date().toISOString()))
        .catch(() => {});
    }
  }, [profilesStore.activeProfileId]);

  // Keep active profile snapshot synced whenever account lists/progress/watchedEpisodes change
  useEffect(() => {
    setProfilesStore(prev => {
      const target = prev.profiles.find(p => p.id === prev.activeProfileId);
      if (!target) return prev;
      return {
        ...prev,
        profiles: prev.profiles.map(p =>
          p.id === prev.activeProfileId
            ? {
                ...p,
                watchProgress: account.watchProgress || {},
                watchedEpisodes: account.watchedEpisodes || {},
                customLists: account.customLists || []
              }
            : p
        )
      };
    });
  }, [account.watchProgress, account.watchedEpisodes, account.customLists]);

  // Global Fire Stick / TV D-Pad Spatial Navigation + Back Button handler
  const [activeHomeCategory, setActiveHomeCategory] = useState<ActiveHomeCategory | null>(null);
  const [activeSagasView, setActiveSagasView] = useState<{
    open: boolean;
    initialSagaId?: string | null;
  }>({ open: false, initialSagaId: null });
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  // Real-Time Firebase Cloud Sync State (Auth + Firestore)
  const [cloudUser, setCloudUser] = useState<CloudUserSummary | null>(null);
  const cloudUserRef = useRef<CloudUserSummary | null>(null);
  const [isAuthReady, setIsAuthReady] = useState<boolean>(false);
  const [isCloudVaultReady, setIsCloudVaultReady] = useState<boolean>(false);
  const [isCloudSyncing, setIsCloudSyncing] = useState<boolean>(false);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const isApplyingCloudSnapshotRef = useRef<boolean>(false);
  const prevCloudListIdsRef = useRef<Set<string>>(new Set());
  const prevCloudWatchIdsRef = useRef<Set<string>>(new Set());
  const hasAppliedFirstCloudWatchRef = useRef<boolean>(false);
  const recentlyDeletedWatchIdsRef = useRef<Map<string, number>>(new Map());

  const [customSagas, setCustomSagas] = useState<MovieSaga[]>(() => loadCustomSagas());
  const customSagasRef = useRef<MovieSaga[]>(customSagas);
  useEffect(() => {
    customSagasRef.current = customSagas;
  }, [customSagas]);

  const allSagas = useMemo(() => mergeAllSagas(customSagas), [customSagas]);

  const handleAddCustomSaga = useCallback((newSaga: MovieSaga) => {
    setCustomSagas(prev => {
      const next = [newSaga, ...prev.filter(s => s.id !== newSaga.id)];
      saveCustomSagas(next);
      return next;
    });
    const uid = cloudUserRef.current?.uid;
    if (uid && cloudUserRef.current?.emailVerified) {
      void upsertCustomSagaCloud(uid, newSaga)
        .then(() => setLastCloudSyncAt(new Date().toISOString()))
        .catch(() => {});
    }
  }, []);

  const handleRemoveCustomSaga = useCallback((sagaId: string) => {
    setCustomSagas(prev => {
      const next = prev.filter(s => s.id !== sagaId);
      saveCustomSagas(next);
      return next;
    });
    const uid = cloudUserRef.current?.uid;
    if (uid && cloudUserRef.current?.emailVerified) {
      void deleteCustomSagaCloud(uid, sagaId)
        .then(() => setLastCloudSyncAt(new Date().toISOString()))
        .catch(() => {});
    }
  }, []);

  const pushAllStateToFirebase = useCallback(
    async (
      uid: string,
      acc: UserVaultAccount,
      opts?: { includeCollections?: boolean }
    ): Promise<string | null> => {
      try {
        setIsCloudSyncing(true);
        const deviceNames = Array.from(
          new Set([deviceNameRef.current, ...(acc.devices || []).map(d => d.name)])
        ).slice(0, 15);
        await updateUserVaultPrefs(uid, {
          displayName: acc.displayName,
          activeDomain: acc.activeDomain,
          autoSwitchDomain: acc.autoSwitchDomain,
          adShieldLevel: acc.adShieldLevel,
          animeExternalDomain: readLocalAnimeDomain(),
          uiPrefs: uiPrefsRef.current,
          activeProfileId: profilesStore.activeProfileId,
          tvCastQueue: acc.tvCastQueue ?? null,
          deviceNames
        });

        const includeCollections = opts?.includeCollections ?? true;
        if (includeCollections) {
          const progressEntries = Object.values(acc.watchProgress || {}).slice(0, 80);
          const nextWatchIds = new Set<string>(progressEntries.map(e => e.imdbId));
          await Promise.all(progressEntries.map(entry => upsertWatchProgressCloud(uid, entry)));
          for (const oldWatchId of Array.from(prevCloudWatchIdsRef.current)) {
            if (!nextWatchIds.has(oldWatchId)) {
              await deleteWatchProgressCloud(uid, oldWatchId);
            }
          }
          prevCloudWatchIdsRef.current = nextWatchIds;

          const nextListIds = new Set<string>();
          for (const list of acc.customLists || []) {
            nextListIds.add(list.id);
            await upsertCustomListCloud(uid, list);
          }
          for (const oldId of Array.from(prevCloudListIdsRef.current)) {
            if (!nextListIds.has(oldId)) {
              await deleteCustomListCloud(uid, oldId);
            }
          }
          prevCloudListIdsRef.current = nextListIds;

          const watchedEntries = Object.entries(acc.watchedEpisodes || {}).slice(0, 80);
          await Promise.all(
            watchedEntries.map(([imdbId, eps]) => upsertWatchedSeriesCloud(uid, imdbId, eps))
          );

          await Promise.all(
            customSagasRef.current.slice(0, 40).map(saga => upsertCustomSagaCloud(uid, saga))
          );

          await syncSportsSourcesToCloud(uid, readLocalSportsSources());
          await syncProfilesToCloud(uid, profilesStore.profiles);

          const historyEntries = watchHistoryRef.current.slice(0, 120);
          await Promise.all(historyEntries.map(entry => upsertWatchHistoryCloud(uid, entry)));
        }

        setLastCloudSyncAt(new Date().toISOString());
        setCloudError(null);
        return null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error sincronizando en la nube.';
        setCloudError(
          /quota exceeded/i.test(msg)
            ? 'Se alcanzó el límite diario gratuito de Firestore; se restablecerá mañana.'
            : 'No se pudo completar la sincronización en la nube. Tus cambios siguen guardados localmente.'
        );
        return 'No se pudo completar la sincronización en la nube.';
      } finally {
        setIsCloudSyncing(false);
      }
    },
    [profilesStore.activeProfileId, profilesStore.profiles]
  );

  // Firebase Auth listener + Real-time Firestore onSnapshot Subscriptions
  useEffect(() => {
    let unsubCloud: (() => void) | null = null;
    let cancelled = false;

    void pendingRedirectResultPromise.then(({ error }) => {
      if (cancelled || !error) return;
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code || '')
          : '';
      setCloudError(
        `No se pudo completar el inicio de sesión con Google${code ? ` (${code})` : ''}. Inténtalo de nuevo.`
      );
    });

    const unsubAuth = onAuthStateChanged(auth, async fbUser => {
      if (unsubCloud) {
        unsubCloud();
        unsubCloud = null;
      }

      if (!fbUser) {
        clearCloudKnownCache();
        prevCloudWatchIdsRef.current.clear();
        hasAppliedFirstCloudWatchRef.current = false;
        recentlyDeletedWatchIdsRef.current.clear();
        prevCloudHistoryIdsRef.current.clear();
        hasAppliedFirstCloudHistoryRef.current = false;
        recentlyDeletedHistoryIdsRef.current.clear();
        setCloudUser(null);
        cloudUserRef.current = null;
        setIsCloudVaultReady(false);
        setIsAuthReady(true);
        return;
      }

      const summary: CloudUserSummary = {
        uid: fbUser.uid,
        displayName: fbUser.displayName,
        email: fbUser.email,
        photoURL: fbUser.photoURL,
        emailVerified: Boolean(fbUser.emailVerified)
      };
      setCloudUser(summary);
      cloudUserRef.current = summary;
      setIsAuthReady(true);

      if (!fbUser.emailVerified) {
        setCloudError('Tu correo de Google debe estar verificado para sincronizar en la nube.');
        return;
      }

      setIsCloudSyncing(true);
      setCloudError(null);
      try {
        const existingVault = await ensureParentUserVault(fbUser.uid, {
          displayName: fbUser.displayName || accountRef.current.displayName,
          activeDomain: accountRef.current.activeDomain,
          autoSwitchDomain: accountRef.current.autoSwitchDomain,
          adShieldLevel: accountRef.current.adShieldLevel,
          animeExternalDomain: readLocalAnimeDomain(),
          uiPrefs: uiPrefsRef.current,
          activeProfileId: profilesStore.activeProfileId,
          tvCastQueue: accountRef.current.tvCastQueue ?? null,
          deviceName: deviceNameRef.current
        });
        if (cancelled) return;

        // First-time vault creation: seed current local data up to Firestore
        if (!existingVault) {
          await pushAllStateToFirebase(fbUser.uid, accountRef.current, {
            includeCollections: true
          });
          if (cancelled) return;
        }
        setIsCloudVaultReady(true);

        // Attach real-time onSnapshot listeners across all 7 collections
        unsubCloud = subscribeUserCloudVault(fbUser.uid, {
          onVaultChanged: vault => {
            isApplyingCloudSnapshotRef.current = true;
            try {
              const buildNextAccount = (prev: UserVaultAccount): UserVaultAccount => {
                const nextCast: TvCastQueueItem | null =
                  vault.tvCastType && vault.tvCastType !== 'none' && vault.tvCastImdbId
                    ? {
                        imdbId: vault.tvCastImdbId,
                        title: vault.tvCastTitle || 'Título',
                        type: vault.tvCastType,
                        season: vault.tvCastSeason || undefined,
                        episode: vault.tvCastEpisode || undefined,
                        sentAt: new Date().toISOString(),
                        sentFromDevice: vault.tvCastSentBy || 'Otro dispositivo'
                      }
                    : null;
                const safeSyncedDomain = resolveSafeActiveDomain(
                  vault.activeDomain,
                  prev.activeDomain
                );
                return {
                  ...prev,
                  displayName: vault.displayName || prev.displayName,
                  activeDomain: safeSyncedDomain,
                  autoSwitchDomain:
                    typeof vault.autoSwitchDomain === 'boolean'
                      ? vault.autoSwitchDomain
                      : prev.autoSwitchDomain,
                  // Keep adShieldLevel per-device so Desktop Firefox doesn't disable Chrome's popup blocker
                  adShieldLevel: prev.adShieldLevel,
                  tvCastQueue: nextCast
                };
              };

              if (activePlayerOpenRef.current) {
                accountRef.current = buildNextAccount(accountRef.current);
              } else {
                let resolvedNextDomain = '';
                setAccount(prev => {
                  const next = buildNextAccount(prev);
                  accountRef.current = next;
                  resolvedNextDomain = next.activeDomain;
                  return next;
                });
                if (resolvedNextDomain) {
                  setActiveDomain(resolvedNextDomain);
                } else if (vault.activeDomain) {
                  setActiveDomain(resolveSafeActiveDomain(vault.activeDomain));
                }
                if (vault.animeExternalDomain && /^https?:\/\//i.test(vault.animeExternalDomain)) {
                  try {
                    localStorage.setItem(ANIME_EXTERNAL_DOMAIN_KEY, vault.animeExternalDomain);
                    setLocalAnimeDomain(vault.animeExternalDomain);
                    window.dispatchEvent(new CustomEvent('cinestream:remote-vault-applied'));
                  } catch {
                    // Ignore storage error
                  }
                }
                const nextFontSize = vault.subtitleFontSize || uiPrefsRef.current.subtitleFontSize;
                const nextPrefs: UserUiPreferences = {
                  uiLanguage: vault.uiLanguage || uiPrefsRef.current.uiLanguage,
                  subtitleLanguage: vault.subtitleLanguage || uiPrefsRef.current.subtitleLanguage,
                  subtitleDsLang: vault.subtitleDsLang || uiPrefsRef.current.subtitleDsLang,
                  subtitleFontSize: nextFontSize,
                  subtitleStyle: normalizeSubtitleAppearance(
                    { ...uiPrefsRef.current.subtitleStyle, fontSize: nextFontSize },
                    nextFontSize
                  )
                };
                setUiPrefs(nextPrefs);
                uiPrefsRef.current = nextPrefs;
                saveStoredUiPreferences(nextPrefs);
              }
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onWatchProgressChanged: remoteMap => {
            isApplyingCloudSnapshotRef.current = true;
            try {
              const nowMs = Date.now();
              for (const [delId, deletedAt] of Array.from(
                recentlyDeletedWatchIdsRef.current.entries()
              )) {
                if (nowMs - deletedAt > 15000) {
                  recentlyDeletedWatchIdsRef.current.delete(delId);
                }
              }

              const filteredRemote: Record<string, WatchProgressEntry> = {};
              for (const [id, entry] of Object.entries(remoteMap)) {
                if (!recentlyDeletedWatchIdsRef.current.has(id)) {
                  filteredRemote[id] = entry;
                }
              }

              const isFirstSnapshotForExistingVault =
                Boolean(existingVault) && !hasAppliedFirstCloudWatchRef.current;
              hasAppliedFirstCloudWatchRef.current = true;

              const mergeAccountProgress = (prev: UserVaultAccount): UserVaultAccount => {
                if (isFirstSnapshotForExistingVault) {
                  return { ...prev, watchProgress: filteredRemote };
                }
                const base: Record<string, WatchProgressEntry> = { ...(prev.watchProgress || {}) };
                for (const oldCloudId of Array.from(prevCloudWatchIdsRef.current)) {
                  if (!filteredRemote[oldCloudId]) {
                    delete base[oldCloudId];
                  }
                }
                for (const delId of Array.from(recentlyDeletedWatchIdsRef.current.keys())) {
                  delete base[delId];
                }
                const nextProgress = mergeWatchProgressMaps(base, filteredRemote);
                return { ...prev, watchProgress: nextProgress };
              };

              if (activePlayerOpenRef.current) {
                // Keep accountRef in sync silently without re-rendering the 4,700-line App tree mid-video
                accountRef.current = mergeAccountProgress(accountRef.current);
              } else {
                setAccount(prev => {
                  const next = mergeAccountProgress(prev);
                  accountRef.current = next;
                  return next;
                });
              }
              prevCloudWatchIdsRef.current = new Set(Object.keys(filteredRemote));
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onCustomListsChanged: remoteLists => {
            if (remoteLists.length === 0) return;
            isApplyingCloudSnapshotRef.current = true;
            try {
              prevCloudListIdsRef.current = new Set(remoteLists.map(l => l.id));
              setAccount(prev => {
                const next = { ...prev, customLists: remoteLists };
                accountRef.current = next;
                return next;
              });
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onWatchedSeriesChanged: remoteWatched => {
            isApplyingCloudSnapshotRef.current = true;
            try {
              setAccount(prev => {
                const merged: Record<string, string[]> = { ...(prev.watchedEpisodes || {}) };
                for (const [id, eps] of Object.entries(remoteWatched)) {
                  merged[id] = Array.from(new Set([...(merged[id] || []), ...eps]));
                }
                const next = { ...prev, watchedEpisodes: merged };
                accountRef.current = next;
                return next;
              });
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onCustomSagasChanged: remoteSagas => {
            if (remoteSagas.length === 0) return;
            isApplyingCloudSnapshotRef.current = true;
            try {
              setCustomSagas(prev => {
                const map = new Map<string, MovieSaga>();
                for (const s of prev) map.set(s.id, s);
                for (const s of remoteSagas) map.set(s.id, s);
                const merged = Array.from(map.values());
                saveCustomSagas(merged);
                return merged;
              });
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onSportsSourcesChanged: remoteSources => {
            if (remoteSources.length === 0) return;
            isApplyingCloudSnapshotRef.current = true;
            try {
              localStorage.setItem(SPORTS_SOURCES_STORAGE_KEY, JSON.stringify(remoteSources));
              setLocalSportsCount(remoteSources.length);
              window.dispatchEvent(new CustomEvent('cinestream:remote-vault-applied'));
            } catch {
              // Ignore storage error
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onProfilesChanged: remoteProfiles => {
            if (remoteProfiles.length === 0) return;
            isApplyingCloudSnapshotRef.current = true;
            try {
              setProfilesStore(prev => {
                const existingMap = new Map(prev.profiles.map(p => [p.id, p]));
                const mergedProfiles: LocalUserProfile[] = remoteProfiles.map(rp => {
                  const local = existingMap.get(rp.id);
                  return {
                    id: rp.id,
                    name: rp.name,
                    avatarColor: rp.avatarColor,
                    isKidsMode: rp.isKidsMode,
                    pinHash: rp.pinHash,
                    watchProgress: local?.watchProgress || {},
                    watchedEpisodes: local?.watchedEpisodes || {},
                    customLists: local?.customLists || createKidSafeDefaultLists(),
                    createdAt: local?.createdAt || new Date().toISOString()
                  };
                });
                const hasActive = mergedProfiles.some(p => p.id === prev.activeProfileId);
                return {
                  activeProfileId: hasActive ? prev.activeProfileId : mergedProfiles[0].id,
                  profiles: mergedProfiles
                };
              });
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onWatchHistoryChanged: remoteHistory => {
            isApplyingCloudSnapshotRef.current = true;
            try {
              const nowMs = Date.now();
              for (const [delId, deletedAt] of Array.from(
                recentlyDeletedHistoryIdsRef.current.entries()
              )) {
                if (nowMs - deletedAt > 15000) {
                  recentlyDeletedHistoryIdsRef.current.delete(delId);
                }
              }

              const filteredRemote = remoteHistory.filter(
                entry => !recentlyDeletedHistoryIdsRef.current.has(entry.imdbId)
              );
              const remoteMap = new Map(filteredRemote.map(e => [e.imdbId, e]));
              const isFirst = !hasAppliedFirstCloudHistoryRef.current;
              hasAppliedFirstCloudHistoryRef.current = true;

              if (!activePlayerOpenRef.current) {
                setWatchHistory(prev => {
                  const mergedMap = new Map<string, WatchHistoryItem>();
                  if (!isFirst || filteredRemote.length === 0) {
                    for (const localItem of prev) {
                      if (
                        !prevCloudHistoryIdsRef.current.has(localItem.imdbId) &&
                        !recentlyDeletedHistoryIdsRef.current.has(localItem.imdbId)
                      ) {
                        mergedMap.set(localItem.imdbId, localItem);
                      }
                    }
                  }
                  for (const [id, remoteItem] of remoteMap.entries()) {
                    const existing = mergedMap.get(id);
                    if (
                      !existing ||
                      new Date(remoteItem.viewedAt).getTime() >=
                        new Date(existing.viewedAt).getTime()
                    ) {
                      mergedMap.set(id, remoteItem);
                    }
                  }
                  const next = Array.from(mergedMap.values())
                    .sort((a, b) => new Date(b.viewedAt).getTime() - new Date(a.viewedAt).getTime())
                    .slice(0, 250);
                  saveWatchHistory(activeProfileIdRef.current, next);
                  return next;
                });
              }
              prevCloudHistoryIdsRef.current = new Set(filteredRemote.map(e => e.imdbId));
            } finally {
              setTimeout(() => {
                isApplyingCloudSnapshotRef.current = false;
              }, 50);
            }
          },
          onSyncActivity: iso => {
            if (!activePlayerOpenRef.current) {
              setLastCloudSyncAt(iso);
            }
          }
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        setCloudError(
          /quota exceeded/i.test(msg)
            ? 'Se alcanzó el límite diario gratuito de Firestore; se restablecerá mañana.'
            : 'Error conectando con la sincronización en la nube.'
        );
      } finally {
        if (!cancelled) setIsCloudSyncing(false);
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      if (unsubCloud) unsubCloud();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-sync household profile edits to Firestore when signed in
  useEffect(() => {
    const uid = cloudUserRef.current?.uid;
    if (!uid || !cloudUserRef.current?.emailVerified || isApplyingCloudSnapshotRef.current) return;
    const timer = setTimeout(() => {
      void syncProfilesToCloud(uid, profilesStore.profiles)
        .then(() => setLastCloudSyncAt(new Date().toISOString()))
        .catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [profilesStore.profiles, profilesStore.activeProfileId]);

  const openSagasSection = useCallback((sagaId?: string | null) => {
    setActiveHomeCategory(null);
    setActiveSagasView({ open: true, initialSagaId: sagaId ?? null });
    setActiveTab('explore');
  }, []);

  const closePhoneTvLinkModal = useCallback(() => {
    setPhoneTvLinkCode(null);
    if (typeof window !== 'undefined' && window.location.search.includes('tvLink=')) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('tvLink');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } catch {
        // Ignore history error
      }
    }
  }, []);

  const handleTvBackAction = useCallback((): boolean => {
    if (phoneTvLinkCode) {
      closePhoneTvLinkModal();
      return true;
    }
    if (pendingConfirm) {
      setPendingConfirm(null);
      return true;
    }
    if (isTvQrModalOpen) {
      setIsTvQrModalOpen(false);
      return true;
    }
    if (pendingUnlockProfileId) {
      if (!isInitialProfileLock) {
        setPendingUnlockProfileId(null);
        return true;
      }
      return false;
    }
    if (quickActionsItem) {
      setQuickActionsItem(null);
      return true;
    }
    if (selectedPerson) {
      setSelectedPerson(null);
      return true;
    }
    if (activePlayerItem) {
      setActivePlayerItem(null);
      return true;
    }
    if (selectedDetailItem) {
      setSelectedDetailItem(null);
      return true;
    }
    if (isRouletteOpen) {
      setIsRouletteOpen(false);
      return true;
    }
    if (isImdbModalOpen) {
      setIsImdbModalOpen(false);
      return true;
    }
    if (isLegalModalOpen) {
      setIsLegalModalOpen(false);
      return true;
    }
    if (activeTab === 'explore' && activeSagasView.open) {
      setActiveSagasView({ open: false, initialSagaId: null });
      return true;
    }
    if (activeTab === 'explore' && activeHomeCategory) {
      setActiveHomeCategory(null);
      return true;
    }
    if (activeTab !== 'explore') {
      setActiveTab('explore');
      return true;
    }
    return false;
  }, [
    phoneTvLinkCode,
    closePhoneTvLinkModal,
    pendingConfirm,
    isTvQrModalOpen,
    pendingUnlockProfileId,
    isInitialProfileLock,
    quickActionsItem,
    selectedPerson,
    activePlayerItem,
    selectedDetailItem,
    isRouletteOpen,
    isImdbModalOpen,
    isLegalModalOpen,
    activeSagasView.open,
    activeHomeCategory,
    activeTab
  ]);

  const handleTvMenuAction = useCallback(
    (focusedEl: HTMLElement | null): boolean => {
      if (!focusedEl) return false;
      const imdbId = focusedEl.closest<HTMLElement>('[data-tv-imdb-id]')?.dataset.tvImdbId;
      if (!imdbId) return false;
      const fromCatalog = catalog.find(i => i.imdbId === imdbId);
      if (fromCatalog) {
        setQuickActionsItem(fromCatalog);
        return true;
      }
      const prog = accountRef.current.watchProgress?.[imdbId];
      if (prog) {
        setQuickActionsItem({
          imdbId: prog.imdbId,
          title: prog.title,
          type: prog.type,
          year: prog.year || '2024',
          imdbRating: prog.imdbRating || '8.2',
          genres: [prog.type === 'series' ? 'Serie TV' : 'Película'],
          runtime: prog.type === 'series' ? '48m / ep' : '2h 10m',
          synopsis: `Progreso guardado en ${prog.deviceLabel}.`,
          cast: 'Catálogo IMDb',
          posterUrl: prog.posterUrl,
          accentTone: 'amber'
        });
        return true;
      }
      return false;
    },
    [catalog]
  );

  useTvDpadNavigation({
    enabled: true,
    onBack: handleTvBackAction,
    onMenu: handleTvMenuAction
  });

  // Zero-Knowledge E2EE Session State (secret stays strictly in React memory, NEVER in storage)
  const [e2eeSecret, setE2eeSecret] = useState<string>('');
  const [e2eeVersion, setE2eeVersion] = useState<number>(0);
  const [lastE2eeSyncAt, setLastE2eeSyncAt] = useState<string | null>(null);
  const [localSportsCount, setLocalSportsCount] = useState<number>(
    () => readLocalSportsSources().length || 1
  );
  const [localAnimeDomain, setLocalAnimeDomain] = useState<string>(() => readLocalAnimeDomain());

  const accountRef = useRef<UserVaultAccount>(account);
  const e2eeSecretRef = useRef<string>(e2eeSecret);
  const e2eeVersionRef = useRef<number>(e2eeVersion);
  const deviceNameRef = useRef<string>(currentDeviceName);
  const platformRef = useRef<'Fire Stick TV' | 'Android' | 'Web Desktop'>(currentPlatform);

  useEffect(() => {
    accountRef.current = account;
  }, [account]);
  useEffect(() => {
    e2eeSecretRef.current = e2eeSecret;
  }, [e2eeSecret]);
  useEffect(() => {
    e2eeVersionRef.current = e2eeVersion;
  }, [e2eeVersion]);
  useEffect(() => {
    deviceNameRef.current = currentDeviceName;
    platformRef.current = currentPlatform;
  }, [currentDeviceName, currentPlatform]);
  useEffect(() => {
    uiPrefsRef.current = uiPrefs;
    saveStoredUiPreferences(uiPrefs);
    document.documentElement.lang = uiPrefs.uiLanguage;
  }, [uiPrefs]);

  // Auto-detect Native Android / Amazon Fire TV Stick APK bridge
  useEffect(() => {
    const applyNativeBridge = () => {
      const bridge = window.__CINESTREAM_NATIVE_ANDROID__;
      const isNative = Boolean(bridge?.isNativeApp || window.CineStreamNative?.isNativeApp?.());
      if (!isNative) return;
      const isFire = Boolean(bridge?.isFireTv || window.CineStreamNative?.isFireTv?.());
      if (isFire) {
        setIsHardwareFireTv(true);
        setIsTvMode(true);
        setCurrentPlatform('Fire Stick TV');
        setCurrentDeviceName('Fire TV Stick (APK Nativa)');
      } else {
        setCurrentPlatform('Android');
        setCurrentDeviceName('Android Móvil (APK Nativa)');
      }
    };
    applyNativeBridge();
    window.addEventListener('cinestream:native-bridge-ready', applyNativeBridge);
    return () => {
      window.removeEventListener('cinestream:native-bridge-ready', applyNativeBridge);
    };
  }, []);

  // Dynamically populate & periodically refresh the Home Hero Carousel with quality trending movies, new releases & series
  useEffect(() => {
    let active = true;
    const loadLiveHero = async () => {
      try {
        const [trendMoviesRes, newMoviesRes, trendSeriesRes, topMoviesRes] = await Promise.all([
          fetch(`/api/catalog/feed?category=social_trending_movies&platform=${encodeURIComponent(selectedServiceFilter)}&offset=0&limit=14`),
          fetch(`/api/catalog/feed?category=new_releases_movies&platform=${encodeURIComponent(selectedServiceFilter)}&offset=0&limit=14`),
          fetch(`/api/catalog/feed?category=social_trending_series&platform=${encodeURIComponent(selectedServiceFilter)}&offset=0&limit=12`),
          fetch(`/api/catalog/feed?category=popular_movies&platform=${encodeURIComponent(selectedServiceFilter)}&offset=0&limit=10`)
        ]);
        if (!active) return;

        const parseItems = async (res: Response): Promise<MediaItem[]> => {
          if (!res.ok) return [];
          const data = (await res.json()) as { items?: MediaItem[] };
          return Array.isArray(data.items) ? data.items : [];
        };

        const [tm, nm, ts, pm] = await Promise.all([
          parseItems(trendMoviesRes),
          parseItems(newMoviesRes),
          parseItems(trendSeriesRes),
          parseItems(topMoviesRes)
        ]);
        if (!active) return;

        const currentYear = new Date().getFullYear();
        const parseYear = (item: MediaItem): number => {
          const match = String(item.year || '').match(/\d{4}/);
          return match ? parseInt(match[0], 10) : 0;
        };
        const parseRating = (item: MediaItem): number => {
          const val = parseFloat(String(item.imdbRating || ''));
          return Number.isFinite(val) ? val : NaN;
        };

        // Strict Hero Banner Quality Gate:
        // - Must have artwork
        // - Recent releases (last 4 years): IMDb >= 6.8 (or unrated brand-new 2025/2026 release)
        // - Older titles (> 4 years): ONLY acclaimed classics with IMDb >= 7.8 (never old low-rated uploads)
        const isHeroWorthy = (item: MediaItem): boolean => {
          if (!item || !item.imdbId || (!item.backdropUrl && !item.posterUrl)) return false;
          const y = parseYear(item);
          const r = parseRating(item);
          if (y >= currentYear - 4) {
            if (Number.isFinite(r)) return r >= 6.8;
            return y >= currentYear - 1;
          }
          return Number.isFinite(r) && r >= 7.8;
        };

        const scoreHeroItem = (item: MediaItem): number => {
          const y = parseYear(item);
          const r = parseRating(item);
          let score = Number.isFinite(r) ? r * 10 : 72;
          if (y >= currentYear) score += 18;
          else if (y >= currentYear - 1) score += 12;
          else if (y >= currentYear - 3) score += 5;
          if (item.backdropUrl) score += 4;
          return score;
        };

        const filterAndRank = (list: MediaItem[]): MediaItem[] =>
          list.filter(isHeroWorthy).sort((a, b) => scoreHeroItem(b) - scoreHeroItem(a));

        const cleanTm = filterAndRank(tm);
        const cleanTs = filterAndRank(ts);
        const cleanNm = filterAndRank(nm);
        const cleanPm = filterAndRank(pm);

        // Interleave top trending movies, series, and verified new releases for a premium hero banner
        const combined: MediaItem[] = [];
        const seen = new Set<string>();
        const buckets = [cleanTm, cleanTs, cleanNm, cleanPm];
        const maxLen = Math.max(...buckets.map(b => b.length), 0);
        for (let i = 0; i < maxLen && combined.length < 14; i++) {
          for (const bucket of buckets) {
            const candidate = bucket[i];
            if (candidate && candidate.imdbId && !seen.has(candidate.imdbId)) {
              seen.add(candidate.imdbId);
              combined.push(candidate);
              if (combined.length >= 14) break;
            }
          }
        }
        if (combined.length > 0) {
          // Rotate starting offset by current 20-minute window so the welcome banner stays fresh on every visit
          const timeSlotOffset = Math.floor(Date.now() / (20 * 60 * 1000)) % combined.length;
          const rotated = [
            ...combined.slice(timeSlotOffset),
            ...combined.slice(0, timeSlotOffset)
          ].slice(0, 10);
          setLiveHeroItems(rotated);
          setHeroIndex(0);
        }
      } catch {
        // Keep fallback catalog silently
      }
    };
    void loadLiveHero();
    const refreshTimer = setInterval(() => {
      if (!activePlayerOpenRef.current) {
        void loadLiveHero();
      }
    }, 20 * 60 * 1000);
    return () => {
      active = false;
      clearInterval(refreshTimer);
    };
  }, [selectedServiceFilter]);

  const rawHeroPool = liveHeroItems.length > 0 ? liveHeroItems : catalog.slice(0, 8);
  const filteredHeroPool = activeProfile?.isKidsMode
    ? rawHeroPool.filter(item => isItemAllowedInKidsMode(item.genres, item.contentRating))
    : rawHeroPool;
  const heroItems = (filteredHeroPool.length > 0 ? filteredHeroPool : catalog.slice(0, 8)).slice(0, 10);
  const currentHeroItem = heroItems[heroIndex % Math.max(1, heroItems.length)] || catalog[0];

  const stepHeroSlide = useCallback(
    (delta: number) => {
      heroManualPauseUntilRef.current = Date.now() + 15000;
      setHeroIndex(prev => (prev + delta + heroItems.length) % Math.max(1, heroItems.length));
    },
    [heroItems.length]
  );

  // Auto-advance Hero Carousel every 8 seconds when on Explore tab and no modal is open (pauses after manual navigation)
  useEffect(() => {
    if (activeTab !== 'explore' || activePlayerItem || selectedDetailItem || isImdbModalOpen || isRouletteOpen) {
      return;
    }
    const timer = setInterval(() => {
      if (Date.now() < heroManualPauseUntilRef.current) return;
      setHeroIndex(prev => (prev + 1) % Math.max(1, heroItems.length));
    }, 8000);
    return () => clearInterval(timer);
  }, [activeTab, activePlayerItem, selectedDetailItem, isImdbModalOpen, isRouletteOpen, heroItems.length]);

  const resolveExplorerFeedCategory = useCallback((): string => {
    if (selectedGenre !== 'Todos') {
      const imdbGenreEn = IMDB_GENRE_ES_TO_EN[selectedGenre];
      if (imdbGenreEn) return `imdb_genre:${imdbGenreEn}`;
    }
    if (typeFilter === 'movie') return 'trending_movies';
    if (typeFilter === 'series') return 'trending_series';
    return 'top_imdb';
  }, [selectedGenre, typeFilter]);

  // Live official IMDb feed (progressive 24-item pages) for IMDb Top / Explorer tab across Todos + every official IMDb genre
  useEffect(() => {
    if (activeTab !== 'trending') {
      return;
    }
    const feedCategory = resolveExplorerFeedCategory();
    let cancelled = false;
    setIsLoadingGenreItems(true);
    setLiveGenreNextOffset(0);
    setLiveGenreHasMore(false);

    const loadInitialFeed = async () => {
      try {
        const res = await fetch(
          `/api/catalog/feed?category=${encodeURIComponent(feedCategory)}&offset=0&limit=24`
        );
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            items?: MediaItem[];
            nextOffset?: number;
            hasMore?: boolean;
          };
          const incoming = Array.isArray(data.items) ? data.items : [];
          setLiveGenreItems(incoming);
          setLiveGenreNextOffset(
            typeof data.nextOffset === 'number' ? data.nextOffset : incoming.length
          );
          setLiveGenreHasMore(Boolean(data.hasMore) && incoming.length > 0);
        }
      } catch {
        if (!cancelled) {
          setLiveGenreItems([]);
          setLiveGenreHasMore(false);
        }
      } finally {
        if (!cancelled) setIsLoadingGenreItems(false);
      }
    };
    void loadInitialFeed();
    return () => {
      cancelled = true;
    };
  }, [activeTab, resolveExplorerFeedCategory]);

  const handleLoadMoreExplorerItems = useCallback(async () => {
    if (isLoadingMoreGenreItems || !liveGenreHasMore) return;
    const feedCategory = resolveExplorerFeedCategory();
    setIsLoadingMoreGenreItems(true);
    try {
      const res = await fetch(
        `/api/catalog/feed?category=${encodeURIComponent(feedCategory)}&offset=${liveGenreNextOffset}&limit=24`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          items?: MediaItem[];
          nextOffset?: number;
          hasMore?: boolean;
        };
        const incoming = Array.isArray(data.items) ? data.items : [];
        if (incoming.length > 0) {
          setLiveGenreItems(prev => {
            const seen = new Set(prev.map(i => i.imdbId));
            const uniqueNew = incoming.filter(i => !seen.has(i.imdbId));
            return [...prev, ...uniqueNew];
          });
        }
        setLiveGenreNextOffset(
          typeof data.nextOffset === 'number'
            ? data.nextOffset
            : liveGenreNextOffset + incoming.length
        );
        setLiveGenreHasMore(Boolean(data.hasMore) && incoming.length > 0);
      } else {
        setLiveGenreHasMore(false);
      }
    } catch {
      // Allow manual retry
    } finally {
      setIsLoadingMoreGenreItems(false);
    }
  }, [isLoadingMoreGenreItems, liveGenreHasMore, liveGenreNextOffset, resolveExplorerFeedCategory]);

  useEffect(() => {
    try {
      // Strip pinCode so no secret ever touches localStorage
      const safeLocal = { ...account, pinCode: '' };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(safeLocal));
    } catch {
      // Ignore storage error
    }
  }, [account]);

  useEffect(() => {
    let cancelled = false;
    const syncOfficialDomains = async () => {
      try {
        const domainRes = await fetch('/api/domains/status');
        if (!domainRes.ok || cancelled) return;
        const domData = await domainRes.json();
        if (cancelled) return;
        if (Array.isArray(domData.retiredDomains)) {
          retiredDomainsRef.current = new Set(
            domData.retiredDomains
              .map((d: unknown) => String(d || '').trim().toLowerCase())
              .filter(Boolean)
          );
        }
        if (typeof domData.activeDomain === 'string' && domData.activeDomain.trim()) {
          officialActiveDomainRef.current = domData.activeDomain.trim().toLowerCase();
        }
        if (Array.isArray(domData.mirrors)) setMirrors(domData.mirrors);
        if (typeof domData.autoUpdateEnabled === 'boolean') {
          setAutoUpdateEnabled(domData.autoUpdateEnabled);
        }
        if (domData.lastGlobalProbeAt) setLastGlobalProbeAt(domData.lastGlobalProbeAt);

        // Auto-migrate activeDomain and saved account away from any domain marked dead/usenew in official directory
        const nextOfficial = officialActiveDomainRef.current;
        setActiveDomain(prev => {
          const cleanPrev = prev.trim().toLowerCase();
          if (!cleanPrev || retiredDomainsRef.current.has(cleanPrev)) {
            return nextOfficial;
          }
          return prev;
        });
        setAccount(prev => {
          const cleanSaved = (prev.activeDomain || '').trim().toLowerCase();
          if (!cleanSaved || retiredDomainsRef.current.has(cleanSaved)) {
            const migrated = { ...prev, activeDomain: nextOfficial };
            accountRef.current = migrated;
            return migrated;
          }
          return prev;
        });
      } catch {
        // Local fallback works seamlessly
      }
    };
    void syncOfficialDomains();
    const refreshTimer = window.setInterval(() => {
      void syncOfficialDomains();
    }, 30 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
    };
  }, []);

  // Push live official mirror hostnames to Native Android / Fire TV APK allowlist
  useEffect(() => {
    const pushAllowedDomains = () => {
      const bridge = window.CineStreamNative;
      if (!bridge?.setDynamicAllowedDomains) return;
      const hosts = Array.from(
        new Set(
          [activeDomain, ...mirrors.map(m => m.domain)]
            .map(d => String(d || '').trim().toLowerCase())
            .filter(Boolean)
        )
      );
      if (hosts.length > 0) {
        try {
          bridge.setDynamicAllowedDomains(JSON.stringify(hosts));
        } catch {
          // Ignore bridge serialization error
        }
      }
    };
    pushAllowedDomains();
    window.addEventListener('cinestream:native-bridge-ready', pushAllowedDomains);
    return () => {
      window.removeEventListener('cinestream:native-bridge-ready', pushAllowedDomains);
    };
  }, [activeDomain, mirrors]);

  // Push unified subtitle visual style to Native Android Mobile fullscreen & Fire TV ExoPlayer
  useEffect(() => {
    const pushStyle = () => {
      const bridge = window.CineStreamNative;
      if (!bridge?.setSubtitleStyle) return;
      try {
        bridge.setSubtitleStyle(JSON.stringify(uiPrefs.subtitleStyle));
      } catch {
        // Ignore bridge serialization error
      }
    };
    pushStyle();
    window.addEventListener('cinestream:native-bridge-ready', pushStyle);
    return () => {
      window.removeEventListener('cinestream:native-bridge-ready', pushStyle);
    };
  }, [uiPrefs.subtitleStyle]);

  // Ensure Native Android / Fire TV APK automatically uses Sin Sandbox mode unless user explicitly chose otherwise
  useEffect(() => {
    const applyNativeApkShieldDefault = () => {
      if (!isInsideNativeAndroidApk()) return;
      try {
        const explicit = localStorage.getItem('cinestream_ad_shield_override_v1');
        if (explicit === 'strict' || explicit === 'proxy' || explicit === 'firefox_native') {
          return;
        }
      } catch {
        // Ignore storage error
      }
      setAccount(prev => {
        if (prev.adShieldLevel === 'firefox_native') return prev;
        const next: UserVaultAccount = { ...prev, adShieldLevel: 'firefox_native' };
        accountRef.current = next;
        return next;
      });
    };
    applyNativeApkShieldDefault();
    window.addEventListener('cinestream:native-bridge-ready', applyNativeApkShieldDefault);
    return () =>
      window.removeEventListener('cinestream:native-bridge-ready', applyNativeApkShieldDefault);
  }, []);

  const touchDeviceInList = useCallback(
    (
      devices: UserVaultAccount['devices'],
      devName: string,
      devPlatform: 'Fire Stick TV' | 'Android' | 'Web Desktop'
    ) => {
      const now = new Date().toISOString();
      const exists = devices.some(d => d.name === devName);
      if (exists) {
        return devices.map(d =>
          d.name === devName ? { ...d, platform: devPlatform, lastSyncAt: now } : d
        );
      }
      return [
        { id: `dev-${Date.now()}`, name: devName, platform: devPlatform, lastSyncAt: now },
        ...devices
      ].slice(0, 12);
    },
    []
  );

  const pushAccountSync = useCallback(
    async (
      updated: UserVaultAccount,
      secretOverride?: string,
      devNameOverride?: string,
      platformOverride?: 'Fire Stick TV' | 'Android' | 'Web Desktop'
    ): Promise<string | null> => {
      const nextDevices = touchDeviceInList(
        updated.devices,
        devNameOverride || deviceNameRef.current,
        platformOverride || platformRef.current
      );
      const stampedAccount: UserVaultAccount = {
        ...updated,
        pinCode: '',
        devices: nextDevices,
        updatedAt: new Date().toISOString()
      };
      setAccount(stampedAccount);
      accountRef.current = stampedAccount;

      // Real-time Firebase Firestore cloud sync whenever signed in with Google
      if (
        cloudUserRef.current?.uid &&
        cloudUserRef.current.emailVerified &&
        !isApplyingCloudSnapshotRef.current
      ) {
        void pushAllStateToFirebase(cloudUserRef.current.uid, stampedAccount, {
          includeCollections: true
        });
      }

      const activeSecret = secretOverride ?? e2eeSecretRef.current;
      if (!activeSecret) {
        // E2EE locked: stays local or synced via Firebase Cloud
        return null;
      }

      try {
        const sportsSources = readLocalSportsSources();
        const animeExternalDomain = readLocalAnimeDomain();
        setLocalSportsCount(sportsSources.length || 1);
        setLocalAnimeDomain(animeExternalDomain);

        const payload: EncryptedVaultPayload = {
          displayName: stampedAccount.displayName,
          activeDomain: stampedAccount.activeDomain,
          autoSwitchDomain: stampedAccount.autoSwitchDomain,
          adShieldLevel: stampedAccount.adShieldLevel,
          watchProgress: stampedAccount.watchProgress,
          watchedEpisodes: stampedAccount.watchedEpisodes || {},
          tvCastQueue: stampedAccount.tvCastQueue ?? null,
          customLists: stampedAccount.customLists,
          customMediaCache: stampedAccount.customMediaCache || {},
          devices: stampedAccount.devices,
          sportsSources,
          animeExternalDomain,
          uiLanguage: uiPrefsRef.current.uiLanguage,
          subtitleLanguage: uiPrefsRef.current.subtitleLanguage,
          subtitleDsLang: uiPrefsRef.current.subtitleDsLang,
          subtitleFontSize: uiPrefsRef.current.subtitleFontSize,
          subtitleStyle: uiPrefsRef.current.subtitleStyle,
          updatedAt: stampedAccount.updatedAt
        };

        const vaultId = stampedAccount.accountKey
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '-');
        const [envelope, authProof] = await Promise.all([
          encryptVaultPayload(payload, activeSecret),
          deriveVaultAuthProof(vaultId, activeSecret)
        ]);

        const res = await fetch(`/api/vault/e2ee/${encodeURIComponent(vaultId)}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Vault-Auth': authProof
          },
          body: JSON.stringify({
            ...envelope,
            desiredPairingCode: stampedAccount.pairingCode
          })
        });

        const data = await res.json();
        if (!res.ok) {
          return data.error || 'No se pudo sincronizar la bóveda cifrada.';
        }

        if (typeof data.version === 'number') {
          setE2eeVersion(data.version);
          e2eeVersionRef.current = data.version;
        }
        if (data.updatedAt) {
          setLastE2eeSyncAt(data.updatedAt);
        }
        if (data.pairingCode && data.pairingCode !== stampedAccount.pairingCode) {
          setAccount(prev => ({ ...prev, pairingCode: data.pairingCode }));
        }
        return null;
      } catch {
        return 'Error de red: tus datos quedaron guardados localmente en este dispositivo.';
      }
    },
    [touchDeviceInList]
  );

  const applyDecryptedRemotePayload = useCallback(
    (vaultId: string, pairingCode: string | undefined, remote: EncryptedVaultPayload) => {
      const current = accountRef.current;
      const mergedProgress = mergeWatchProgressMaps(current.watchProgress, remote.watchProgress);

      const mergedDevicesMap = new Map<string, UserVaultAccount['devices'][number]>();
      for (const dev of [...(remote.devices || []), ...(current.devices || [])]) {
        const prev = mergedDevicesMap.get(dev.name);
        if (!prev || new Date(dev.lastSyncAt).getTime() > new Date(prev.lastSyncAt).getTime()) {
          mergedDevicesMap.set(dev.name, dev);
        }
      }

      const mergedMediaCache: Record<string, MediaItem> = {
        ...extractValidCachedMedia(current.customMediaCache),
        ...extractValidCachedMedia(remote.customMediaCache)
      };
      const knownIds = new Set<string>([
        ...BUILTIN_CATALOG_IDS,
        ...Object.keys(mergedMediaCache)
      ]);
      const rawLists =
        Array.isArray(remote.customLists) && remote.customLists.length > 0
          ? remote.customLists
          : current.customLists;
      const sanitizedLists = sanitizeCustomLists(rawLists, knownIds);

      // Union-merge watched episodes across devices so nothing is lost
      const mergedWatchedEpisodes: Record<string, string[]> = {
        ...(current.watchedEpisodes || {})
      };
      for (const [imdbId, remoteEps] of Object.entries(remote.watchedEpisodes || {})) {
        const unionSet = new Set([...(mergedWatchedEpisodes[imdbId] || []), ...(remoteEps || [])]);
        mergedWatchedEpisodes[imdbId] = Array.from(unionSet);
      }

      const safeRemoteDomain = resolveSafeActiveDomain(remote.activeDomain, current.activeDomain);
      const nextAccount: UserVaultAccount = {
        ...current,
        accountKey: vaultId,
        displayName: remote.displayName || current.displayName,
        pinCode: '',
        pairingCode: pairingCode || current.pairingCode,
        activeDomain: safeRemoteDomain,
        autoSwitchDomain:
          typeof remote.autoSwitchDomain === 'boolean'
            ? remote.autoSwitchDomain
            : current.autoSwitchDomain,
        // Keep adShieldLevel per-device so Desktop Firefox doesn't disable Chrome's popup blocker
        adShieldLevel: current.adShieldLevel,
        watchProgress: mergedProgress,
        watchedEpisodes: mergedWatchedEpisodes,
        tvCastQueue:
          remote.tvCastQueue !== undefined ? remote.tvCastQueue : current.tvCastQueue ?? null,
        customLists: sanitizedLists,
        customMediaCache: mergedMediaCache,
        devices: Array.from(mergedDevicesMap.values()),
        updatedAt: remote.updatedAt || new Date().toISOString()
      };

      setCatalog(buildCatalogFromCache(mergedMediaCache));
      setAccount(nextAccount);
      accountRef.current = nextAccount;
      if (nextAccount.activeDomain) {
        setActiveDomain(nextAccount.activeDomain);
      }

      // Apply synced Sports sources, AnimeAV1 domain & UI/Subtitle preferences locally
      try {
        if (Array.isArray(remote.sportsSources) && remote.sportsSources.length > 0) {
          localStorage.setItem(SPORTS_SOURCES_STORAGE_KEY, JSON.stringify(remote.sportsSources));
          setLocalSportsCount(remote.sportsSources.length);
        }
        if (remote.animeExternalDomain && /^https?:\/\//i.test(remote.animeExternalDomain)) {
          localStorage.setItem(ANIME_EXTERNAL_DOMAIN_KEY, remote.animeExternalDomain);
          setLocalAnimeDomain(remote.animeExternalDomain);
        }
        if (
          remote.uiLanguage ||
          remote.subtitleLanguage ||
          remote.subtitleFontSize ||
          remote.subtitleStyle
        ) {
          const nextStyle = normalizeSubtitleAppearance(
            remote.subtitleStyle || uiPrefsRef.current.subtitleStyle,
            remote.subtitleFontSize || uiPrefsRef.current.subtitleFontSize
          );
          const nextPrefs: UserUiPreferences = {
            uiLanguage:
              remote.uiLanguage === 'en' || remote.uiLanguage === 'pt' || remote.uiLanguage === 'es'
                ? remote.uiLanguage
                : uiPrefsRef.current.uiLanguage,
            subtitleLanguage: remote.subtitleLanguage || uiPrefsRef.current.subtitleLanguage,
            subtitleDsLang: remote.subtitleDsLang || uiPrefsRef.current.subtitleDsLang,
            subtitleFontSize: nextStyle.fontSize,
            subtitleStyle: nextStyle
          };
          setUiPrefs(nextPrefs);
          uiPrefsRef.current = nextPrefs;
          saveStoredUiPreferences(nextPrefs);
        }
        window.dispatchEvent(new CustomEvent('cinestream:remote-vault-applied'));
      } catch {
        // Ignore storage error
      }

      return nextAccount;
    },
    []
  );

  const pullEncryptedVaultIfNewer = useCallback(async () => {
    const activeSecret = e2eeSecretRef.current;
    if (!activeSecret) return;
    const vaultId = accountRef.current.accountKey
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    if (!vaultId) return;

    try {
      const res = await fetch(`/api/vault/e2ee/${encodeURIComponent(vaultId)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (!data.exists || typeof data.version !== 'number') return;
      if (data.version <= e2eeVersionRef.current) return;

      const decrypted = await decryptVaultPayload(
        { salt: data.salt, iv: data.iv, ciphertext: data.ciphertext },
        activeSecret
      );
      applyDecryptedRemotePayload(vaultId, data.pairingCode, decrypted);
      setE2eeVersion(data.version);
      e2eeVersionRef.current = data.version;
      if (data.updatedAt) setLastE2eeSyncAt(data.updatedAt);
    } catch {
      // Silent background poll retry on next tick
    }
  }, [applyDecryptedRemotePayload]);

  // Automatic background cross-device E2EE sync (poll + window focus + local sports/anime updates)
  useEffect(() => {
    const handleLocalModuleUpdated = () => {
      const localSports = readLocalSportsSources();
      setLocalSportsCount(localSports.length || 1);
      setLocalAnimeDomain(readLocalAnimeDomain());
      if (
        cloudUserRef.current?.uid &&
        cloudUserRef.current.emailVerified &&
        !isApplyingCloudSnapshotRef.current
      ) {
        const uid = cloudUserRef.current.uid;
        void syncSportsSourcesToCloud(uid, localSports)
          .then(() =>
            pushAllStateToFirebase(uid, accountRef.current, { includeCollections: false })
          )
          .catch(() => {});
      }
      if (e2eeSecretRef.current) {
        void pushAccountSync(accountRef.current);
      }
    };
    window.addEventListener('cinestream:local-vault-updated', handleLocalModuleUpdated);
    return () =>
      window.removeEventListener('cinestream:local-vault-updated', handleLocalModuleUpdated);
  }, [pushAccountSync, pushAllStateToFirebase]);

  useEffect(() => {
    if (!e2eeSecret) return;
    const pollTimer = setInterval(() => {
      if (!activePlayerOpenRef.current) {
        void pullEncryptedVaultIfNewer();
      }
    }, 20000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !activePlayerOpenRef.current) {
        void pullEncryptedVaultIfNewer();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [e2eeSecret, pullEncryptedVaultIfNewer]);

  const handleUnlockOrPairE2ee = async (params: {
    vaultId?: string;
    displayName?: string;
    secret: string;
    pairingCode?: string;
  }): Promise<string | null> => {
    try {
      let targetVaultId = (params.vaultId || accountRef.current.accountKey)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-');

      if (params.pairingCode) {
        const lookupRes = await fetch(
          `/api/vault/e2ee/lookup/${encodeURIComponent(params.pairingCode.trim())}`
        );
        const lookupData = await lookupRes.json();
        if (!lookupRes.ok || !lookupData.vaultId) {
          return lookupData.error || 'Código TV no encontrado.';
        }
        targetVaultId = lookupData.vaultId;
      }

      if (targetVaultId.length < 3) {
        return 'El ID de bóveda debe tener al menos 3 caracteres.';
      }

      const fetchRes = await fetch(`/api/vault/e2ee/${encodeURIComponent(targetVaultId)}`);
      const fetchData = await fetchRes.json();
      if (!fetchRes.ok) {
        return fetchData.error || 'No se pudo consultar la bóveda cifrada.';
      }

      if (fetchData.exists) {
        let decrypted: EncryptedVaultPayload;
        try {
          decrypted = await decryptVaultPayload(
            { salt: fetchData.salt, iv: fetchData.iv, ciphertext: fetchData.ciphertext },
            params.secret
          );
        } catch {
          return 'Clave/PIN incorrecto: no fue posible descifrar esta bóveda localmente.';
        }

        const mergedAccount = applyDecryptedRemotePayload(
          targetVaultId,
          fetchData.pairingCode,
          decrypted
        );
        if (params.displayName?.trim()) {
          mergedAccount.displayName = params.displayName.trim();
        }
        setE2eeSecret(params.secret);
        e2eeSecretRef.current = params.secret;
        setE2eeVersion(fetchData.version || 1);
        e2eeVersionRef.current = fetchData.version || 1;
        setLastE2eeSyncAt(fetchData.updatedAt || new Date().toISOString());

        // Push merged state + register this device in the encrypted vault
        return await pushAccountSync(mergedAccount, params.secret);
      }

      // Vault doesn't exist yet on server: create blind encrypted vault now
      const nextAccount: UserVaultAccount = {
        ...accountRef.current,
        accountKey: targetVaultId,
        displayName: params.displayName?.trim() || accountRef.current.displayName,
        pinCode: ''
      };
      const pushErr = await pushAccountSync(nextAccount, params.secret);
      if (pushErr) return pushErr;

      setE2eeSecret(params.secret);
      e2eeSecretRef.current = params.secret;
      return null;
    } catch {
      return 'No se pudo conectar con el servicio de sincronización cifrada.';
    }
  };

  const lastWatchCloudWriteMsRef = useRef<number>(0);

  const handleSaveWatchProgress = (
    entry: WatchProgressEntry,
    options?: { immediate?: boolean }
  ) => {
    const now = Date.now();
    const isImmediate = options?.immediate ?? false;
    const current = accountRef.current;
    const nextAccount: UserVaultAccount = {
      ...current,
      watchProgress: {
        ...current.watchProgress,
        [entry.imdbId]: entry
      },
      updatedAt: new Date().toISOString()
    };
    accountRef.current = nextAccount;

    // Avoid re-rendering the entire 4,600-line App tree while a video is actively playing;
    // commit React UI state immediately on pause/seek/close so "Continuar Viendo" stays exact.
    if (isImmediate) {
      setAccount(nextAccount);
    }

    // Lightweight single-document Firebase sync (1 doc instead of 250+ collection docs!)
    const shouldWriteCloud = isImmediate || now - lastWatchCloudWriteMsRef.current >= 25_000;
    if (shouldWriteCloud) {
      lastWatchCloudWriteMsRef.current = now;
      if (isImmediate) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({ ...nextAccount, pinCode: '' }));
        } catch {
          // Ignore storage quota errors
        }
      }
      const uid = cloudUserRef.current?.uid;
      if (uid && cloudUserRef.current?.emailVerified && !isApplyingCloudSnapshotRef.current) {
        prevCloudWatchIdsRef.current.add(entry.imdbId);
        void upsertWatchProgressCloud(uid, entry).catch(() => {});
      }
    }
  };

  const handleSelectDomain = async (domain: string) => {
    setActiveDomain(domain);
    setMirrors(prev => prev.map(m => ({ ...m, isPrimary: m.domain === domain })));
    const current = accountRef.current;
    const nextAccount: UserVaultAccount = {
      ...current,
      activeDomain: domain,
      updatedAt: new Date().toISOString()
    };
    pushAccountSync(nextAccount);
    try {
      await fetch('/api/domains/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain })
      });
    } catch {
      // Ignore
    }
  };

  const handleToggleAutoUpdate = async (enabled: boolean) => {
    setAutoUpdateEnabled(enabled);
    const current = accountRef.current;
    const nextAccount: UserVaultAccount = {
      ...current,
      autoSwitchDomain: enabled,
      updatedAt: new Date().toISOString()
    };
    pushAccountSync(nextAccount);
    try {
      await fetch('/api/domains/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoUpdateEnabled: enabled })
      });
    } catch {
      // Ignore
    }
  };

  const handleProbeAllDomains = async () => {
    try {
      const res = await fetch('/api/domains/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoPromote: true })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.mirrors)) setMirrors(data.mirrors);
        if (data.activeDomain) setActiveDomain(data.activeDomain);
        if (data.lastGlobalProbeAt) setLastGlobalProbeAt(data.lastGlobalProbeAt);
      }
    } catch {
      const currentIdx = mirrors.findIndex(m => m.domain === activeDomain);
      const nextMirror = mirrors[(currentIdx + 1) % mirrors.length];
      if (nextMirror) {
        await handleSelectDomain(nextMirror.domain);
      }
    }
  };

  const handleAddCustomDomain = async (domain: string, notes: string, setAsActive: boolean) => {
    try {
      const res = await fetch('/api/domains/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, notes, setAsActive })
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.mirrors)) setMirrors(data.mirrors);
        if (data.activeDomain) setActiveDomain(data.activeDomain);
      }
    } catch {
      // Ignore
    }
  };

  const handleChangeAdShield = (level: AdShieldMode) => {
    try {
      localStorage.setItem('cinestream_ad_shield_override_v1', level);
    } catch {
      // Ignore storage error
    }
    const current = accountRef.current;
    const nextAccount: UserVaultAccount = {
      ...current,
      adShieldLevel: level,
      updatedAt: new Date().toISOString()
    };
    pushAccountSync(nextAccount);
  };

  const handleAddMediaToCatalog = (newItem: MediaItem) => {
    setCatalog(prev => {
      const exists = prev.some(i => i.imdbId === newItem.imdbId);
      if (exists) {
        return prev.map(i => (i.imdbId === newItem.imdbId ? { ...i, ...newItem } : i));
      }
      return [newItem, ...prev];
    });
    if (!BUILTIN_CATALOG_IDS.has(newItem.imdbId)) {
      setAccount(prev => {
        const nextCache = {
          ...(prev.customMediaCache || {}),
          [newItem.imdbId]: newItem
        };
        const updated = { ...prev, customMediaCache: nextCache };
        accountRef.current = updated;
        return updated;
      });
    }
  };

  const handleBatchRegisterCatalogItems = useCallback((items: MediaItem[]) => {
    if (!items || items.length === 0) return;
    setCatalog(prev => {
      const existingIds = new Set(prev.map(i => i.imdbId));
      const additions = items.filter(i => !existingIds.has(i.imdbId));
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  }, []);

  const ensureMediaCachedForLists = (
    baseAccount: UserVaultAccount,
    imdbId: string
  ): Record<string, unknown> => {
    const existingCache = { ...(baseAccount.customMediaCache || {}) };
    const candidate =
      catalog.find(item => item.imdbId === imdbId) ||
      (quickActionsItem?.imdbId === imdbId ? quickActionsItem : undefined) ||
      (selectedDetailItem?.imdbId === imdbId ? selectedDetailItem : undefined) ||
      (activePlayerItem?.item.imdbId === imdbId ? activePlayerItem.item : undefined);

    if (candidate) {
      setCatalog(prev =>
        prev.some(item => item.imdbId === candidate.imdbId) ? prev : [candidate, ...prev]
      );
      if (!BUILTIN_CATALOG_IDS.has(imdbId)) {
        existingCache[imdbId] = candidate;
      }
    }
    return existingCache;
  };

  const resolveMediaTitle = (imdbId: string): string => {
    const current = accountRef.current;
    return (
      current.watchProgress?.[imdbId]?.title ||
      catalog.find(i => i.imdbId === imdbId)?.title ||
      (quickActionsItem?.imdbId === imdbId ? quickActionsItem.title : undefined) ||
      (selectedDetailItem?.imdbId === imdbId ? selectedDetailItem.title : undefined) ||
      (activePlayerItem?.item.imdbId === imdbId ? activePlayerItem.item.title : undefined) ||
      'este título'
    );
  };

  const executeToggleItemInList = (listId: string, imdbId: string) => {
    const current = accountRef.current;
    const nextCache = ensureMediaCachedForLists(current, imdbId);
    const nextLists = current.customLists.map(list => {
      if (list.id !== listId) return list;
      const exists = list.itemIds.includes(imdbId);
      const nextIds = exists
        ? list.itemIds.filter(id => id !== imdbId)
        : [imdbId, ...list.itemIds];
      return {
        ...list,
        itemIds: nextIds,
        updatedAt: new Date().toISOString()
      };
    });

    pushAccountSync({
      ...current,
      customMediaCache: nextCache,
      customLists: nextLists,
      updatedAt: new Date().toISOString()
    });
  };

  const handleToggleItemInList = (listId: string, imdbId: string) => {
    const current = accountRef.current;
    const targetList = current.customLists.find(list => list.id === listId);
    if (!targetList) return;

    if (targetList.itemIds.includes(imdbId)) {
      const title = resolveMediaTitle(imdbId);
      setPendingConfirm({
        title: `¿Quitar de «${targetList.name}»?`,
        message: `¿Seguro que quieres quitar «${title}» de tu lista «${targetList.name}»?`,
        confirmLabel: 'Sí, quitar',
        onConfirm: () => executeToggleItemInList(listId, imdbId)
      });
      return;
    }

    executeToggleItemInList(listId, imdbId);
  };

  const handleCreateCustomList = (name: string, description: string) => {
    const current = accountRef.current;
    const newList: CustomList = {
      id: `list-${Date.now()}`,
      name,
      description,
      iconName: 'bookmark',
      itemIds: [],
      updatedAt: new Date().toISOString()
    };
    pushAccountSync({
      ...current,
      customLists: [...current.customLists, newList],
      updatedAt: new Date().toISOString()
    });
  };

  const handleDeleteCustomList = (listId: string) => {
    const current = accountRef.current;
    const targetList = current.customLists.find(l => l.id === listId);
    if (!targetList) return;
    setPendingConfirm({
      title: `¿Eliminar la lista «${targetList.name}»?`,
      message: `Esta lista tiene ${targetList.itemIds.length} título(s) guardado(s). Si la eliminas no podrás recuperarla.`,
      confirmLabel: 'Sí, eliminar lista',
      onConfirm: () => {
        const latest = accountRef.current;
        pushAccountSync({
          ...latest,
          customLists: latest.customLists.filter(l => l.id !== listId),
          updatedAt: new Date().toISOString()
        });
      }
    });
  };

  const handleClearCustomList = (listId: string) => {
    const current = accountRef.current;
    const targetList = current.customLists.find(l => l.id === listId);
    if (!targetList) return;
    setPendingConfirm({
      title: `¿Vaciar «${targetList.name}»?`,
      message: `Se quitarán los ${targetList.itemIds.length} título(s) de la lista «${targetList.name}».`,
      confirmLabel: 'Sí, vaciar',
      onConfirm: () => {
        const latest = accountRef.current;
        const nextLists = latest.customLists.map(list =>
          list.id === listId
            ? { ...list, itemIds: [], updatedAt: new Date().toISOString() }
            : list
        );
        pushAccountSync({
          ...latest,
          customLists: nextLists,
          updatedAt: new Date().toISOString()
        });
      }
    });
  };

  const executeRemoveFromContinueWatching = (imdbId: string) => {
    recentlyDeletedWatchIdsRef.current.set(imdbId, Date.now());
    prevCloudWatchIdsRef.current.delete(imdbId);

    const uid = cloudUserRef.current?.uid;
    if (uid && cloudUserRef.current?.emailVerified) {
      void deleteWatchProgressCloud(uid, imdbId).catch(() => {});
    }

    const current = accountRef.current;
    const nextProgress = { ...(current.watchProgress || {}) };
    delete nextProgress[imdbId];
    setProfilesStore(prev => ({
      ...prev,
      profiles: prev.profiles.map(p => {
        if (p.id !== prev.activeProfileId || !p.watchProgress?.[imdbId]) return p;
        const cleaned = { ...p.watchProgress };
        delete cleaned[imdbId];
        return { ...p, watchProgress: cleaned };
      })
    }));
    pushAccountSync({
      ...current,
      watchProgress: nextProgress,
      updatedAt: new Date().toISOString()
    });
  };

  const handleRemoveFromContinueWatching = (imdbId: string) => {
    const title = resolveMediaTitle(imdbId);
    const prog = accountRef.current.watchProgress?.[imdbId];
    const epTag =
      prog?.type === 'series' && prog.season && prog.episode
        ? ` (T${prog.season}E${prog.episode})`
        : '';
    setPendingConfirm({
      title: '¿Quitar de Continuar Viendo?',
      message: `¿Seguro que quieres quitar «${title}»${epTag} de Continuar Viendo? También se borrará el minuto donde te quedaste.`,
      confirmLabel: 'Sí, quitar',
      onConfirm: () => executeRemoveFromContinueWatching(imdbId)
    });
  };

  const handleToggleEpisodeWatched = (
    imdbId: string,
    seasonNum: number,
    episodeNum: number,
    forceWatched?: boolean
  ) => {
    const current = accountRef.current;
    const epKey = `S${seasonNum}E${episodeNum}`;
    const existing = current.watchedEpisodes?.[imdbId] || [];
    const already = existing.includes(epKey);
    const shouldBeWatched = forceWatched !== undefined ? forceWatched : !already;
    const nextList = shouldBeWatched
      ? Array.from(new Set([...existing, epKey]))
      : existing.filter(k => k !== epKey);

    pushAccountSync({
      ...current,
      watchedEpisodes: {
        ...(current.watchedEpisodes || {}),
        [imdbId]: nextList
      },
      updatedAt: new Date().toISOString()
    });
  };

  const handleSendToTv = (item: MediaItem, seasonNum?: number, episodeNum?: number) => {
    const current = accountRef.current;
    const nextCache = ensureMediaCachedForLists(current, item.imdbId);
    const queueItem: TvCastQueueItem = {
      imdbId: item.imdbId,
      title: item.title,
      type: item.type,
      season: item.type === 'series' ? seasonNum || 1 : undefined,
      episode: item.type === 'series' ? episodeNum || 1 : undefined,
      posterUrl: item.posterUrl,
      year: item.year,
      imdbRating: item.imdbRating,
      sentFromDevice: currentDeviceName,
      sentAt: new Date().toISOString()
    };
    pushAccountSync({
      ...current,
      customMediaCache: nextCache,
      tvCastQueue: queueItem,
      updatedAt: new Date().toISOString()
    });
  };

  const handleDismissTvQueue = () => {
    const current = accountRef.current;
    pushAccountSync({
      ...current,
      tvCastQueue: null,
      updatedAt: new Date().toISOString()
    });
  };

  const handlePlayFromTvQueue = () => {
    const q = account.tvCastQueue;
    if (!q) return;
    const existing = catalog.find(i => i.imdbId === q.imdbId);
    const media: MediaItem = existing || {
      imdbId: q.imdbId,
      title: q.title,
      type: q.type,
      year: q.year || '2024',
      imdbRating: q.imdbRating || '8.1',
      genres: [q.type === 'series' ? 'Serie TV' : 'Película'],
      runtime: q.type === 'series' ? '48m / ep' : '2h 05m',
      synopsis: `Enviado desde ${q.sentFromDevice} para reproducir en El Sitio.`,
      cast: 'IMDb',
      posterUrl: q.posterUrl || `https://images.metahub.space/poster/medium/${q.imdbId}/img`,
      backdropUrl: `https://images.metahub.space/background/medium/${q.imdbId}/img`,
      accentTone: 'amber'
    };
    handleAddMediaToCatalog(media);
    handleDismissTvQueue();
    setActivePlayerItem({ item: media, season: q.season, episode: q.episode });
  };

  const applyProfileSwitchImmediate = (targetProfile: LocalUserProfile) => {
    setProfilesStore(prev => ({ ...prev, activeProfileId: targetProfile.id }));
    setAccount(prev => {
      const switched: UserVaultAccount = {
        ...prev,
        displayName: targetProfile.name,
        watchProgress: targetProfile.watchProgress || {},
        watchedEpisodes: targetProfile.watchedEpisodes || {},
        customLists:
          targetProfile.customLists && targetProfile.customLists.length > 0
            ? targetProfile.customLists
            : createKidSafeDefaultLists(),
        updatedAt: new Date().toISOString()
      };
      accountRef.current = switched;
      return switched;
    });
    setPendingUnlockProfileId(null);
    setIsInitialProfileLock(false);
  };

  const handleRequestSwitchProfile = (profileId: string) => {
    const target = profilesStore.profiles.find(p => p.id === profileId);
    if (!target) return;
    if (target.pinHash) {
      setIsInitialProfileLock(false);
      setPendingUnlockProfileId(target.id);
    } else {
      applyProfileSwitchImmediate(target);
    }
  };

  const handleCreateProfile = async (params: {
    name: string;
    avatarColor: LocalUserProfile['avatarColor'];
    isKidsMode: boolean;
    pin?: string;
  }) => {
    const pinHash = params.pin ? await hashProfilePin(params.pin) : undefined;
    const created: LocalUserProfile = {
      id: `profile-${Date.now()}`,
      name: params.name,
      avatarColor: params.avatarColor,
      isKidsMode: params.isKidsMode,
      pinHash,
      watchProgress: {},
      watchedEpisodes: {},
      customLists: createKidSafeDefaultLists(),
      createdAt: new Date().toISOString()
    };
    setProfilesStore(prev => ({
      ...prev,
      profiles: [...prev.profiles, created]
    }));
  };

  const handleUpdateProfilePin = async (profileId: string, newPin: string | null) => {
    const pinHash = newPin ? await hashProfilePin(newPin) : undefined;
    setProfilesStore(prev => ({
      ...prev,
      profiles: prev.profiles.map(p => (p.id === profileId ? { ...p, pinHash } : p))
    }));
  };

  const handleToggleProfileKidsMode = (profileId: string) => {
    setProfilesStore(prev => ({
      ...prev,
      profiles: prev.profiles.map(p =>
        p.id === profileId ? { ...p, isKidsMode: !p.isKidsMode } : p
      )
    }));
  };

  const handleDeleteProfile = (profileId: string) => {
    if (profileId === 'profile-main') return;
    const remaining = profilesStore.profiles.filter(p => p.id !== profileId);
    if (remaining.length === 0) return;
    const nextActive =
      profilesStore.activeProfileId === profileId ? remaining[0] : activeProfile;
    setProfilesStore({
      activeProfileId: nextActive.id,
      profiles: remaining
    });
    if (profilesStore.activeProfileId === profileId) {
      applyProfileSwitchImmediate(remaining[0]);
    }
  };

  const handleCreateListAndAdd = (name: string, imdbId: string) => {
    const nextCache = ensureMediaCachedForLists(account, imdbId);
    const newList: CustomList = {
      id: `list-${Date.now()}`,
      name,
      description: 'Colección personalizada sincronizada con IMDb',
      iconName: 'bookmark',
      itemIds: [imdbId],
      updatedAt: new Date().toISOString()
    };
    pushAccountSync({
      ...account,
      customMediaCache: nextCache,
      customLists: [...account.customLists, newList],
      updatedAt: new Date().toISOString()
    });
  };

  const handleQuickImdbBarSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickImdbInput.trim();
    if (!raw) return;

    const extractedId = extractImdbIdFromInput(raw);
    if (extractedId) {
      const existing = catalog.find(i => i.imdbId.toLowerCase() === extractedId);
      if (existing) {
        setSelectedDetailItem(existing);
        setQuickImdbInput('');
        return;
      }

      setIsQuickResolving(true);
      try {
        const res = await fetch(`/api/imdb/meta/movie/${extractedId}`);
        if (res.ok) {
          const data = await res.json();
          if (data.meta) {
            const newItem: MediaItem = {
              imdbId: data.meta.imdbId,
              title: data.meta.title,
              type: 'movie',
              year: data.meta.year || '2024',
              imdbRating: data.meta.imdbRating || '8.1',
              genres: data.meta.genres || ['Película'],
              runtime: data.meta.runtime || '2h 10m',
              synopsis: data.meta.synopsis,
              director: data.meta.director,
              cast: data.meta.cast || 'Reparto IMDb',
              posterUrl: data.meta.posterUrl || '',
              backdropUrl: data.meta.backdropUrl || '',
              accentTone: 'amber'
            };
            handleAddMediaToCatalog(newItem);
            setSelectedDetailItem(newItem);
            setQuickImdbInput('');
            setIsQuickResolving(false);
            return;
          }
        }
      } catch {
        // Fallback direct launch
      }
      setIsQuickResolving(false);
      const fallback: MediaItem = {
        imdbId: extractedId,
        title: `Contenido IMDb (${extractedId})`,
        type: 'movie',
        year: '2024',
        imdbRating: '8.0',
        genres: ['Cine IMDb'],
        runtime: '2h 05m',
        synopsis: `Ficha directa del enlace IMDb ${extractedId} lista para reproducir en ${activeDomain}.`,
        cast: 'IMDb Direct',
        accentTone: 'amber'
      };
      handleAddMediaToCatalog(fallback);
      setSelectedDetailItem(fallback);
      setQuickImdbInput('');
    } else {
      setCatalogSearch(raw);
      setActiveTab('trending');
    }
  };

  const favoriteList = account.customLists[0];

  const watchProgressList = (
    Object.values(account.watchProgress || {}) as WatchProgressEntry[]
  ).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

  // Apply optional Kids Mode content filter when active profile has Kids Mode enabled
  const profileVisibleCatalog = useMemo(
    () =>
      activeProfile?.isKidsMode
        ? catalog.filter(item => isItemAllowedInKidsMode(item.genres, item.contentRating))
        : catalog,
    [activeProfile?.isKidsMode, catalog]
  );

  // Memoized Set of already-watched IMDb IDs (history + completed progress) for Roulette filter stability
  const watchedImdbIds = useMemo(() => {
    const set = new Set<string>();
    for (const h of watchHistory) {
      if (h?.imdbId) set.add(h.imdbId.toLowerCase());
    }
    for (const entry of Object.values(account.watchProgress || {}) as WatchProgressEntry[]) {
      if (entry?.imdbId && (entry.progressPercent || 0) >= 85) {
        set.add(entry.imdbId.toLowerCase());
      }
    }
    return set;
  }, [watchHistory, account.watchProgress]);

  // Base catalog filtered by selected streaming service (if user tapped Netflix / Disney+ / Prime Video / Max / Apple TV+)
  const serviceFilteredCatalog =
    selectedServiceFilter === 'all'
      ? profileVisibleCatalog
      : profileVisibleCatalog.filter(i => i.streamingService === selectedServiceFilter);

  // Horizontal Swimlane Categories (matching Flix Vision / Netflix layout)
  const trendingMoviesRow = serviceFilteredCatalog.filter(i => i.type === 'movie');
  const trendingSeriesRow = serviceFilteredCatalog.filter(i => i.type === 'series');
  const topImdbRow = [...serviceFilteredCatalog]
    .filter(i => parseFloat(i.imdbRating) >= 8.5)
    .sort((a, b) => parseFloat(b.imdbRating) - parseFloat(a.imdbRating));
  const animeRow = serviceFilteredCatalog.filter(i => i.genres.includes('Anime'));
  const documentaryRow = serviceFilteredCatalog.filter(i => i.genres.includes('Documental'));
  const actionMoviesRow = serviceFilteredCatalog.filter(i => i.genres.includes('Acción'));
  const sciFiRow = serviceFilteredCatalog.filter(i => i.genres.includes('Ciencia Ficción'));
  const comedyRomanceRow = serviceFilteredCatalog.filter(
    i => i.genres.includes('Comedia') || i.genres.includes('Romance')
  );
  const horrorThrillerRow = serviceFilteredCatalog.filter(
    i =>
      i.genres.includes('Terror') ||
      i.genres.includes('Thriller') ||
      i.genres.includes('Misterio')
  );

  // Filtered & sorted catalog for the full Explorer / Trending view (merges live official IMDb feed progressively)
  const explorerSourceCatalog = useMemo(() => {
    if (liveGenreItems.length === 0) {
      return profileVisibleCatalog;
    }
    const filteredLive = activeProfile?.isKidsMode
      ? liveGenreItems.filter(item => isItemAllowedInKidsMode(item.genres, item.contentRating))
      : liveGenreItems;
    const seen = new Set<string>();
    const merged: MediaItem[] = [];
    for (const item of filteredLive) {
      if (!seen.has(item.imdbId)) {
        seen.add(item.imdbId);
        merged.push(item);
      }
    }
    for (const item of profileVisibleCatalog) {
      const genreMatches =
        selectedGenre === 'Todos' ||
        item.genres.some(g => normalizeImdbGenreLabel(g) === selectedGenre);
      if (!seen.has(item.imdbId) && genreMatches) {
        seen.add(item.imdbId);
        merged.push(item);
      }
    }
    return merged;
  }, [activeProfile?.isKidsMode, liveGenreItems, profileVisibleCatalog, selectedGenre]);

  const filteredCatalog = explorerSourceCatalog
    .filter(item => {
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (
        selectedGenre !== 'Todos' &&
        !item.genres.some(g => normalizeImdbGenreLabel(g) === selectedGenre)
      ) {
        return false;
      }
      if (catalogSearch.trim()) {
        const q = catalogSearch.toLowerCase();
        const matchTitle = item.title.toLowerCase().includes(q);
        const matchImdb = item.imdbId.toLowerCase().includes(q);
        const matchCast = item.cast.toLowerCase().includes(q);
        const matchGenre = item.genres.some(g => g.toLowerCase().includes(q));
        if (!matchTitle && !matchImdb && !matchCast && !matchGenre) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'rating') {
        return (parseFloat(b.imdbRating) || 0) - (parseFloat(a.imdbRating) || 0);
      }
      if (sortBy === 'year') {
        return (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0);
      }
      if (selectedGenre !== 'Todos' && liveGenreItems.length > 0) {
        // Preserve IMDb official popularity order for live genre results
        return 0;
      }
      return (a.trendingRank || 99) - (b.trendingRank || 99);
    });

  // Open or show Quick Actions for any live paginated Home item (ensuring it is in catalog on demand)
  const handleSelectLiveMedia = useCallback((item: MediaItem) => {
    setCatalog(prev => (prev.some(i => i.imdbId === item.imdbId) ? prev : [item, ...prev]));
    setSelectedDetailItem(item);
  }, []);

  const handleQuickActionsLiveMedia = useCallback((item: MediaItem) => {
    setCatalog(prev => (prev.some(i => i.imdbId === item.imdbId) ? prev : [item, ...prev]));
    setQuickActionsItem(item);
  }, []);

  const activeTvRailSection: TvNavSection =
    activeTab === 'explore' && activeSagasView.open
      ? 'sagas'
      : activeTab === 'dramas'
      ? 'explore'
      : activeTab;

  const handleSelectTvRailSection = (section: TvNavSection) => {
    if (section === 'search') {
      setIsImdbModalOpen(true);
      return;
    }
    if (section === 'sagas') {
      openSagasSection(null);
      return;
    }
    if (section === 'settings') {
      openSettingsSection('general');
      return;
    }
    if (section === 'explore') {
      setActiveHomeCategory(null);
      setActiveSagasView({ open: false, initialSagaId: null });
    }
    if (section === 'lists') {
      setListsInitialSection('continue');
    }
    setActiveTab(section);
  };

  return (
    <div
      data-tv-mode={isTvMode ? 'true' : 'false'}
      className={`min-h-screen bg-[#07080C] text-slate-100 flex flex-col ${
        isTvMode ? 'pb-12 text-[105%]' : 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12'
      }`}
    >
      {/* Netflix / Prime Video-Style Vertical Rail for Amazon Fire TV Stick */}
      {isTvMode && !activePlayerItem && (
        <TvNavigationRail
          activeSection={activeTvRailSection}
          activeProfileName={activeProfile?.name || 'Principal'}
          cloudUser={cloudUser}
          onSelectSection={handleSelectTvRailSection}
          onOpenRoulette={() => setIsRouletteOpen(true)}
          onOpenQrLink={() => setIsTvQrModalOpen(true)}
          onExitTvMode={() => setIsTvMode(false)}
          showExitTvModeButton={!isHardwareFireTv}
        />
      )}

      {/* Top Bar Contract (Mobile & Desktop — hidden in clean Fire TV Mode & during active video playback) */}
      {!isTvMode && (
      <header className={`${activePlayerItem ? 'hidden' : 'sticky'} top-0 z-30 flex items-center justify-between gap-4 lg:gap-6 px-4 lg:px-6 pt-[calc(0.875rem+env(safe-area-inset-top))] pb-3.5 bg-[#07080C]/90 backdrop-blur-md border-b border-slate-800/80`}>
        {/* Zone 1: Single text element Brand wordmark */}
        <a
          href="#explorar"
          onClick={e => {
            e.preventDefault();
            setActiveHomeCategory(null);
            setActiveSagasView({ open: false, initialSagaId: null });
            setActiveTab('explore');
          }}
          className="font-display text-lg lg:text-xl font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          CineStream Vault
        </a>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-3.5 lg:gap-5 text-xs lg:text-sm font-medium text-slate-400 overflow-x-auto scrollbar-none">
          {(
            [
              { id: 'explore', label: t.nav.explore },
              { id: 'trending', label: t.nav.trending },
              { id: 'anime', label: t.nav.anime },
              { id: 'dramas', label: t.nav.dramas },
              { id: 'sports', label: t.nav.sports },
              { id: 'lists', label: t.nav.lists },
              { id: 'settings', label: t.nav.settings }
            ] as const
          ).map(link => (
            <button
              key={link.id}
              type="button"
              onClick={() => {
                if (link.id === 'settings') {
                  openSettingsSection('general');
                } else {
                  if (link.id === 'explore') {
                    setActiveHomeCategory(null);
                    setActiveSagasView({ open: false, initialSagaId: null });
                  }
                  if (link.id === 'lists') setListsInitialSection('continue');
                  setActiveTab(link.id);
                }
              }}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                activeTab === link.id
                  ? 'text-slate-100 border-amber-500 font-semibold'
                  : 'text-slate-400 hover:text-slate-100 border-transparent'
              }`}
            >
              {link.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: 1 Primary Action CTA */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setIsImdbModalOpen(true)}
            className="min-h-[42px] px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-full transition-colors whitespace-nowrap shrink-0"
          >
            {t.nav.searchImdbCta}
          </button>
        </div>
      </header>
      )}

      {/* Main Content Container (display:none during active video playback so Chromium/WebView drops 100% of background GPU/blur layers) */}
      <main
        className={
          activePlayerItem
            ? 'hidden'
            : isTvMode
              ? 'flex-1 w-full pl-[236px] pr-8 py-6 flex flex-col gap-8'
              : 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 flex flex-col gap-8'
        }
      >
        {/* Compact Status & PWA Toolbar (Hidden in clean Fire TV Mode) */}
        {!isTvMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/60 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
            <span>{t.statusBar.elSitio}</span>
            <button
              type="button"
              onClick={() => openSettingsSection('domains')}
              className="text-amber-400 hover:underline font-semibold"
            >
              https://{activeDomain}
            </button>
            <span aria-hidden="true">·</span>
            <span>
              {account.adShieldLevel === 'firefox_native'
                ? isInsideNativeAndroidApk()
                  ? 'Escudo Nativo APK'
                  : t.statusBar.nativeFirefox
                : account.adShieldLevel === 'proxy'
                ? t.statusBar.proxyAntiAd
                : t.statusBar.sandboxHtml5}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setIsRouletteOpen(true)}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Dices className="w-3.5 h-3.5 text-amber-400" />
              <span>¿Qué vemos hoy?</span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openSagasSection(null)}
              className="hover:text-amber-300 text-slate-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5 text-amber-400" />
              <span>Sagas ({allSagas.length})</span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={openCalendarSection}
              className="hover:text-amber-300 text-slate-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span>Calendario</span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openSettingsSection('profiles')}
              className="hover:text-amber-300 text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span
                className={`w-4 h-4 rounded-full ${
                  (PROFILE_AVATAR_STYLES[activeProfile?.avatarColor || 'amber'] ||
                    PROFILE_AVATAR_STYLES.amber).bg
                } ${
                  (PROFILE_AVATAR_STYLES[activeProfile?.avatarColor || 'amber'] ||
                    PROFILE_AVATAR_STYLES.amber).text
                } flex items-center justify-center`}
              >
                <User className="w-2.5 h-2.5" />
              </span>
              <span className="font-medium">{activeProfile?.name || 'Principal'}</span>
              {activeProfile?.pinHash && <Lock className="w-3 h-3 text-amber-400" />}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setIsTvMode(prev => !prev)}
              className="hover:text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Tv className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {t.statusBar.tvMode}: {isTvMode ? t.statusBar.active : t.statusBar.normal}
              </span>
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => openSettingsSection('sync')}
              className={`transition-colors font-mono tabular-nums flex items-center gap-1 whitespace-nowrap shrink-0 ${
                cloudUser || e2eeSecret
                  ? 'text-emerald-400 hover:text-emerald-300'
                  : 'text-amber-300 hover:text-amber-200'
              }`}
            >
              {cloudUser ? (
                <>
                  <Cloud className="w-3.5 h-3.5" />
                  <span>
                    Nube Activa · {(cloudUser.displayName || 'Cuenta').split(' ')[0]}
                  </span>
                </>
              ) : e2eeSecret ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {t.statusBar.e2eeActive} · TV {account.pairingCode}
                  </span>
                </>
              ) : (
                <>
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Conectar Nube</span>
                </>
              )}
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => setIsLegalModalOpen(true)}
              className="hover:text-amber-300 text-slate-300 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Scale className="w-3.5 h-3.5 text-amber-400" />
              <span>{t.statusBar.legalNotice}</span>
            </button>
          </div>
        </div>
        )}

        {/* RECEIVED "VER EN MI TV / FIRE STICK" CAST QUEUE BANNER */}
        {account.tvCastQueue && (
          <div
            data-tv-row-section="true"
            className="bg-[#11141F] border border-amber-500/60 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xl"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {account.tvCastQueue.posterUrl ? (
                <img
                  src={account.tvCastQueue.posterUrl}
                  alt={account.tvCastQueue.title}
                  referrerPolicy="no-referrer"
                  className="w-12 aspect-[2/3] rounded-lg object-cover border border-white/10 shrink-0"
                />
              ) : null}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-amber-400">
                  <Cast className="w-3.5 h-3.5 shrink-0" />
                  <span>EN COLA PARA TU TV / FIRE STICK</span>
                </div>
                <p className="font-display text-base font-bold text-white truncate mt-0.5">
                  {account.tvCastQueue.title}
                  {account.tvCastQueue.type === 'series' &&
                  account.tvCastQueue.season &&
                  account.tvCastQueue.episode
                    ? ` · T${account.tvCastQueue.season}:E${account.tvCastQueue.episode}`
                    : ''}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  Enviado desde {account.tvCastQueue.sentFromDevice}
                  {!e2eeSecret ? ' · Activa Sync E2EE en Ajustes para recibirlo en tu otro dispositivo' : ''}
                </p>
              </div>
            </div>

            <div data-tv-row-group="true" className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePlayFromTvQueue}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Reproducir Ahora</span>
              </button>
              <button
                type="button"
                onClick={handleDismissTvQueue}
                aria-label="Descartar cola de TV"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* IN-APP APK AUTO-UPDATE BANNER (GitHub Releases) */}
        {supportsInAppUpdater &&
          apkUpdateState.hasUpdate &&
          apkUpdateState.downloadUrl &&
          !dismissedUpdateBanner && (
            <div
              data-tv-row-section="true"
              className="mb-5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-[#151826] to-[#11141E] border border-amber-500/55 px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5 text-amber-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold">
                    Actualización lista de La App
                  </p>
                  <p className="font-display text-sm sm:text-base font-bold text-white truncate">
                    Nueva versión v{apkUpdateState.latestVersion} disponible
                    {apkUpdateState.status === 'downloading'
                      ? ` · Descargando ${apkUpdateState.progress || 0}%`
                      : ''}
                  </p>
                  {apkUpdateState.error && (
                    <p className="text-xs text-amber-200 mt-0.5">{apkUpdateState.error}</p>
                  )}
                </div>
              </div>

              <div data-tv-row-group="true" className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={apkUpdateState.status === 'downloading'}
                  onClick={installApkUpdateNow}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
                >
                  {apkUpdateState.status === 'downloading' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {apkUpdateState.status === 'downloading'
                      ? `Descargando ${apkUpdateState.progress || 0}%`
                      : 'Actualizar ahora'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedUpdateBanner(true)}
                  aria-label="Cerrar aviso de actualización"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

        {/* TAB 1: HOME MENU (Hero + Swimlanes OR Endless Category Grid OR Movie Sagas Tree) */}
        {activeTab === 'explore' && activeSagasView.open && (
          <div>
            <SagasHubView
              sagas={allSagas}
              initialSagaId={activeSagasView.initialSagaId}
              watchProgress={account.watchProgress}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              onBack={() => setActiveSagasView({ open: false, initialSagaId: null })}
              onSelectMedia={handleSelectLiveMedia}
              onPlayMedia={(item, season, episode) => {
                setCatalog(prev =>
                  prev.some(i => i.imdbId === item.imdbId) ? prev : [item, ...prev]
                );
                setActivePlayerItem({ item, season, episode });
              }}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onAddCustomSaga={handleAddCustomSaga}
              onRemoveCustomSaga={handleRemoveCustomSaga}
            />
          </div>
        )}

        {activeTab === 'explore' && !activeSagasView.open && activeHomeCategory && (
          <div data-tv-subview="true">
            <CategoryCatalogView
              title={
                selectedServiceFilter === 'all'
                  ? activeHomeCategory.title
                  : `${activeHomeCategory.title} · ${selectedServiceFilter}`
              }
              subtitle={activeHomeCategory.subtitle}
              category={activeHomeCategory.category}
              platform={selectedServiceFilter}
              fallbackItems={activeHomeCategory.fallbackItems}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              onBack={() => setActiveHomeCategory(null)}
              onSelectPlatform={nextPlatform => setSelectedServiceFilter(nextPlatform)}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onOpenImdbSearch={() => setIsImdbModalOpen(true)}
            />
          </div>
        )}

        {activeTab === 'explore' && !activeSagasView.open && !activeHomeCategory && (
          <div className={isTvMode ? 'flex flex-col gap-7' : 'flex flex-col gap-9'}>
            {/* FULL-BLEED CINEMATIC HERO CAROUSEL */}
            <section
              data-tv-row-section="true"
              className={`relative w-full rounded-3xl overflow-hidden border border-white/10 bg-[#0D1017] shadow-2xl select-none ${
                isTvMode ? 'h-[320px]' : 'h-[430px] sm:h-[520px]'
              }`}
            >
              {/* Hero Background Image */}
              <img
                key={currentHeroItem.imdbId}
                src={
                  currentHeroItem.backdropUrl ||
                  currentHeroItem.posterUrl ||
                  `https://images.metahub.space/background/medium/${currentHeroItem.imdbId}/img` ||
                  HERO_MEDIA_IMAGE
                }
                alt={currentHeroItem.title}
                referrerPolicy="no-referrer"
                onError={e => {
                  (e.currentTarget as HTMLImageElement).src = HERO_MEDIA_IMAGE;
                }}
                className="w-full h-full object-cover object-center transition-opacity duration-300"
              />

              {/* Dark Measured Gradient Scrims (Top & Bottom) */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#07080C] via-[#07080C]/55 to-black/30 pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-r from-[#07080C]/60 via-transparent to-[#07080C]/60 pointer-events-none" />

              {/* Left / Right Carousel Arrow Triggers (Hidden on Fire TV so D-pad stays clean) */}
              {!isTvMode && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setHeroIndex(
                        prev => (prev - 1 + heroItems.length) % Math.max(1, heroItems.length)
                      )
                    }
                    aria-label="Anterior destacado"
                    className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setHeroIndex(prev => (prev + 1) % Math.max(1, heroItems.length))
                    }
                    aria-label="Siguiente destacado"
                    className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              {/* Centered Bottom Hero Info Stack */}
              <div className="absolute bottom-6 left-4 right-4 z-10 flex flex-col items-center text-center gap-3.5 max-w-2xl mx-auto">
                <ClearLogoTitle
                  imdbId={currentHeroItem.imdbId}
                  title={currentHeroItem.title}
                  onClick={() => setSelectedDetailItem(currentHeroItem)}
                  logoClassName={
                    isTvMode
                      ? 'max-h-20 max-w-[340px]'
                      : 'max-h-20 sm:max-h-28 max-w-[270px] sm:max-w-[420px]'
                  }
                  className="font-display font-bold text-white uppercase tracking-wider drop-shadow-lg cursor-pointer hover:text-amber-200 transition-colors"
                  style={{
                    fontSize: isTvMode
                      ? 'clamp(1.6rem, 3.2vw, 2.5rem)'
                      : 'clamp(1.85rem, 4vw, 3.25rem)',
                    lineHeight: 1.08
                  }}
                />

                {/* Metadata Line: [R] 2024 • Film • Adventure • 8.5 ★ */}
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-medium text-slate-200">
                  <span className="px-2 py-0.5 rounded border border-sky-400/70 text-sky-300 font-mono text-xs font-bold">
                    {currentHeroItem.contentRating || 'R'}
                  </span>
                  <span>{currentHeroItem.year}</span>
                  <span aria-hidden="true">•</span>
                  <span>{currentHeroItem.type === 'series' ? 'Serie TV' : 'Película'}</span>
                  <span aria-hidden="true">•</span>
                  <span>{currentHeroItem.genres[0] || 'Aventura'}</span>
                  <span aria-hidden="true">•</span>
                  <span className="flex items-center gap-1 font-mono font-bold text-white">
                    <span>{currentHeroItem.imdbRating}</span>
                    <Star className="w-3.5 h-3.5 text-amber-400 fill-current" />
                  </span>
                </div>

                {/* Primary Rounded White "Watch" CTA + Secondary "IMDb Info & Reviews" CTA (+ Fire TV Prev/Next Carousel Controls) */}
                <div
                  data-tv-row-group="true"
                  className="flex flex-wrap items-center justify-center gap-3 pt-1"
                >
                  {isTvMode && heroItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => stepHeroSlide(-1)}
                      aria-label="Anterior destacado"
                      title="Anterior destacado"
                      className="min-h-[48px] min-w-[48px] px-3.5 py-3 rounded-full bg-black/70 hover:bg-black/90 border border-white/25 text-white font-semibold text-xs flex items-center justify-center gap-1 backdrop-blur-md transition-colors shrink-0"
                    >
                      <ChevronLeft className="w-5 h-5 text-amber-400" />
                    </button>
                  )}

                  <button
                    type="button"
                    data-tv-autofocus={isTvMode ? 'true' : undefined}
                    onClick={() => setActivePlayerItem({ item: currentHeroItem })}
                    className="min-h-[48px] px-8 py-3 rounded-full bg-white hover:bg-slate-200 text-slate-950 font-bold text-sm flex items-center justify-center gap-2.5 shadow-xl transition-transform active:scale-95 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>{t.home.playNow}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedDetailItem(currentHeroItem)}
                    className="min-h-[48px] px-5 py-3 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 backdrop-blur-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Info className="w-4 h-4 text-amber-400" />
                    <span>{t.home.moreDetails}</span>
                  </button>

                  {isTvMode && heroItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => stepHeroSlide(1)}
                      aria-label="Siguiente destacado"
                      title="Siguiente destacado"
                      className="min-h-[48px] min-w-[48px] px-3.5 py-3 rounded-full bg-black/70 hover:bg-black/90 border border-white/25 text-white font-semibold text-xs flex items-center justify-center gap-1 backdrop-blur-md transition-colors shrink-0"
                    >
                      <ChevronRight className="w-5 h-5 text-amber-400" />
                    </button>
                  )}
                </div>

                {/* Carousel Pagination Dots (Interactive on Mobile/Desktop; clean non-focusable indicator + counter on Fire TV) */}
                {isTvMode ? (
                  heroItems.length > 1 && (
                    <div className="flex items-center justify-center gap-2.5 pt-1.5" aria-hidden="true">
                      <div className="flex items-center gap-1.5">
                        {heroItems.map((hItem, idx) => {
                          const isActive = idx === heroIndex % heroItems.length;
                          return (
                            <span
                              key={hItem.imdbId}
                              className={`h-2 rounded-full transition-all ${
                                isActive ? 'w-6 bg-amber-400' : 'w-2 bg-white/35'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <span className="text-[11px] font-mono tabular-nums text-slate-300 bg-black/50 px-2 py-0.5 rounded-full border border-white/10">
                        {(heroIndex % heroItems.length) + 1} / {heroItems.length}
                      </span>
                    </div>
                  )
                ) : (
                  <div className="flex items-center justify-center gap-2 pt-2">
                    {heroItems.map((hItem, idx) => {
                      const isActive = idx === heroIndex;
                      return (
                        <button
                          key={hItem.imdbId}
                          type="button"
                          onClick={() => {
                            heroManualPauseUntilRef.current = Date.now() + 15000;
                            setHeroIndex(idx);
                          }}
                          aria-label={`Mostrar ${hItem.title}`}
                          className={`h-2.5 rounded-full transition-all ${
                            isActive
                              ? 'w-7 bg-white'
                              : 'w-2.5 bg-white/35 hover:bg-white/60'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* ROW 1: CONTINUE WATCHING (Horizontal Landscape Cards like Screenshot 1 & 2) */}
            {watchProgressList.length > 0 && (
              <section data-tv-row-section="true" className="flex flex-col gap-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                    {t.home.continueWatching}
                  </h2>
                  <span className="text-xs text-slate-400 font-mono tabular-nums">
                    {isTvMode
                      ? 'Pulsa OK para continuar, reiniciar o quitar'
                      : 'Sincronizado con Fire Stick y Android'}
                  </span>
                </div>

                <div
                  data-tv-row-group="true"
                  className={`flex items-start gap-4 overflow-x-auto scrollbar-none ${
                    isTvMode ? 'py-3 px-2' : 'pb-2'
                  }`}
                >
                  {watchProgressList.map(entry => {
                    const catalogMatch = catalog.find(i => i.imdbId === entry.imdbId) || {
                      imdbId: entry.imdbId,
                      title: entry.title,
                      type: entry.type,
                      year: entry.year || '2024',
                      imdbRating: entry.imdbRating || '8.2',
                      genres: [entry.type === 'series' ? 'Serie TV' : 'Película'],
                      runtime: '2h 15m',
                      synopsis: `Progreso guardado en ${entry.deviceLabel}.`,
                      cast: 'Catálogo IMDb',
                      posterUrl: entry.posterUrl,
                      accentTone: 'amber' as const
                    };

                    const landscapeImg =
                      catalogMatch.backdropUrl ||
                      catalogMatch.posterUrl ||
                      `https://images.metahub.space/background/medium/${entry.imdbId}/img`;

                    return (
                      <LongPressCard
                        key={entry.imdbId}
                        tvImdbId={entry.imdbId}
                        ariaLabel={`${entry.title} — ${isTvMode ? 'pulsa OK para opciones' : 'mantén presionado para opciones'}`}
                        className="group relative w-[250px] sm:w-[290px] aspect-video rounded-2xl overflow-hidden border border-white/10 hover:border-amber-400/70 bg-[#12151F] shrink-0 shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                        onClick={() => {
                          if (isTvMode) {
                            setQuickActionsItem(catalogMatch);
                          } else {
                            setActivePlayerItem({
                              item: catalogMatch,
                              season: entry.season,
                              episode: entry.episode
                            });
                          }
                        }}
                        onLongPress={() => setQuickActionsItem(catalogMatch)}
                      >
                        <img
                          src={landscapeImg}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          onError={e => {
                            (e.currentTarget as HTMLImageElement).src = HERO_MEDIA_IMAGE;
                          }}
                          className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />

                        {/* Center Play Hover Affordance */}
                        <div className="absolute inset-0 flex items-center justify-center opacity-90 group-hover:scale-110 transition-transform">
                          <div className="w-11 h-11 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white backdrop-blur-sm">
                            <Play className="w-5 h-5 fill-current ml-0.5" />
                          </div>
                        </div>

                        {/* Mobile/Desktop Corner Quick Actions (Hidden in Fire TV Mode so D-pad stays clean) */}
                        {!isTvMode && (
                          <>
                            <div className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  setQuickActionsItem(catalogMatch);
                                }}
                                title="Agregar a lista o más opciones"
                                aria-label={`Opciones para ${entry.title}`}
                                className="w-8 h-8 rounded-full bg-black/70 hover:bg-black text-slate-200 border border-white/15 flex items-center justify-center"
                              >
                                <MoreVertical className="w-4 h-4 text-amber-400" />
                              </button>
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  handleRemoveFromContinueWatching(entry.imdbId);
                                }}
                                title="Quitar de Continuar Viendo"
                                aria-label={`Quitar ${entry.title} de Continuar Viendo`}
                                className="w-8 h-8 rounded-full bg-black/70 hover:bg-rose-950/90 text-slate-200 hover:text-rose-200 border border-white/15 flex items-center justify-center"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setSelectedDetailItem(catalogMatch);
                              }}
                              title="Ver ficha y reseñas IMDb"
                              className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-slate-200 border border-white/15 flex items-center justify-center"
                            >
                              <Info className="w-4 h-4 text-amber-400" />
                            </button>
                          </>
                        )}

                        {/* Bottom-Left Title + Episode Label + Live Next Episode Countdown */}
                        <div className="absolute bottom-3 left-3.5 right-3.5 z-10 flex flex-col gap-0.5">
                          {entry.type === 'series' &&
                            nextEpisodeMap[entry.imdbId.toLowerCase()]?.nextEpisode && (
                              <p className="text-[11px] font-mono text-emerald-300 truncate drop-shadow">
                                Próx. ep:{' '}
                                {nextEpisodeMap[entry.imdbId.toLowerCase()].nextEpisode!.label}
                              </p>
                            )}
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-display text-sm sm:text-base font-bold text-white truncate drop-shadow">
                              {entry.title}
                              {entry.type === 'series' && entry.season && entry.episode
                                ? ` · T${entry.season}E${entry.episode}`
                                : ''}
                            </p>
                            <span className="text-[11px] font-mono tabular-nums text-amber-400 font-semibold shrink-0">
                              {entry.progressPercent}%
                            </span>
                          </div>
                        </div>

                        {/* Bottom Progress Bar */}
                        <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/20">
                          <div
                            className="h-full bg-amber-500"
                            style={{ width: `${entry.progressPercent}%` }}
                          />
                        </div>
                      </LongPressCard>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ROW 2: POPULAR SERVICES (White Brand Cards like Screenshot 1) */}
            <section data-tv-row-section="true" className="flex flex-col gap-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                  Plataformas Populares
                </h2>
                {!isTvMode && selectedServiceFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setSelectedServiceFilter('all')}
                    className="text-xs font-semibold text-amber-400 hover:underline"
                  >
                    Mostrar Todas las Plataformas
                  </button>
                )}
              </div>

              <div
                data-tv-row-group="true"
                className={`flex items-center gap-3.5 sm:gap-4 overflow-x-auto scrollbar-none ${
                  isTvMode ? 'py-3 px-2' : 'pb-2'
                }`}
              >
                {POPULAR_STREAMING_SERVICES.map(service => {
                  const isSelected = selectedServiceFilter === service.id;
                  return (
                    <button
                      key={service.id}
                      type="button"
                      onClick={() =>
                        setSelectedServiceFilter(prev =>
                          prev === service.id ? 'all' : service.id
                        )
                      }
                      className={`h-20 sm:h-24 min-w-[145px] sm:min-w-[175px] px-5 rounded-2xl bg-white hover:bg-slate-100 flex flex-col items-center justify-center gap-1 shadow-lg transition-all shrink-0 ${
                        isSelected ? 'ring-4 ring-amber-500 scale-[1.02]' : ''
                      }`}
                    >
                      <span
                        className="font-display text-xl sm:text-2xl font-extrabold tracking-tight"
                        style={{ color: service.textColor }}
                      >
                        {service.name}
                      </span>
                      <span className="text-[10px] font-medium text-slate-500">
                        {isSelected ? 'Filtro Activo ✓' : service.tagline}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Active Platform Context Indicator */}
            {selectedServiceFilter !== 'all' && (
              <div
                data-tv-row-section="true"
                className="bg-[#11141F] border border-amber-500/40 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Tv className="w-4 h-4 text-amber-400 shrink-0" />
                  <p className="text-xs sm:text-sm text-slate-200">
                    Explorando el catálogo ampliado de{' '}
                    <span className="font-bold text-amber-300">{selectedServiceFilter}</span>
                  </p>
                </div>
                <div data-tv-row-group="true">
                  <button
                    type="button"
                    onClick={() => setSelectedServiceFilter('all')}
                    className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-300 whitespace-nowrap"
                  >
                    Ver todo el catálogo
                  </button>
                </div>
              </div>
            )}

            {/* ROW 3: SOCIAL TRENDING MOVIES (or Platform Movies) */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? 'Películas Trend en Redes'
                  : `Películas en ${selectedServiceFilter}`
              }
              subtitle={
                selectedServiceFilter === 'all'
                  ? 'Lo más viral y comentado en redes sociales esta semana'
                  : `Catálogo completo de cine disponible en ${selectedServiceFilter}`
              }
              badgeLabel={selectedServiceFilter === 'all' ? 'Viral' : selectedServiceFilter}
              badgeTone="rose"
              category="social_trending_movies"
              platform={selectedServiceFilter}
              fallbackItems={trendingMoviesRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: 'Películas Trend en Redes',
                  subtitle: 'Lo más viral y comentado en redes sociales esta semana',
                  category: 'social_trending_movies',
                  fallbackItems: trendingMoviesRow
                })
              }
            />

            {/* ROW 4: SOCIAL TRENDING SERIES (or Platform Series) */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? 'Series Trend en Redes'
                  : `Series en ${selectedServiceFilter}`
              }
              subtitle={
                selectedServiceFilter === 'all'
                  ? 'Series en tendencia global de las que todo el mundo habla'
                  : `Series populares y originales de ${selectedServiceFilter}`
              }
              badgeLabel={selectedServiceFilter === 'all' ? 'Tendencia' : selectedServiceFilter}
              badgeTone="rose"
              category="social_trending_series"
              platform={selectedServiceFilter}
              fallbackItems={trendingSeriesRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: 'Series Trend en Redes',
                  subtitle: 'Series en tendencia global de las que todo el mundo habla',
                  category: 'social_trending_series',
                  fallbackItems: trendingSeriesRow
                })
              }
            />

            {/* ROW 5: NEW MOVIE RELEASES */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? 'Nuevos Estrenos en Películas'
                  : `Estrenos de Cine en ${selectedServiceFilter}`
              }
              subtitle="Lanzamientos recientes listos para ver directamente en El Sitio"
              badgeLabel="Estrenos"
              badgeTone="emerald"
              category="new_releases_movies"
              platform={selectedServiceFilter}
              fallbackItems={trendingMoviesRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: 'Nuevos Estrenos en Películas',
                  subtitle: 'Lanzamientos recientes listos para ver directamente en El Sitio',
                  category: 'new_releases_movies',
                  fallbackItems: trendingMoviesRow
                })
              }
            />

            {/* ROW 6: NEW SERIES RELEASES */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? 'Nuevos Estrenos en Series'
                  : `Series Recientes en ${selectedServiceFilter}`
              }
              subtitle="Temporadas nuevas y estrenos de televisión recién llegados"
              badgeLabel="Nuevo"
              badgeTone="emerald"
              category="new_releases_series"
              platform={selectedServiceFilter}
              fallbackItems={trendingSeriesRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: 'Nuevos Estrenos en Series',
                  subtitle: 'Temporadas nuevas y estrenos de televisión recién llegados',
                  category: 'new_releases_series',
                  fallbackItems: trendingSeriesRow
                })
              }
            />

            {/* ROW 7: TOP IMDB MASTERPIECES (Infinite load 20 -> 40 -> 60 -> 80+...) */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? t.home.topImdb
                  : `Lo Mejor Valorado en ${selectedServiceFilter}`
              }
              subtitle="Clasificación por nota real de IMDb · desliza al final para cargar más títulos"
              badgeLabel="Top IMDb"
              badgeTone="amber"
              category="top_imdb"
              platform={selectedServiceFilter}
              fallbackItems={topImdbRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: t.home.topImdb,
                  subtitle: 'Clasificación por nota real de IMDb con carga continua',
                  category: 'top_imdb',
                  fallbackItems: topImdbRow
                })
              }
            />

            {/* ROW 8: ANIME & ANIMATION */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? t.home.featuredAnime
                  : `Animación y Anime en ${selectedServiceFilter}`
              }
              category="anime"
              platform={selectedServiceFilter}
              fallbackItems={animeRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: t.home.featuredAnime,
                  subtitle: 'Series y películas de animación y anime listas en El Sitio',
                  category: 'anime',
                  fallbackItems: animeRow
                })
              }
            />

            {/* ROW 9: ACTION & ADVENTURE */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? t.home.actionAdventure
                  : `Acción y Aventura en ${selectedServiceFilter}`
              }
              category="action"
              platform={selectedServiceFilter}
              fallbackItems={actionMoviesRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: t.home.actionAdventure,
                  subtitle: 'Películas y series de acción y aventura en vivo',
                  category: 'action',
                  fallbackItems: actionMoviesRow
                })
              }
            />

            {/* ROW 10: SCI-FI & FANTASY */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? t.home.sciFiFuture
                  : `Ciencia Ficción en ${selectedServiceFilter}`
              }
              category="scifi"
              platform={selectedServiceFilter}
              fallbackItems={sciFiRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: t.home.sciFiFuture,
                  subtitle: 'Ciencia ficción, mundos futuros y fantasía',
                  category: 'scifi',
                  fallbackItems: sciFiRow
                })
              }
            />

            {/* ROW 11: COMEDY & ROMANCE */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? t.home.comedyRomance
                  : `Comedia y Romance en ${selectedServiceFilter}`
              }
              category="comedy_romance"
              platform={selectedServiceFilter}
              fallbackItems={comedyRomanceRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: t.home.comedyRomance,
                  subtitle: 'Comedias y películas románticas populares',
                  category: 'comedy_romance',
                  fallbackItems: comedyRomanceRow
                })
              }
            />

            {/* ROW 12: HORROR, THRILLER & MYSTERY */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? t.home.thrillerHorror
                  : `Terror y Thriller en ${selectedServiceFilter}`
              }
              category="horror_thriller"
              platform={selectedServiceFilter}
              fallbackItems={horrorThrillerRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: t.home.thrillerHorror,
                  subtitle: 'Suspense, misterio, terror y thrillers',
                  category: 'horror_thriller',
                  fallbackItems: horrorThrillerRow
                })
              }
            />

            {/* ROW 13: DOCUMENTARIES */}
            <PaginatedSwimlaneRow
              title={
                selectedServiceFilter === 'all'
                  ? t.home.mustWatchDocs
                  : `Documentales en ${selectedServiceFilter}`
              }
              category="documentary"
              platform={selectedServiceFilter}
              fallbackItems={documentaryRow}
              isKidsMode={Boolean(activeProfile?.isKidsMode)}
              isTvMode={isTvMode}
              onSelectMedia={handleSelectLiveMedia}
              onOpenQuickActions={handleQuickActionsLiveMedia}
              onSeeAll={() =>
                setActiveHomeCategory({
                  title: t.home.mustWatchDocs,
                  subtitle: 'Documentales y biografías imprescindibles',
                  category: 'documentary',
                  fallbackItems: documentaryRow
                })
              }
            />

            {/* ROW 14 (LAST): MOVIE SAGAS & FRANCHISES BY IMDB RANKING */}
            {selectedServiceFilter === 'all' && (
              <section data-tv-row-section="true" className="flex flex-col gap-3">
                <div className="flex items-end justify-between gap-3 px-1">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
                        Sagas de Películas por Ranking IMDb
                      </h2>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-wider font-semibold text-amber-300 border-amber-500/35 bg-amber-500/10">
                        <Layers className="w-3 h-3" />
                        <span>{allSagas.length} Sagas</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      Las franquicias mejor valoradas en IMDb primero, desplegables en sus subniveles y trilogías en orden.
                    </p>
                  </div>
                  {!isTvMode && (
                    <button
                      type="button"
                      onClick={() => openSagasSection(null)}
                      className="h-8 px-2.5 sm:px-3 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                    >
                      <span className="hidden sm:inline">Ver todas</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div
                  data-tv-row-group="true"
                  className={`flex items-stretch gap-3.5 sm:gap-4 overflow-x-auto scrollbar-none scroll-smooth ${
                    isTvMode ? 'py-3 px-2' : 'pb-2 pt-0.5'
                  }`}
                >
                  {allSagas.filter(saga =>
                    activeProfile?.isKidsMode ? isItemAllowedInKidsMode(saga.genres) : true
                  ).map((saga, idx) => {
                    const totalEntries = countSagaEntries(saga);
                    const avgRating = getSagaAverageRating(saga);
                    return (
                      <button
                        key={saga.id}
                        type="button"
                        onClick={() => openSagasSection(saga.id)}
                        className="group w-[230px] sm:w-[260px] shrink-0 rounded-2xl bg-[#11141E] hover:bg-[#161B29] border border-slate-800 hover:border-amber-400/70 p-3 flex items-center gap-3 text-left shadow-lg transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                      >
                        <div className="relative shrink-0">
                          <img
                            src={`https://images.metahub.space/poster/medium/${saga.coverImdbId}/img`}
                            alt={saga.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-14 aspect-[2/3] rounded-xl object-cover border border-white/10 bg-slate-900 group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute -top-1.5 -left-1.5 min-w-[22px] h-5 px-1 rounded-md bg-amber-500 text-slate-950 font-mono text-[10px] font-extrabold flex items-center justify-center shadow">
                            #{idx + 1}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1 flex flex-col gap-1">
                          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider">
                            <span className="text-amber-300 font-bold">★ {avgRating.toFixed(1)}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-slate-400 truncate">{saga.category}</span>
                          </div>
                          <p className="font-display text-sm font-bold text-white line-clamp-2 leading-tight group-hover:text-amber-300 transition-colors">
                            {saga.title}
                          </p>
                          <p className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                            {saga.subLevels.length}{' '}
                            {saga.subLevels.length === 1 ? 'nivel' : 'niveles'} · {totalEntries}{' '}
                            títulos
                          </p>
                        </div>
                      </button>
                    );
                  })}

                  {isTvMode && (
                    <button
                      type="button"
                      onClick={() => openSagasSection(null)}
                      className="w-[180px] shrink-0 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border-2 border-dashed border-amber-500/45 p-4 flex flex-col items-center justify-center gap-2 text-center shadow-lg transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                    >
                      <div className="w-10 h-10 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center">
                        <ChevronRight className="w-5 h-5" />
                      </div>
                      <span className="font-display text-sm font-bold text-amber-300">
                        Ver todas las sagas
                      </span>
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* Direct IMDb Link Launcher Bar at the bottom of Home (Mobile & Desktop only; Fire TV has Buscar IMDb in Left Rail) */}
            {!isTvMode && (
              <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <Link2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-sm font-bold text-slate-100">
                      {t.home.imdbBarTitle} ({activeDomain})
                    </h2>
                    <p className="text-xs text-slate-400">{t.home.imdbBarSubtitle}</p>
                  </div>
                </div>

                <form
                  onSubmit={handleQuickImdbBarSubmit}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 max-w-xl"
                >
                  <input
                    type="text"
                    value={quickImdbInput}
                    onChange={e => setQuickImdbInput(e.target.value)}
                    placeholder={t.home.imdbBarPlaceholder}
                    className="flex-1 min-h-[44px] px-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs sm:text-sm text-slate-100 placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={isQuickResolving}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>{isQuickResolving ? t.home.loading : t.home.imdbBarButton}</span>
                  </button>
                </form>
              </section>
            )}
          </div>
        )}

        {/* TAB 2: FULL IMDB CATALOG & GENRE EXPLORER */}
        {activeTab === 'trending' && (
          <div className="flex flex-col gap-7">
            <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div>
                <div className="flex items-center gap-2 text-amber-400 text-xs font-mono tabular-nums mb-2">
                  <Flame className="w-4 h-4" />
                  <span>CATÁLOGO COMPLETO IMDB · CONECTADO A {activeDomain.toUpperCase()}</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-slate-100">
                  Explorar Películas y Series por Género y Valoración IMDb
                </h2>
                <p className="text-sm text-slate-400 mt-1">
                  Toca cualquier póster para ver su sinopsis completa, calificación oficial, comentarios de espectadores en IMDb y reproducirla.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
                  {(
                    [
                      { id: 'all', label: 'Todo' },
                      { id: 'movie', label: 'Películas' },
                      { id: 'series', label: 'Series TV' }
                    ] as const
                  ).map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTypeFilter(t.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        typeFilter === t.id
                          ? 'bg-white text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
                  {(
                    [
                      { id: 'trending', label: 'Tendencia' },
                      { id: 'rating', label: 'Nota IMDb' },
                      { id: 'year', label: 'Año' }
                    ] as const
                  ).map(s => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSortBy(s.id)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        sortBy === s.id
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setIsImdbModalOpen(true)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
                >
                  <Search className="w-4 h-4" />
                  <span>Buscador Global IMDb</span>
                </button>
              </div>
            </div>

            {/* Filter Row (Official IMDb Genres with Live IMDb Sync) */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                data-tv-row-group="true"
                className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
              >
                {ALL_GENRES.map(genre => (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSelectedGenre(genre)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedGenre === genre
                        ? 'bg-white text-slate-950 font-semibold'
                        : 'bg-[#11141E] hover:bg-slate-900 text-slate-400 border border-slate-800'
                    }`}
                  >
                    {genre}
                  </button>
                ))}
              </div>

              <div className="relative min-w-[240px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={catalogSearch}
                  onChange={e => setCatalogSearch(e.target.value)}
                  placeholder="Filtrar por título, actor o ttID..."
                  className="w-full min-h-[40px] pl-9 pr-3.5 py-1.5 bg-[#11141E] border border-slate-800 rounded-full text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-400">
              <span className="flex items-center gap-2">
                {isLoadingGenreItems && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                )}
                <span>
                  {isLoadingGenreItems
                    ? `Cargando catálogo oficial de IMDb${selectedGenre !== 'Todos' ? ` para ${selectedGenre}` : ''}...`
                    : selectedGenre !== 'Todos'
                      ? `Género oficial IMDb: ${selectedGenre} (${filteredCatalog.length}${liveGenreHasMore ? '+' : ''} títulos)`
                      : `Catálogo IMDb (${filteredCatalog.length}${liveGenreHasMore ? '+' : ''} títulos)`}
                </span>
              </span>
            </div>

            {/* Clean Poster Grid matching Flix Vision aesthetic */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-5">
              {filteredCatalog.map(item => (
                <LongPressCard
                  key={item.imdbId}
                  tvImdbId={item.imdbId}
                  ariaLabel={`${item.title} — mantén presionado para agregar o quitar de listas`}
                  onClick={() => handleSelectLiveMedia(item)}
                  onLongPress={() => handleQuickActionsLiveMedia(item)}
                  className="group text-center flex flex-col rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
                >
                  <div className="w-full rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 shadow-lg transition-all">
                    <MediaPoster
                      item={item}
                      aspectClass="aspect-[2/3]"
                      showTvBadge={item.type === 'series'}
                      hideBottomScrim
                    />
                  </div>
                  <p className="font-sans text-xs sm:text-sm font-medium text-slate-100 truncate w-full mt-2 group-hover:text-amber-300">
                    {item.title}
                  </p>
                  <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                    <span>{item.year.slice(0, 4)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
                  </div>
                </LongPressCard>
              ))}
            </div>

            {liveGenreHasMore && !catalogSearch.trim() && (
              <div data-tv-row-group="true" className="flex justify-center pt-4 pb-2">
                <button
                  type="button"
                  onClick={() => void handleLoadMoreExplorerItems()}
                  disabled={isLoadingMoreGenreItems}
                  className="min-h-[48px] px-7 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-extrabold text-sm flex items-center gap-2 shadow-lg transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
                >
                  {isLoadingMoreGenreItems ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Cargando más títulos...</span>
                    </>
                  ) : (
                    <span>Cargar más títulos</span>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2A: ANIME HUB (100% Native TV/Fire Stick Ready Anime Hub -> El Sitio) */}
        {activeTab === 'anime' && (
          <AnimeHubView
            catalog={catalog}
            activeDomain={activeDomain}
            watchProgress={account.watchProgress}
            onSelectMedia={item => setSelectedDetailItem(item)}
            onPlayMedia={(item, season, episode) =>
              setActivePlayerItem({ item, season, episode })
            }
            onAddMediaToCatalog={handleAddMediaToCatalog}
            onOpenQuickActions={item => setQuickActionsItem(item)}
            onOpenImdbSearch={() => setIsImdbModalOpen(true)}
          />
        )}

        {/* TAB 2A-2: NOVELAS Y DRAMAS EN ESPAÑOL (IMDb -> VK VIDEO + PANDRAMA + FIRESTORE SYNC) */}
        {activeTab === 'dramas' && (
          <DramasHubView
            cloudUid={isCloudVaultReady && cloudUser?.emailVerified ? cloudUser.uid : null}
            onCloudSyncActivity={() => setLastCloudSyncAt(new Date().toISOString())}
          />
        )}

        {/* TAB 2B: DEPORTES EN VIVO, MARCADORES Y FUENTES PROPIAS */}
        {activeTab === 'sports' && <SportsHubView isTvMode={isTvMode} />}

        {/* TAB 3: CUSTOM LISTS, CONTINUAR VIENDO & CALENDARIO */}
        {activeTab === 'lists' && (
          <CustomListsView
            initialSection={listsInitialSection}
            lists={account.customLists}
            catalog={profileVisibleCatalog}
            watchProgress={account.watchProgress}
            watchHistory={watchHistory}
            watchedEpisodes={account.watchedEpisodes}
            onPlayMedia={(item, season, episode) =>
              setActivePlayerItem({ item, season, episode })
            }
            onSelectMediaDetail={item => setSelectedDetailItem(item)}
            onAddMediaToCatalog={handleAddMediaToCatalog}
            onCreateList={handleCreateCustomList}
            onDeleteList={handleDeleteCustomList}
            onClearList={handleClearCustomList}
            onToggleItemInList={handleToggleItemInList}
            onRemoveFromContinueWatching={handleRemoveFromContinueWatching}
            onRemoveFromHistory={handleRemoveFromHistory}
            onClearHistory={handleClearHistory}
            onOpenQuickActions={item => setQuickActionsItem(item)}
            onOpenImdbModal={() => setIsImdbModalOpen(true)}
            onOpenRoulette={() => setIsRouletteOpen(true)}
            onSelectPerson={(name, role) => setSelectedPerson({ name, role })}
          />
        )}

        {/* TAB 4: UNIFIED SETTINGS HUB (UI Language, Subtitles, E2EE Sync, Domains & Legal) */}
        {activeTab === 'settings' && (
          <SettingsHubView
            initialSection={settingsSubTab}
            uiPrefs={uiPrefs}
            onUpdateUiPrefs={next => {
              setUiPrefs(next);
              uiPrefsRef.current = next;
              saveStoredUiPreferences(next);
              if (cloudUserRef.current?.uid && cloudUserRef.current.emailVerified) {
                void pushAllStateToFirebase(cloudUserRef.current.uid, accountRef.current, {
                  includeCollections: false
                });
              }
              if (e2eeSecretRef.current) {
                void pushAccountSync(accountRef.current);
              }
            }}
            isTvMode={isTvMode}
            onToggleTvMode={() => setIsTvMode(prev => !prev)}
            onOpenLegalModal={() => setIsLegalModalOpen(true)}
            watchProgressCount={Object.keys(account.watchProgress || {}).length}
            onClearWatchProgress={() => {
              const current = accountRef.current;
              const nowMs = Date.now();
              for (const id of Object.keys(current.watchProgress || {})) {
                recentlyDeletedWatchIdsRef.current.set(id, nowMs);
              }
              prevCloudWatchIdsRef.current.clear();
              if (cloudUserRef.current?.uid && cloudUserRef.current.emailVerified) {
                void clearWatchProgressCloud(cloudUserRef.current.uid).catch(() => {});
              }
              void pushAccountSync({
                ...current,
                watchProgress: {},
                updatedAt: new Date().toISOString()
              });
            }}
            mirrors={mirrors}
            activeDomain={activeDomain}
            autoUpdateEnabled={autoUpdateEnabled}
            lastGlobalProbeAt={lastGlobalProbeAt}
            adShieldLevel={account.adShieldLevel}
            onSelectDomain={handleSelectDomain}
            onToggleAutoUpdate={handleToggleAutoUpdate}
            onProbeAllDomains={handleProbeAllDomains}
            onAddCustomDomain={handleAddCustomDomain}
            onChangeAdShield={handleChangeAdShield}
            account={account}
            currentDeviceName={currentDeviceName}
            currentPlatform={currentPlatform}
            isE2eeUnlocked={Boolean(e2eeSecret)}
            e2eeVersion={e2eeVersion}
            lastE2eeSyncAt={lastE2eeSyncAt}
            syncedSportsCount={localSportsCount}
            syncedAnimeDomain={localAnimeDomain}
            onChangeDeviceProfile={(name, platform) => {
              setCurrentDeviceName(name);
              setCurrentPlatform(platform);
              void pushAccountSync(account, undefined, name, platform);
            }}
            onUnlockOrPairE2ee={handleUnlockOrPairE2ee}
            onLockE2eeSession={() => {
              setE2eeSecret('');
              e2eeSecretRef.current = '';
            }}
            onForceCloudSync={async () => {
              await pullEncryptedVaultIfNewer();
              return await pushAccountSync(accountRef.current);
            }}
            onImportBackupJson={async parsed => {
              const mergedCache = {
                ...extractValidCachedMedia(account.customMediaCache),
                ...extractValidCachedMedia(parsed.customMediaCache)
              };
              const knownIds = new Set<string>([
                ...BUILTIN_CATALOG_IDS,
                ...Object.keys(mergedCache)
              ]);
              const merged: UserVaultAccount = {
                ...account,
                ...parsed,
                pinCode: '',
                customMediaCache: mergedCache,
                watchProgress: {
                  ...account.watchProgress,
                  ...(parsed.watchProgress || {})
                },
                customLists: sanitizeCustomLists(
                  parsed.customLists || account.customLists,
                  knownIds
                ),
                updatedAt: new Date().toISOString()
              };
              setCatalog(buildCatalogFromCache(mergedCache));
              await pushAccountSync(merged);
            }}
            onUpdateAnimeBackupDomain={newDomain => {
              setLocalAnimeDomain(newDomain);
              try {
                localStorage.setItem(ANIME_EXTERNAL_DOMAIN_KEY, newDomain);
                window.dispatchEvent(new CustomEvent('cinestream:local-vault-updated'));
                window.dispatchEvent(new CustomEvent('cinestream:remote-vault-applied'));
              } catch {
                // Ignore storage error
              }
            }}
            cloudUser={cloudUser}
            isAuthReady={isAuthReady}
            isCloudSyncing={isCloudSyncing}
            lastCloudSyncAt={lastCloudSyncAt}
            customSagasCount={customSagas.length}
            cloudError={cloudError}
            onGoogleSignIn={async () => {
              await signInWithGoogle();
            }}
            onGoogleSignOut={async () => {
              await signOutUser();
            }}
            onForceFirebaseSync={async () => {
              if (!cloudUserRef.current?.uid || !cloudUserRef.current.emailVerified) {
                return 'Inicia sesión con Google primero para sincronizar en la nube.';
              }
              return await pushAllStateToFirebase(cloudUserRef.current.uid, accountRef.current, {
                includeCollections: true
              });
            }}
            onOpenTvQrAuth={() => setIsTvQrModalOpen(true)}
            profiles={profilesStore.profiles}
            activeProfileId={profilesStore.activeProfileId}
            onSwitchProfile={handleRequestSwitchProfile}
            onCreateProfile={handleCreateProfile}
            onUpdateProfilePin={handleUpdateProfilePin}
            onToggleProfileKidsMode={handleToggleProfileKidsMode}
            onDeleteProfile={handleDeleteProfile}
            onLockCurrentProfile={() => {
              if (activeProfile?.pinHash) {
                setIsInitialProfileLock(true);
                setPendingUnlockProfileId(activeProfile.id);
              }
            }}
            onPullFromTrakt={async (data: TraktPullResult) => {
              const newMediaItems: MediaItem[] = [];
              const existingIds = new Set(catalog.map(c => c.imdbId));
              const addIfMissing = (m: {
                imdbId: string;
                title: string;
                year: string;
                type: 'movie' | 'series';
              }) => {
                if (existingIds.has(m.imdbId)) return;
                existingIds.add(m.imdbId);
                newMediaItems.push({
                  imdbId: m.imdbId,
                  title: m.title,
                  type: m.type,
                  year: m.year || '2024',
                  imdbRating: '8.0',
                  genres: [m.type === 'series' ? 'Serie TV' : 'Película'],
                  runtime: m.type === 'series' ? '45m / ep' : '2h 00m',
                  synopsis: 'Importado desde tu cuenta personal de Trakt.tv.',
                  cast: 'Catálogo IMDb',
                  posterUrl: `https://images.metahub.space/poster/medium/${m.imdbId}/img`,
                  backdropUrl: `https://images.metahub.space/background/medium/${m.imdbId}/img`,
                  accentTone: 'amber'
                });
              };

              for (const w of data.watchlist) addIfMissing(w);
              for (const m of data.watchedMovies) addIfMissing({ ...m, type: 'movie' });
              for (const s of data.watchedShows) addIfMissing({ ...s, type: 'series' });

              if (newMediaItems.length > 0) {
                handleBatchRegisterCatalogItems(newMediaItems);
              }

              // Merge Watchlist into existing Pendientes/Watchlist list (or create Trakt Watchlist)
              const current = accountRef.current;
              const watchlistIds = data.watchlist.map(w => w.imdbId);
              let nextLists = [...current.customLists];
              if (watchlistIds.length > 0) {
                const targetIdx = nextLists.findIndex(
                  l => /pendiente|watchlist|por ver|trakt/i.test(l.name) || l.id === 'watchlist'
                );
                if (targetIdx >= 0) {
                  const mergedIds = Array.from(
                    new Set([...nextLists[targetIdx].itemIds, ...watchlistIds])
                  );
                  nextLists[targetIdx] = {
                    ...nextLists[targetIdx],
                    itemIds: mergedIds,
                    updatedAt: new Date().toISOString()
                  };
                } else {
                  nextLists = [
                    ...nextLists,
                    {
                      id: `trakt-watchlist-${Date.now()}`,
                      name: 'Trakt Watchlist',
                      description: 'Lista de pendientes importada desde Trakt.tv',
                      iconName: 'bookmark',
                      itemIds: watchlistIds,
                      updatedAt: new Date().toISOString()
                    }
                  ];
                }
              }

              // Merge Watched Episodes from Trakt Shows
              const mergedWatchedEps: Record<string, string[]> = {
                ...(current.watchedEpisodes || {})
              };
              let importedEpCount = 0;
              for (const show of data.watchedShows) {
                if (show.episodes.length === 0) continue;
                const existingSet = new Set(mergedWatchedEps[show.imdbId] || []);
                for (const epKey of show.episodes) {
                  if (!existingSet.has(epKey)) {
                    existingSet.add(epKey);
                    importedEpCount += 1;
                  }
                }
                mergedWatchedEps[show.imdbId] = Array.from(existingSet);
              }

              // Merge Watched Movies + Shows into Watch History
              let updatedHist = [...watchHistoryRef.current];
              for (const m of data.watchedMovies) {
                updatedHist = recordWatchHistoryItem(activeProfileIdRef.current, {
                  imdbId: m.imdbId,
                  title: m.title,
                  type: 'movie',
                  year: m.year || '2024',
                  imdbRating: '8.0',
                  genres: ['Película'],
                  runtime: '2h 00m',
                  synopsis: 'Importado desde Trakt.tv.',
                  cast: 'Catálogo IMDb',
                  posterUrl: `https://images.metahub.space/poster/medium/${m.imdbId}/img`,
                  accentTone: 'amber'
                });
              }
              for (const s of data.watchedShows) {
                updatedHist = recordWatchHistoryItem(activeProfileIdRef.current, {
                  imdbId: s.imdbId,
                  title: s.title,
                  type: 'series',
                  year: s.year || '2024',
                  imdbRating: '8.0',
                  genres: ['Serie TV'],
                  runtime: '45m / ep',
                  synopsis: 'Importado desde Trakt.tv.',
                  cast: 'Catálogo IMDb',
                  posterUrl: `https://images.metahub.space/poster/medium/${s.imdbId}/img`,
                  accentTone: 'amber'
                });
              }
              setWatchHistory(updatedHist);
              saveWatchHistory(activeProfileIdRef.current, updatedHist);

              const nextAccount: UserVaultAccount = {
                ...current,
                customLists: nextLists,
                watchedEpisodes: mergedWatchedEps,
                updatedAt: new Date().toISOString()
              };
              await pushAccountSync(nextAccount);
              if (cloudUserRef.current?.uid && cloudUserRef.current.emailVerified) {
                void pushAllStateToFirebase(cloudUserRef.current.uid, nextAccount, {
                  includeCollections: true
                }).catch(() => {});
              }

              return `Importado de Trakt: ${data.watchlist.length} en pendientes, ${data.watchedMovies.length} películas vistas y ${importedEpCount} episodios marcados.`;
            }}
            getTraktPushPayload={() => {
              const current = accountRef.current;
              const catalogMap = new Map(catalog.map(c => [c.imdbId, c]));
              const watchedMovieIds = Array.from(
                new Set(
                  watchHistoryRef.current
                    .filter(h => h.type === 'movie' && /^tt\d{6,10}$/i.test(h.imdbId))
                    .map(h => h.imdbId)
                )
              );
              const watchlistItems: Array<{ imdbId: string; type: 'movie' | 'series' }> = [];
              const seenWl = new Set<string>();
              for (const list of current.customLists) {
                for (const id of list.itemIds || []) {
                  if (seenWl.has(id) || !/^tt\d{6,10}$/i.test(id)) continue;
                  seenWl.add(id);
                  const found = catalogMap.get(id);
                  watchlistItems.push({
                    imdbId: id,
                    type: found?.type === 'series' ? 'series' : 'movie'
                  });
                }
              }
              return {
                watchedMovieIds,
                watchedEpisodes: current.watchedEpisodes || {},
                watchlistItems
              };
            }}
          />
        )}
      </main>

      {/* Quiet Editorial Footer (Hidden in clean Fire TV Mode & during active video playback) */}
      {!isTvMode && !activePlayerItem && (
      <footer className="max-w-7xl w-full mx-auto px-6 pt-12 pb-6 mt-12 border-t border-slate-800/60 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
        <span>
          {t.footer.tagline} ({activeDomain})
        </span>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => setIsLegalModalOpen(true)}
            className="text-amber-400 hover:text-amber-300 font-semibold flex items-center gap-1.5 transition-colors"
          >
            <Scale className="w-3.5 h-3.5" />
            <span>{t.footer.legalDisclaimer}</span>
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openSettingsSection('domains')}
            className="hover:text-slate-300 transition-colors"
          >
            {t.footer.domainsShortcut} ({activeDomain})
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => openSettingsSection('sync')}
            className="hover:text-slate-300 transition-colors"
          >
            {t.footer.syncShortcut}
          </button>
        </div>
      </footer>
      )}

      {/* Mobile & Android Fixed Bottom Navigation Bar (< md:, hidden in Fire TV Mode & during active video playback) */}
      {!isTvMode && !activePlayerItem && (
      <nav
        aria-label="Navegación móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#07080C]/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-7 items-center min-h-[4rem] pt-1 pb-[calc(0.35rem+env(safe-area-inset-bottom))] px-0.5"
      >
        {(
          [
            { id: 'explore', label: t.nav.explore, icon: Compass },
            { id: 'trending', label: t.nav.mobileImdb, icon: Flame },
            { id: 'anime', label: t.nav.anime, icon: Sparkles },
            { id: 'dramas', label: t.nav.dramas, icon: Tv },
            { id: 'sports', label: t.nav.sports, icon: Trophy },
            { id: 'lists', label: t.nav.mobileLists, icon: Bookmark },
            { id: 'settings', label: t.nav.settings, icon: Settings }
          ] as const
        ).map(tab => {
          const IconComp = tab.icon;
          const isCurrent = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'settings') {
                  openSettingsSection('general');
                } else {
                  if (tab.id === 'explore') {
                    setActiveHomeCategory(null);
                    setActiveSagasView({ open: false, initialSagaId: null });
                  }
                  if (tab.id === 'lists') setListsInitialSection('continue');
                  setActiveTab(tab.id);
                }
              }}
              className={`min-h-[46px] min-w-0 px-0.5 flex flex-col items-center justify-center rounded-xl transition-colors ${
                isCurrent ? 'text-amber-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <IconComp className="w-[18px] h-[18px] shrink-0" />
              <span className="text-[9px] leading-tight tracking-tight mt-1 whitespace-nowrap truncate max-w-full">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
      )}

      {/* What To Watch Today Roulette & Couple Vote Modal (Mounted below Detail/Player so Back returns smoothly) */}
      {isRouletteOpen && (
        <WhatToWatchModal
          catalog={profileVisibleCatalog}
          customLists={account.customLists}
          watchedIds={watchedImdbIds}
          isKidsMode={Boolean(activeProfile?.isKidsMode)}
          onClose={() => setIsRouletteOpen(false)}
          onPlayMedia={item => setActivePlayerItem({ item })}
          onSelectMediaDetail={item => setSelectedDetailItem(item)}
        />
      )}

      {/* Direct IMDb Link & Live Search Modal (Kept mounted below Detail/Player so Back preserves search & scroll) */}
      {isImdbModalOpen && (
        <ImdbResolverModal
          activeDomain={activeDomain}
          onClose={() => setIsImdbModalOpen(false)}
          onAddMediaToCatalog={handleAddMediaToCatalog}
          onPlayMedia={(item, season, episode) => {
            setActivePlayerItem({ item, season, episode });
          }}
          onSelectDetailMedia={item => {
            setSelectedDetailItem(item);
          }}
        />
      )}

      {/* IMDb Detail Sheet Modal (Synopsis, Trailer, Gallery, IMDb Rating, Episodes, Reviews & Similar) */}
      {selectedDetailItem && (
        <MediaDetailModal
          item={selectedDetailItem}
          activeDomain={activeDomain}
          watchProgress={account.watchProgress[selectedDetailItem.imdbId]}
          watchedEpisodeKeys={account.watchedEpisodes?.[selectedDetailItem.imdbId] || []}
          customLists={account.customLists}
          catalog={profileVisibleCatalog}
          sagas={allSagas}
          uiLanguage={uiPrefs.uiLanguage}
          onClose={() => setSelectedDetailItem(null)}
          onPlayMedia={(item, season, episode) => {
            setSelectedDetailItem(null);
            setActivePlayerItem({ item, season, episode });
          }}
          onToggleItemInList={handleToggleItemInList}
          onToggleEpisodeWatched={handleToggleEpisodeWatched}
          onSendToTv={handleSendToTv}
          onUpdateCatalogItem={handleAddMediaToCatalog}
          onRegisterCatalogItems={handleBatchRegisterCatalogItems}
          onSelectMedia={nextItem => setSelectedDetailItem(nextItem)}
          onOpenQuickActions={nextItem => setQuickActionsItem(nextItem)}
          onSelectPerson={(name, role) => setSelectedPerson({ name, role })}
        />
      )}

      {/* Person Profile Modal (Wikipedia Bio + In-App Article Reader + Live Filmography) */}
      {selectedPerson && (
        <PersonProfileModal
          personName={selectedPerson.name}
          roleHint={selectedPerson.role}
          catalog={catalog}
          watchProgress={account.watchProgress}
          uiLanguage={uiPrefs.uiLanguage}
          onClose={() => setSelectedPerson(null)}
          onSelectProduction={prod => {
            handleAddMediaToCatalog(prod);
            setSelectedPerson(null);
            setSelectedDetailItem(prod);
          }}
          onPlayProduction={prod => {
            handleAddMediaToCatalog(prod);
            setSelectedPerson(null);
            setSelectedDetailItem(null);
            const prog = account.watchProgress[prod.imdbId];
            setActivePlayerItem({ item: prod, season: prog?.season, episode: prog?.episode });
          }}
          onOpenQuickActions={prod => setQuickActionsItem(prod)}
        />
      )}

      {/* Legal Disclaimer Modal */}
      {isLegalModalOpen && (
        <LegalDisclaimerModal
          activeDomain={activeDomain}
          onClose={() => setIsLegalModalOpen(false)}
        />
      )}

      {/* Offline Status Toast (PWA Compliance) */}
      <OfflineIndicator />

      {/* Active VidSrc Cinema Player Modal (with Subtitles & Translation) */}
      {activePlayerItem && (() => {
        const savedProg = account.watchProgress[activePlayerItem.item.imdbId];
        const requestedSeason = activePlayerItem.season;
        const requestedEpisode = activePlayerItem.episode;
        const isDifferentEpisode =
          activePlayerItem.item.type === 'series' &&
          savedProg &&
          ((requestedSeason !== undefined && savedProg.season !== requestedSeason) ||
            (requestedEpisode !== undefined && savedProg.episode !== requestedEpisode));
        const isAlreadyCompleted = Boolean(savedProg && savedProg.progressPercent >= 95);
        const usableElapsed =
          activePlayerItem.startFromZero || !savedProg || isDifferentEpisode || isAlreadyCompleted
            ? 0
            : Math.max(0, savedProg.elapsedSeconds || 0);
        const computedInitialProgress: WatchProgressEntry | undefined =
          requestedSeason !== undefined || requestedEpisode !== undefined
            ? {
                imdbId: activePlayerItem.item.imdbId,
                title: activePlayerItem.item.title,
                type: activePlayerItem.item.type,
                season: requestedSeason ?? savedProg?.season ?? 1,
                episode: requestedEpisode ?? savedProg?.episode ?? 1,
                episodeTitle: isDifferentEpisode ? undefined : savedProg?.episodeTitle,
                progressPercent: usableElapsed > 0 ? savedProg?.progressPercent || 0 : 0,
                elapsedSeconds: usableElapsed,
                durationSeconds: savedProg?.durationSeconds || 3600,
                updatedAt: savedProg?.updatedAt || new Date().toISOString(),
                deviceLabel: savedProg?.deviceLabel || currentDeviceName,
                posterUrl: activePlayerItem.item.posterUrl,
                year: activePlayerItem.item.year,
                imdbRating: activePlayerItem.item.imdbRating
              }
            : savedProg
              ? {
                  ...savedProg,
                  elapsedSeconds: usableElapsed,
                  progressPercent: usableElapsed > 0 ? savedProg.progressPercent : 0
                }
              : undefined;

        return (
        <CinemaPlayerModal
          key={`${activePlayerItem.item.imdbId}-${requestedSeason ?? 's'}-${requestedEpisode ?? 'e'}-${activePlayerItem.startFromZero ? '0' : 'r'}`}
          item={activePlayerItem.item}
          activeDomain={activeDomain}
          mirrors={mirrors}
          adShieldLevel={account.adShieldLevel}
          defaultSubtitleLang={uiPrefs.subtitleLanguage}
          defaultDsLang={uiPrefs.subtitleDsLang}
          defaultSubFontSize={uiPrefs.subtitleFontSize}
          subtitleStyle={uiPrefs.subtitleStyle}
          onChangeSubtitleStyle={(nextStyle: SubtitleAppearance) => {
            const nextPrefs: UserUiPreferences = {
              ...uiPrefsRef.current,
              subtitleFontSize: nextStyle.fontSize,
              subtitleStyle: nextStyle
            };
            setUiPrefs(nextPrefs);
            uiPrefsRef.current = nextPrefs;
            saveStoredUiPreferences(nextPrefs);
            if (cloudUserRef.current?.uid && cloudUserRef.current.emailVerified) {
              void pushAllStateToFirebase(cloudUserRef.current.uid, accountRef.current, {
                includeCollections: false
              });
            }
            if (e2eeSecretRef.current) {
              void pushAccountSync(accountRef.current);
            }
          }}
          initialProgress={computedInitialProgress}
          deviceLabel={currentDeviceName}
          isTvMode={isTvMode}
          onClose={() => {
            setAccount({ ...accountRef.current });
            setActivePlayerItem(null);
          }}
          onChangeDomain={handleSelectDomain}
          onAutoRotateDomain={handleProbeAllDomains}
          onChangeAdShield={handleChangeAdShield}
          onSaveProgress={handleSaveWatchProgress}
          onToggleListMembership={handleToggleItemInList}
          watchedEpisodeKeys={account.watchedEpisodes?.[activePlayerItem.item.imdbId] || []}
          onToggleEpisodeWatched={handleToggleEpisodeWatched}
          favoriteListId={favoriteList?.id}
          isFavorite={Boolean(favoriteList?.itemIds.includes(activePlayerItem.item.imdbId))}
          catalog={profileVisibleCatalog}
          sagas={allSagas}
          onSelectSimilarMedia={nextItem => {
            handleAddMediaToCatalog(nextItem);
            setActivePlayerItem(null);
            setSelectedDetailItem(nextItem);
          }}
          onPlaySimilarMedia={nextItem => {
            handleAddMediaToCatalog(nextItem);
            const prog = account.watchProgress[nextItem.imdbId];
            setActivePlayerItem({
              item: nextItem,
              season: prog?.season,
              episode: prog?.episode
            });
          }}
          onOpenQuickActions={nextItem => {
            handleAddMediaToCatalog(nextItem);
            setQuickActionsItem(nextItem);
          }}
          onRegisterCatalogItems={handleBatchRegisterCatalogItems}
        />
        );
      })()}

      {/* Long-Press / Right-Click / Fire TV Menu Quick Actions Sheet */}
      {quickActionsItem && (
        <MediaQuickActionsSheet
          item={quickActionsItem}
          lists={account.customLists}
          watchProgress={account.watchProgress[quickActionsItem.imdbId]}
          isTvMode={isTvMode}
          onClose={() => setQuickActionsItem(null)}
          onPlay={(item, season, episode) => setActivePlayerItem({ item, season, episode })}
          onPlayFromStart={(item, season, episode) =>
            setActivePlayerItem({ item, season, episode, startFromZero: true })
          }
          onOpenDetails={item => setSelectedDetailItem(item)}
          onToggleItemInList={handleToggleItemInList}
          onCreateListAndAdd={handleCreateListAndAdd}
          onRemoveFromContinueWatching={handleRemoveFromContinueWatching}
          onSendToTv={handleSendToTv}
        />
      )}

      {/* Fire TV Stick QR Code Google Linking Modal (Displayed on TV) */}
      {isTvQrModalOpen && (
        <TvQrDisplayModal
          onClose={() => setIsTvQrModalOpen(false)}
          onSuccess={() => setIsTvQrModalOpen(false)}
        />
      )}

      {/* Phone Approval Modal when scanning Fire TV QR (`/?tvLink=CODE`) */}
      {phoneTvLinkCode && (
        <TvQrPhoneApproveModal
          code={phoneTvLinkCode}
          onClose={closePhoneTvLinkModal}
        />
      )}

      {/* Local Profile PIN Lock Modal */}
      {pendingUnlockProfileId &&
        (() => {
          const targetProfile = profilesStore.profiles.find(p => p.id === pendingUnlockProfileId);
          if (!targetProfile || !targetProfile.pinHash) return null;
          return (
            <ProfileLockModal
              profile={targetProfile}
              canCancel={!isInitialProfileLock}
              onUnlocked={() => applyProfileSwitchImmediate(targetProfile)}
              onCancel={() => setPendingUnlockProfileId(null)}
            />
          );
        })()}

      {/* In-App Confirmation Modal for Destructive Actions (Continuar Viendo & Lists) */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          onClick={() => setPendingConfirm(null)}
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-sm bg-[#121622] border border-slate-700/80 rounded-2xl p-5 shadow-2xl flex flex-col gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-rose-400" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="confirm-modal-title"
                  className="font-display text-base font-bold text-white leading-snug"
                >
                  {pendingConfirm.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                  {pendingConfirm.message}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingConfirm(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-semibold transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingConfirm.onConfirm;
                  setPendingConfirm(null);
                  action();
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold transition-colors"
              >
                {pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
