import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  FastForward,
  Film,
  Globe,
  Info,
  ListVideo,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Rewind,
  RotateCcw,
  Search,
  Server,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Tv,
  Volume2,
  VolumeX,
  X,
  ZoomIn
} from 'lucide-react';
import {
  clearDramaUnavailableCloud,
  deleteDramaListCloud,
  deleteDramaProgressCloud,
  deleteDramaUnavailableCloud,
  subscribeDramasCloudSync,
  SyncedDramaListRecord,
  SyncedDramaProgressRecord,
  SyncedDramaUnavailableRecord,
  updateDramaPlaybackPositionCloud,
  upsertDramaListCloud,
  upsertDramaProgressCloud,
  upsertDramaUnavailableCloud
} from '../utils/cloudSync';

// ============================================================================
// TYPES
// ============================================================================

interface ImdbNovelaItem {
  imdbId: string;
  title: string;
  originalTitle: string;
  year: string;
  endYear?: string;
  rating: string;
  votes: number;
  poster: string;
  countryCode: string;
  countryLabel: string;
  genres: string[];
  synopsis: string;
}

interface ImdbNovelaSection {
  id: string;
  region: 'mx' | 'tr' | 'latam';
  title: string;
  subtitle: string;
  items: ImdbNovelaItem[];
}

interface VkAlbumSummary {
  ownerId: number;
  albumId: number;
  title: string;
  channel: string;
  count: number;
  thumbnail: string;
  mayHaveForeignSubs?: boolean;
}

interface VkVideoSummary {
  key: string;
  ownerId: number;
  videoId: number;
  title: string;
  channel: string;
  durationSec: number;
  duration: string;
  thumbnail: string;
  embedUrl: string;
  date?: number;
  mayHaveForeignSubs?: boolean;
}

interface PandramaItemSummary {
  id: number;
  slug: string;
  title: string;
  originalTitle?: string;
  poster: string;
  backdrop?: string;
  year: string;
  rating: string;
  country: string;
  episodesCount: number;
  hasSpanishAudio: boolean;
  status: string;
  synopsis: string;
  tmdbId?: number;
  imdbId?: string;
}

interface PandramaSection {
  slug: string;
  title: string;
  subtitle: string;
  items: PandramaItemSummary[];
}

interface PandramaEpisode {
  id: number;
  season: number;
  episode: number;
  name: string;
  description: string;
  poster?: string;
  runtime?: number;
  videoId: number;
}

interface PandramaEmbedSource {
  id: number;
  embedUrl: string;
  serverLabel: string;
  languageLabel: string;
  languageCode: string;
  isDub: boolean;
  clean: boolean;
  priority: number;
}

interface DramaProgressEntry {
  key: string;
  source: 'imdb_novela' | 'pandrama';
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  lastEpisodeLabel: string;
  lastEpisodeNumber: number;
  lastVideoId?: string;
  lastAlbumKey?: string;
  elapsedSeconds?: number;
  durationSeconds?: number;
  imdbItem?: ImdbNovelaItem;
  watchedEpisodes: string[];
  updatedAt: number;
}

interface UnavailableNovelaEntry {
  imdbId: string;
  novela: ImdbNovelaItem;
  checkedAt: number;
}

interface DramaSavedListItem {
  key: string; // 'novela:<imdbId>' | 'dorama:<slug>'
  kind: 'novela' | 'dorama';
  title: string;
  subtitle: string;
  poster: string;
  rating: string;
  year: string;
  novela?: ImdbNovelaItem;
  dorama?: PandramaItemSummary;
  addedAt: number;
}

interface DramaUserList {
  id: string;
  name: string;
  isDefault?: boolean;
  items: DramaSavedListItem[];
}

interface ConfirmDialogState {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

type DramaSectionTab = 'novelas' | 'doramas' | 'listas';
type NovelaRegionFilter = 'all' | 'mx' | 'tr' | 'latam';

const DRAMAS_PROGRESS_KEY = 'cinestream_dramas_progress_v2';
const DRAMAS_UNAVAILABLE_KEY = 'cinestream_dramas_unavailable_v1';
const DRAMAS_LISTS_KEY = 'cinestream_dramas_lists_v1';

const DEFAULT_DRAMA_LISTS: DramaUserList[] = [
  { id: 'favoritas', name: 'Favoritas', isDefault: true, items: [] },
  { id: 'por_ver', name: 'Por ver', isDefault: true, items: [] },
  { id: 'terminadas', name: 'Terminadas', isDefault: true, items: [] }
];

const QUICK_NOVELA_SUGGESTIONS = [
  'Las hijas de la Señora García',
  'La desalmada',
  'Rubí',
  'Teresa',
  'Tierra amarga',
  'Hercai',
  'Yo soy Betty, la fea',
  'El amor no tiene receta',
  'Cabo',
  'Pasión de gavilanes'
];

const QUICK_PANDRAMA_SUGGESTIONS = [
  'La corona perfecta',
  'Goblin',
  'Belleza verdadera',
  'Almas gemelas',
  'Propuesta laboral'
];

function ensureVkJsApiUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('js_api')) {
      parsed.searchParams.set('js_api', '1');
    }
    return parsed.toString();
  } catch {
    return rawUrl.includes('js_api=')
      ? rawUrl
      : `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}js_api=1`;
  }
}

function formatDramaClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function loadDramaProgress(): Record<string, DramaProgressEntry> {
  try {
    const raw = localStorage.getItem(DRAMAS_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDramaProgress(map: Record<string, DramaProgressEntry>) {
  try {
    localStorage.setItem(DRAMAS_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function loadUnavailableNovelas(): Record<string, UnavailableNovelaEntry> {
  try {
    const raw = localStorage.getItem(DRAMAS_UNAVAILABLE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveUnavailableNovelas(map: Record<string, UnavailableNovelaEntry>) {
  try {
    localStorage.setItem(DRAMAS_UNAVAILABLE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function loadDramaUserLists(): DramaUserList[] {
  try {
    const raw = localStorage.getItem(DRAMAS_LISTS_KEY);
    if (!raw) return DEFAULT_DRAMA_LISTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_DRAMA_LISTS;
    return parsed.filter((l: any) => l && typeof l.id === 'string' && typeof l.name === 'string' && Array.isArray(l.items));
  } catch {
    return DEFAULT_DRAMA_LISTS;
  }
}

function saveDramaUserLists(lists: DramaUserList[]) {
  try {
    localStorage.setItem(DRAMAS_LISTS_KEY, JSON.stringify(lists));
  } catch {
    // Ignore storage quota errors
  }
}

function formatCheckedAgo(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Revisada hace un momento';
  if (diffMin < 60) return `Revisada hace ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Revisada hace ${diffHr} h`;
  const diffDay = Math.floor(diffHr / 24);
  return `Revisada hace ${diffDay} d`;
}

// ============================================================================
// MAIN HUB COMPONENT (IMDb Official Novelas -> VK Video + Pandrama Doramas)
// ============================================================================

export interface DramasHubViewProps {
  cloudUid?: string | null;
  onCloudSyncActivity?: () => void;
}

export const DramasHubView: React.FC<DramasHubViewProps> = ({
  cloudUid = null,
  onCloudSyncActivity
}) => {
  const [activeTab, setActiveTab] = useState<DramaSectionTab>('novelas');
  const [progressMap, setProgressMap] = useState<Record<string, DramaProgressEntry>>(() =>
    loadDramaProgress()
  );
  const [unavailableMap, setUnavailableMap] = useState<Record<string, UnavailableNovelaEntry>>(() =>
    loadUnavailableNovelas()
  );
  const [userLists, setUserLists] = useState<DramaUserList[]>(() => loadDramaUserLists());
  const progressMapRef = useRef(progressMap);
  const unavailableMapRef = useRef(unavailableMap);
  const userListsRef = useRef(userLists);
  const cloudUidRef = useRef<string | null>(cloudUid);
  const onCloudSyncActivityRef = useRef(onCloudSyncActivity);
  useEffect(() => {
    progressMapRef.current = progressMap;
  }, [progressMap]);
  useEffect(() => {
    unavailableMapRef.current = unavailableMap;
  }, [unavailableMap]);
  useEffect(() => {
    userListsRef.current = userLists;
  }, [userLists]);
  useEffect(() => {
    cloudUidRef.current = cloudUid;
  }, [cloudUid]);
  useEffect(() => {
    onCloudSyncActivityRef.current = onCloudSyncActivity;
  }, [onCloudSyncActivity]);
  const [selectedListId, setSelectedListId] = useState<string>('favoritas');
  const [newListName, setNewListName] = useState('');
  const [showListPickerInModal, setShowListPickerInModal] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [showUnavailableView, setShowUnavailableView] = useState(false);
  const [batchChecking, setBatchChecking] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [batchDoneSummary, setBatchDoneSummary] = useState<string | null>(null);
  const [newlyRestoredItems, setNewlyRestoredItems] = useState<ImdbNovelaItem[]>([]);
  const [checkingSingleId, setCheckingSingleId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Tab 1: IMDb Official Novelas Catalog State
  const [imdbHomeLoading, setImdbHomeLoading] = useState(true);
  const [imdbHomeLoaded, setImdbHomeLoaded] = useState(false);
  const [imdbHomeError, setImdbHomeError] = useState<string | null>(null);
  const [imdbSections, setImdbSections] = useState<ImdbNovelaSection[]>([]);
  const [regionFilter, setRegionFilter] = useState<NovelaRegionFilter>('all');

  const [novelaSearchInput, setNovelaSearchInput] = useState('');
  const [novelaSearching, setNovelaSearching] = useState(false);
  const [novelaSearchError, setNovelaSearchError] = useState<string | null>(null);
  const [novelaSearchQueryDone, setNovelaSearchQueryDone] = useState('');
  const [novelaSearchItems, setNovelaSearchItems] = useState<ImdbNovelaItem[]>([]);

  // Tab 2: Pandrama Doramas State
  const [pdHomeLoading, setPdHomeLoading] = useState(false);
  const [pdHomeLoaded, setPdHomeLoaded] = useState(false);
  const [pdHomeError, setPdHomeError] = useState<string | null>(null);
  const [pdSections, setPdSections] = useState<PandramaSection[]>([]);
  const [pdOnlyLatino, setPdOnlyLatino] = useState(false);

  const [pdSearchInput, setPdSearchInput] = useState('');
  const [pdSearching, setPdSearching] = useState(false);
  const [pdSearchError, setPdSearchError] = useState<string | null>(null);
  const [pdSearchQueryDone, setPdSearchQueryDone] = useState('');
  const [pdSearchItems, setPdSearchItems] = useState<PandramaItemSummary[]>([]);

  // Active Novela (IMDb Detail + Smart VK Playback) Modal State
  const [activeNovelaModal, setActiveNovelaModal] = useState<{
    novela: ImdbNovelaItem;
    matchingVk: boolean;
    matchError: string | null;
    available: boolean;
    albums: VkAlbumSummary[];
    standaloneVideos: VkVideoSummary[];
    selectedSourceKey: string; // 'album:<ownerId>_<albumId>' or 'standalone'
    loadingEpisodes: boolean;
    episodesError: string | null;
    episodes: VkVideoSummary[];
    currentIndex: number;
  } | null>(null);
  const [novelaEpisodeFilter, setNovelaEpisodeFilter] = useState('');

  // Active Pandrama Modal State
  const [activePdModal, setActivePdModal] = useState<{
    slug: string;
    summary: PandramaItemSummary;
    audioLanguages: string[];
    episodes: PandramaEpisode[];
    currentEpisodeIndex: number;
    loadingTitle: boolean;
    titleError: string | null;
    sources: PandramaEmbedSource[];
    selectedSourceId: number | null;
    loadingSources: boolean;
    sourcesError: string | null;
  } | null>(null);

  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const markImageBroken = useCallback((url: string) => {
    setBrokenImages((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  }, []);

  const toSyncedProgressRecord = useCallback((entry: DramaProgressEntry): SyncedDramaProgressRecord => {
    return {
      key: entry.key,
      source: entry.source,
      itemId: entry.id,
      title: entry.title,
      subtitle: entry.subtitle || '',
      thumbnail: entry.thumbnail || '',
      lastEpisodeLabel: entry.lastEpisodeLabel || '',
      lastEpisodeNumber: entry.lastEpisodeNumber || 1,
      lastVideoId: entry.lastVideoId || '',
      lastAlbumKey: entry.lastAlbumKey || '',
      elapsedSeconds: Math.max(0, Math.floor(entry.elapsedSeconds || 0)),
      durationSeconds: Math.max(0, Math.floor(entry.durationSeconds || 0)),
      watchedEpisodes: entry.watchedEpisodes || [],
      year: entry.imdbItem?.year || '',
      rating: entry.imdbItem?.rating || '',
      countryCode: entry.imdbItem?.countryCode || '',
      countryLabel: entry.imdbItem?.countryLabel || '',
      originalTitle: entry.imdbItem?.originalTitle || '',
      updatedAtMs: entry.updatedAt || Date.now()
    };
  }, []);

  const toSyncedListRecord = useCallback((list: DramaUserList): SyncedDramaListRecord => {
    return {
      id: list.id,
      name: list.name,
      isDefault: Boolean(list.isDefault),
      items: list.items.slice(0, 150).map((item) => ({
        key: item.key,
        kind: item.kind,
        title: item.title,
        subtitle: item.subtitle || '',
        poster: item.poster || '',
        rating: item.rating || '',
        year: item.year || '',
        itemId: item.kind === 'novela' ? item.novela?.imdbId || item.key.replace(/^novela:/, '') : item.dorama?.slug || item.key.replace(/^dorama:/, ''),
        countryCode: item.novela?.countryCode || '',
        originalTitle: item.novela?.originalTitle || '',
        hasSpanishAudio: Boolean(item.dorama?.hasSpanishAudio),
        addedAt: item.addedAt || Date.now()
      }))
    };
  }, []);

  const toSyncedUnavailableRecord = useCallback((entry: UnavailableNovelaEntry): SyncedDramaUnavailableRecord => {
    return {
      imdbId: entry.imdbId,
      title: entry.novela.title,
      originalTitle: entry.novela.originalTitle || '',
      year: entry.novela.year || '',
      rating: entry.novela.rating || '',
      poster: entry.novela.poster || '',
      countryCode: entry.novela.countryCode || '',
      countryLabel: entry.novela.countryLabel || '',
      checkedAtMs: entry.checkedAt || Date.now()
    };
  }, []);

  // Real-time Firebase Firestore sync for Dramas video position, personal lists & unavailable novelas
  const seededProgressUidRef = useRef<string | null>(null);
  const seededListsUidRef = useRef<string | null>(null);
  const seededUnavailUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!cloudUid) return;

    const unsubscribe = subscribeDramasCloudSync(cloudUid, {
      onProgressChanged: (cloudRecords) => {
        if (cloudRecords.length === 0 && seededProgressUidRef.current !== cloudUid) {
          seededProgressUidRef.current = cloudUid;
          const localEntries = Object.values(progressMapRef.current).slice(0, 80);
          if (localEntries.length > 0) {
            window.setTimeout(() => {
              void Promise.all(
                localEntries.map((entry) =>
                  upsertDramaProgressCloud(cloudUid, toSyncedProgressRecord(entry)).catch(() => {})
                )
              );
            }, 0);
          }
          return;
        }
        seededProgressUidRef.current = cloudUid;

        setProgressMap((prev) => {
          const next: Record<string, DramaProgressEntry> = {};
          for (const rec of cloudRecords) {
            const localPrev = prev[rec.key];
            const rebuiltImdb: ImdbNovelaItem | undefined =
              rec.source === 'imdb_novela'
                ? localPrev?.imdbItem || {
                    imdbId: rec.itemId,
                    title: rec.title,
                    originalTitle: rec.originalTitle || rec.title,
                    year: rec.year || '',
                    rating: rec.rating || '',
                    votes: 0,
                    poster: rec.thumbnail || '',
                    countryCode: rec.countryCode || 'MX',
                    countryLabel: rec.countryLabel || rec.subtitle.split('·')[0]?.trim() || 'Novela',
                    genres: ['Drama'],
                    synopsis: ''
                  }
                : undefined;

            const merged: DramaProgressEntry = {
              key: rec.key,
              source: rec.source,
              id: rec.itemId,
              title: rec.title,
              subtitle: rec.subtitle,
              thumbnail: rec.thumbnail,
              lastEpisodeLabel: rec.lastEpisodeLabel,
              lastEpisodeNumber: rec.lastEpisodeNumber,
              lastVideoId: rec.lastVideoId,
              lastAlbumKey: rec.lastAlbumKey,
              elapsedSeconds: rec.elapsedSeconds,
              durationSeconds: rec.durationSeconds,
              imdbItem: rebuiltImdb,
              watchedEpisodes: rec.watchedEpisodes,
              updatedAt: rec.updatedAtMs
            };
            next[rec.key] = merged;
          }
          saveDramaProgress(next);
          return next;
        });
      },
      onListsChanged: (cloudLists) => {
        if (cloudLists.length === 0 && seededListsUidRef.current !== cloudUid) {
          seededListsUidRef.current = cloudUid;
          const localLists = userListsRef.current;
          const hasAnyLocalData = localLists.some((l) => !l.isDefault || l.items.length > 0);
          if (hasAnyLocalData) {
            window.setTimeout(() => {
              void Promise.all(
                localLists.map((l) =>
                  upsertDramaListCloud(cloudUid, toSyncedListRecord(l)).catch(() => {})
                )
              );
            }, 0);
          }
          return;
        }
        seededListsUidRef.current = cloudUid;

        const mapped = new Map<string, DramaUserList>();
        for (const def of DEFAULT_DRAMA_LISTS) {
          mapped.set(def.id, { ...def, items: [] });
        }
        for (const cl of cloudLists) {
          const items: DramaSavedListItem[] = cl.items.map((raw) => {
            if (raw.kind === 'dorama') {
              const slug = raw.itemId || raw.key.replace(/^dorama:/, '');
              return {
                key: raw.key,
                kind: 'dorama',
                title: raw.title,
                subtitle: raw.subtitle,
                poster: raw.poster,
                rating: raw.rating,
                year: raw.year,
                dorama: {
                  id: 0,
                  slug,
                  title: raw.title,
                  poster: raw.poster,
                  backdrop: raw.poster,
                  year: raw.year,
                  rating: raw.rating,
                  country: raw.subtitle || 'Asia',
                  episodesCount: 0,
                  hasSpanishAudio: raw.hasSpanishAudio,
                  status: '',
                  synopsis: ''
                },
                addedAt: raw.addedAt
              };
            }
            const imdbId = raw.itemId || raw.key.replace(/^novela:/, '');
            return {
              key: raw.key,
              kind: 'novela',
              title: raw.title,
              subtitle: raw.subtitle,
              poster: raw.poster,
              rating: raw.rating,
              year: raw.year,
              novela: {
                imdbId,
                title: raw.title,
                originalTitle: raw.originalTitle || raw.title,
                year: raw.year,
                rating: raw.rating,
                votes: 0,
                poster: raw.poster,
                countryCode: raw.countryCode || 'MX',
                countryLabel: raw.subtitle || 'Novela',
                genres: ['Drama'],
                synopsis: ''
              },
              addedAt: raw.addedAt
            };
          });
          mapped.set(cl.id, {
            id: cl.id,
            name: cl.name,
            isDefault: cl.isDefault || DEFAULT_DRAMA_LISTS.some((d) => d.id === cl.id),
            items
          });
        }
        const ordered = [
          ...DEFAULT_DRAMA_LISTS.map((d) => mapped.get(d.id)!),
          ...Array.from(mapped.values()).filter((l) => !DEFAULT_DRAMA_LISTS.some((d) => d.id === l.id))
        ];
        setUserLists(ordered);
        saveDramaUserLists(ordered);
      },
      onUnavailableChanged: (cloudEntries) => {
        if (cloudEntries.length === 0 && seededUnavailUidRef.current !== cloudUid) {
          seededUnavailUidRef.current = cloudUid;
          const localUnavail = Object.values(unavailableMapRef.current).slice(0, 120);
          if (localUnavail.length > 0) {
            window.setTimeout(() => {
              void Promise.all(
                localUnavail.map((u) =>
                  upsertDramaUnavailableCloud(cloudUid, toSyncedUnavailableRecord(u)).catch(() => {})
                )
              );
            }, 0);
          }
          return;
        }
        seededUnavailUidRef.current = cloudUid;

        const next: Record<string, UnavailableNovelaEntry> = {};
        for (const rec of cloudEntries) {
          next[rec.imdbId] = {
            imdbId: rec.imdbId,
            checkedAt: rec.checkedAtMs,
            novela: {
              imdbId: rec.imdbId,
              title: rec.title,
              originalTitle: rec.originalTitle || rec.title,
              year: rec.year || '',
              rating: rec.rating || '',
              votes: 0,
              poster: rec.poster || '',
              countryCode: rec.countryCode || 'MX',
              countryLabel: rec.countryLabel || 'Novela',
              genres: ['Drama'],
              synopsis: ''
            }
          };
        }
        setUnavailableMap(next);
        saveUnavailableNovelas(next);
      },
      onSyncActivity: () => {
        onCloudSyncActivityRef.current?.();
      }
    });

    return () => {
      unsubscribe();
    };
  }, [cloudUid, toSyncedProgressRecord, toSyncedListRecord, toSyncedUnavailableRecord]);

  const recordProgress = useCallback(
    (entry: Omit<DramaProgressEntry, 'watchedEpisodes' | 'updatedAt'>, watchedToken?: string) => {
      let computedEntry: DramaProgressEntry | null = null;
      setProgressMap((prev) => {
        const existing = prev[entry.key];
        const watchedSet = new Set(existing?.watchedEpisodes || []);
        if (watchedToken) watchedSet.add(watchedToken);
        const sameVideo =
          Boolean(entry.lastVideoId && existing?.lastVideoId && entry.lastVideoId === existing.lastVideoId) ||
          (!entry.lastVideoId && existing?.lastEpisodeNumber === entry.lastEpisodeNumber);
        const elapsedSeconds =
          typeof entry.elapsedSeconds === 'number'
            ? entry.elapsedSeconds
            : sameVideo
            ? existing?.elapsedSeconds || 0
            : 0;
        const durationSeconds =
          typeof entry.durationSeconds === 'number'
            ? entry.durationSeconds
            : sameVideo
            ? existing?.durationSeconds || 0
            : 0;

        computedEntry = {
          ...entry,
          elapsedSeconds,
          durationSeconds,
          watchedEpisodes: Array.from(watchedSet).slice(-300),
          updatedAt: Date.now()
        };
        const next: Record<string, DramaProgressEntry> = {
          ...prev,
          [entry.key]: computedEntry
        };
        saveDramaProgress(next);
        return next;
      });

      const uid = cloudUidRef.current;
      if (uid && computedEntry) {
        const payload = toSyncedProgressRecord(computedEntry);
        void upsertDramaProgressCloud(uid, payload)
          .then(() => onCloudSyncActivityRef.current?.())
          .catch(() => {});
      }
    },
    [toSyncedProgressRecord]
  );

  const removeProgressEntry = useCallback((key: string) => {
    setProgressMap((prev) => {
      const copy = { ...prev };
      delete copy[key];
      saveDramaProgress(copy);
      return copy;
    });
    const uid = cloudUidRef.current;
    if (uid) {
      void deleteDramaProgressCloud(uid, key)
        .then(() => onCloudSyncActivityRef.current?.())
        .catch(() => {});
    }
  }, []);

  const markNovelaUnavailable = useCallback(
    (novela: ImdbNovelaItem) => {
      const entry: UnavailableNovelaEntry = {
        imdbId: novela.imdbId,
        novela,
        checkedAt: Date.now()
      };
      setUnavailableMap((prev) => {
        const next: Record<string, UnavailableNovelaEntry> = {
          ...prev,
          [novela.imdbId]: entry
        };
        saveUnavailableNovelas(next);
        return next;
      });
      const uid = cloudUidRef.current;
      if (uid) {
        void upsertDramaUnavailableCloud(uid, toSyncedUnavailableRecord(entry))
          .then(() => onCloudSyncActivityRef.current?.())
          .catch(() => {});
      }
    },
    [toSyncedUnavailableRecord]
  );

  const restoreNovelaFromUnavailable = useCallback((imdbId: string) => {
    setUnavailableMap((prev) => {
      if (!prev[imdbId]) return prev;
      const copy = { ...prev };
      delete copy[imdbId];
      saveUnavailableNovelas(copy);
      return copy;
    });
    const uid = cloudUidRef.current;
    if (uid) {
      void deleteDramaUnavailableCloud(uid, imdbId)
        .then(() => onCloudSyncActivityRef.current?.())
        .catch(() => {});
    }
  }, []);

  const clearAllUnavailable = useCallback(() => {
    setUnavailableMap({});
    saveUnavailableNovelas({});
    setBatchDoneSummary(null);
    const uid = cloudUidRef.current;
    if (uid) {
      void clearDramaUnavailableCloud(uid)
        .then(() => onCloudSyncActivityRef.current?.())
        .catch(() => {});
    }
  }, []);

  const toggleItemInDramaList = useCallback(
    (listId: string, item: DramaSavedListItem) => {
      let updatedList: DramaUserList | null = null;
      setUserLists((prev) => {
        const next = prev.map((list) => {
          if (list.id !== listId) return list;
          const exists = list.items.some((x) => x.key === item.key);
          updatedList = {
            ...list,
            items: exists ? list.items.filter((x) => x.key !== item.key) : [item, ...list.items].slice(0, 150)
          };
          return updatedList;
        });
        saveDramaUserLists(next);
        return next;
      });
      const uid = cloudUidRef.current;
      if (uid && updatedList) {
        void upsertDramaListCloud(uid, toSyncedListRecord(updatedList))
          .then(() => onCloudSyncActivityRef.current?.())
          .catch(() => {});
      }
    },
    [toSyncedListRecord]
  );

  const removeItemFromDramaList = useCallback(
    (listId: string, itemKey: string) => {
      let updatedList: DramaUserList | null = null;
      setUserLists((prev) => {
        const next = prev.map((list) => {
          if (list.id !== listId) return list;
          updatedList = { ...list, items: list.items.filter((x) => x.key !== itemKey) };
          return updatedList;
        });
        saveDramaUserLists(next);
        return next;
      });
      const uid = cloudUidRef.current;
      if (uid && updatedList) {
        void upsertDramaListCloud(uid, toSyncedListRecord(updatedList))
          .then(() => onCloudSyncActivityRef.current?.())
          .catch(() => {});
      }
    },
    [toSyncedListRecord]
  );

  const createDramaList = useCallback(
    (rawName: string) => {
      const clean = rawName.trim().slice(0, 36);
      if (clean.length < 2) return;
      const id = `custom_${Date.now()}`;
      const newList: DramaUserList = { id, name: clean, isDefault: false, items: [] };
      let added = false;
      setUserLists((prev) => {
        if (prev.length >= 10) return prev;
        added = true;
        const next = [...prev, newList];
        saveDramaUserLists(next);
        return next;
      });
      setSelectedListId(id);
      setNewListName('');
      const uid = cloudUidRef.current;
      if (uid && added) {
        void upsertDramaListCloud(uid, toSyncedListRecord(newList))
          .then(() => onCloudSyncActivityRef.current?.())
          .catch(() => {});
      }
    },
    [toSyncedListRecord]
  );

  const deleteDramaList = useCallback((listId: string) => {
    setUserLists((prev) => {
      const next = prev.filter((l) => l.id !== listId || l.isDefault);
      saveDramaUserLists(next);
      return next;
    });
    setSelectedListId((curr) => (curr === listId ? 'favoritas' : curr));
    const uid = cloudUidRef.current;
    if (uid && !DEFAULT_DRAMA_LISTS.some((d) => d.id === listId)) {
      void deleteDramaListCloud(uid, listId)
        .then(() => onCloudSyncActivityRef.current?.())
        .catch(() => {});
    }
  }, []);

  const savedKeysSet = useMemo(() => {
    const s = new Set<string>();
    for (const l of userLists) {
      for (const i of l.items) s.add(i.key);
    }
    return s;
  }, [userLists]);

  const totalUniqueSavedCount = savedKeysSet.size;
  const activeUserList = useMemo(
    () => userLists.find((l) => l.id === selectedListId) || userLists[0],
    [userLists, selectedListId]
  );

  const unavailableList = useMemo(
    () => Object.values(unavailableMap).sort((a, b) => b.checkedAt - a.checkedAt),
    [unavailableMap]
  );

  const continueWatchingList = useMemo(
    () => Object.values(progressMap).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 10),
    [progressMap]
  );

  // Fetch IMDb Official Novelas Home
  const fetchImdbHome = useCallback(async () => {
    setImdbHomeLoading(true);
    setImdbHomeError(null);
    try {
      const res = await fetch('/api/dramas/imdb/home');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Error al cargar catálogo de novelas');
      setImdbSections(Array.isArray(data.sections) ? data.sections : []);
      setImdbHomeLoaded(true);
    } catch (e: any) {
      setImdbHomeError(e?.message || 'No se pudo cargar el catálogo de novelas.');
    } finally {
      setImdbHomeLoading(false);
    }
  }, []);

  // Fetch Pandrama Home
  const fetchPandramaHome = useCallback(async () => {
    setPdHomeLoading(true);
    setPdHomeError(null);
    try {
      const res = await fetch('/api/dramas/pandrama/home');
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Error al cargar Pandrama');
      setPdSections(Array.isArray(data.sections) ? data.sections : []);
      setPdHomeLoaded(true);
    } catch (e: any) {
      setPdHomeError(e?.message || 'No se pudo cargar el catálogo de doramas.');
    } finally {
      setPdHomeLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchImdbHome();
  }, [fetchImdbHome]);

  useEffect(() => {
    if (activeTab === 'doramas' && !pdHomeLoaded && !pdHomeLoading) {
      fetchPandramaHome();
    } else if (activeTab === 'novelas' && !imdbHomeLoaded && !imdbHomeLoading) {
      fetchImdbHome();
    }
  }, [activeTab, pdHomeLoaded, pdHomeLoading, imdbHomeLoaded, imdbHomeLoading, fetchPandramaHome, fetchImdbHome]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDialog) setConfirmDialog(null);
        else if (activeNovelaModal) {
          setShowListPickerInModal(false);
          setActiveNovelaModal(null);
        } else if (activePdModal) {
          setShowListPickerInModal(false);
          setActivePdModal(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDialog, activeNovelaModal, activePdModal]);

  // Execute IMDb Novelas Search
  const runNovelaSearch = useCallback(
    async (queryOverride?: string) => {
      const q = (queryOverride ?? novelaSearchInput).trim();
      if (q.length < 2) return;
      setNovelaSearchInput(q);
      setNovelaSearching(true);
      setNovelaSearchError(null);
      try {
        const res = await fetch(`/api/dramas/imdb/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Error al buscar novelas');
        setNovelaSearchQueryDone(q);
        setNovelaSearchItems(Array.isArray(data.items) ? data.items : []);
      } catch (e: any) {
        setNovelaSearchError(e?.message || 'No se pudo buscar en el catálogo.');
      } finally {
        setNovelaSearching(false);
      }
    },
    [novelaSearchInput]
  );

  // Execute Pandrama Search
  const runPandramaSearch = useCallback(
    async (queryOverride?: string) => {
      const q = (queryOverride ?? pdSearchInput).trim();
      if (q.length < 2) return;
      setPdSearchInput(q);
      setPdSearching(true);
      setPdSearchError(null);
      try {
        const res = await fetch(`/api/dramas/pandrama/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Error al buscar doramas');
        setPdSearchQueryDone(q);
        setPdSearchItems(Array.isArray(data.items) ? data.items : []);
      } catch (e: any) {
        setPdSearchError(e?.message || 'No se pudo buscar en Pandrama.');
      } finally {
        setPdSearching(false);
      }
    },
    [pdSearchInput]
  );

  // Load episodes from a specific VK album inside the active Novela modal
  const loadVkAlbumForNovela = useCallback(
    async (
      novela: ImdbNovelaItem,
      alb: VkAlbumSummary,
      fallbackVideos: VkVideoSummary[],
      resumeVideoKey?: string,
      totalAlbumsCount = 1
    ) => {
      const sourceKey = `album:${alb.ownerId}_${alb.albumId}`;
      setActiveNovelaModal((prev) =>
        prev && prev.novela.imdbId === novela.imdbId
          ? {
              ...prev,
              selectedSourceKey: sourceKey,
              loadingEpisodes: true,
              episodesError: null,
              episodes: [],
              currentIndex: 0
            }
          : prev
      );

      try {
        const res = await fetch(`/api/dramas/vk/album/${alb.ownerId}/${alb.albumId}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'No se pudo cargar esta lista');
        const eps: VkVideoSummary[] = Array.isArray(data.episodes) ? data.episodes : [];

        if (eps.length === 0 && fallbackVideos.length > 0) {
          // If this VK album is region-blocked, gracefully switch to standalone episodes
          const firstVid = fallbackVideos[0];
          setActiveNovelaModal((prev) =>
            prev && prev.novela.imdbId === novela.imdbId
              ? {
                  ...prev,
                  selectedSourceKey: 'standalone',
                  loadingEpisodes: false,
                  episodesError: null,
                  episodes: fallbackVideos,
                  currentIndex: 0
                }
              : prev
          );
          if (firstVid) {
            recordProgress(
              {
                key: `novela:${novela.imdbId}`,
                source: 'imdb_novela',
                id: novela.imdbId,
                title: novela.title,
                subtitle: `${novela.countryLabel}${novela.year ? ` · ${novela.year}` : ''}`,
                thumbnail: novela.poster,
                lastEpisodeLabel: firstVid.title,
                lastEpisodeNumber: 1,
                lastVideoId: firstVid.key,
                lastAlbumKey: 'standalone',
                imdbItem: novela
              },
              firstVid.key
            );
          }
          return;
        }

        if (eps.length === 0 && totalAlbumsCount <= 1) {
          markNovelaUnavailable(novela);
          setActiveNovelaModal((prev) =>
            prev && prev.novela.imdbId === novela.imdbId
              ? {
                  ...prev,
                  available: false,
                  loadingEpisodes: false,
                  episodesError: null,
                  episodes: [],
                  currentIndex: 0
                }
              : prev
          );
          return;
        }

        let startIdx = 0;
        if (resumeVideoKey) {
          const found = eps.findIndex((e) => e.key === resumeVideoKey);
          if (found >= 0) startIdx = found;
        }
        const activeEp = eps[startIdx];

        setActiveNovelaModal((prev) =>
          prev && prev.novela.imdbId === novela.imdbId
            ? {
                ...prev,
                selectedSourceKey: sourceKey,
                loadingEpisodes: false,
                episodesError: eps.length === 0 ? 'Esta lista no tiene capítulos disponibles en tu región. Prueba otra fuente arriba.' : null,
                episodes: eps,
                currentIndex: startIdx
              }
            : prev
        );

        if (activeEp) {
          recordProgress(
            {
              key: `novela:${novela.imdbId}`,
              source: 'imdb_novela',
              id: novela.imdbId,
              title: novela.title,
              subtitle: `${novela.countryLabel}${novela.year ? ` · ${novela.year}` : ''}`,
              thumbnail: novela.poster,
              lastEpisodeLabel: activeEp.title,
              lastEpisodeNumber: startIdx + 1,
              lastVideoId: activeEp.key,
              lastAlbumKey: sourceKey,
              imdbItem: novela
            },
            activeEp.key
          );
        }
      } catch (e: any) {
        setActiveNovelaModal((prev) =>
          prev && prev.novela.imdbId === novela.imdbId
            ? {
                ...prev,
                loadingEpisodes: false,
                episodesError: e?.message || 'Error al cargar capítulos.'
              }
            : prev
        );
      }
    },
    [recordProgress, markNovelaUnavailable]
  );

  // Open an IMDb Novela -> Automatically match clean Spanish chapters in VK Video
  const openNovelaModal = useCallback(
    async (novela: ImdbNovelaItem, forceFresh = false) => {
      const wasUnavailable = Boolean(unavailableMap[novela.imdbId]);
      setNovelaEpisodeFilter('');
      setActiveNovelaModal({
        novela,
        matchingVk: true,
        matchError: null,
        available: false,
        albums: [],
        standaloneVideos: [],
        selectedSourceKey: '',
        loadingEpisodes: false,
        episodesError: null,
        episodes: [],
        currentIndex: 0
      });

      try {
        const params = new URLSearchParams({
          title: novela.title,
          originalTitle: novela.originalTitle || novela.title,
          country: novela.countryCode || ''
        });
        if (forceFresh || wasUnavailable) params.set('fresh', '1');
        const res = await fetch(`/api/dramas/vk/match?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'No se pudo consultar disponibilidad');

        const albums: VkAlbumSummary[] = Array.isArray(data.albums) ? data.albums : [];
        const standaloneVideos: VkVideoSummary[] = Array.isArray(data.videos) ? data.videos : [];
        const available = Boolean(data.available) && (albums.length > 0 || standaloneVideos.length > 0);

        const saved = progressMap[`novela:${novela.imdbId}`];

        if (!available) {
          // Auto-prune from home carousels and move into the 'No disponibles' list
          markNovelaUnavailable(novela);
          setActiveNovelaModal((prev) =>
            prev && prev.novela.imdbId === novela.imdbId
              ? {
                  ...prev,
                  matchingVk: false,
                  available: false,
                  albums: [],
                  standaloneVideos: []
                }
              : prev
          );
          return;
        }

        // Now available! If it was previously in 'No disponibles', automatically restore it to carousels
        if (wasUnavailable) {
          restoreNovelaFromUnavailable(novela.imdbId);
        }

        // Determine initial source: resume saved album/standalone if still present, else first album, else standalone
        let initialAlbum: VkAlbumSummary | null = albums[0] || null;
        let preferStandalone = !initialAlbum;

        if (saved?.lastAlbumKey === 'standalone' && standaloneVideos.length > 0) {
          preferStandalone = true;
          initialAlbum = null;
        } else if (saved?.lastAlbumKey?.startsWith('album:')) {
          const savedPair = saved.lastAlbumKey.replace('album:', '');
          const matchedSaved = albums.find((a) => `${a.ownerId}_${a.albumId}` === savedPair);
          if (matchedSaved) {
            initialAlbum = matchedSaved;
            preferStandalone = false;
          }
        }

        if (preferStandalone) {
          let startIdx = 0;
          if (saved?.lastVideoId) {
            const idx = standaloneVideos.findIndex((v) => v.key === saved.lastVideoId);
            if (idx >= 0) startIdx = idx;
          }
          const activeEp = standaloneVideos[startIdx];
          setActiveNovelaModal((prev) =>
            prev && prev.novela.imdbId === novela.imdbId
              ? {
                  ...prev,
                  matchingVk: false,
                  available: true,
                  albums,
                  standaloneVideos,
                  selectedSourceKey: 'standalone',
                  loadingEpisodes: false,
                  episodes: standaloneVideos,
                  currentIndex: startIdx
                }
              : prev
          );
          if (activeEp) {
            recordProgress(
              {
                key: `novela:${novela.imdbId}`,
                source: 'imdb_novela',
                id: novela.imdbId,
                title: novela.title,
                subtitle: `${novela.countryLabel}${novela.year ? ` · ${novela.year}` : ''}`,
                thumbnail: novela.poster,
                lastEpisodeLabel: activeEp.title,
                lastEpisodeNumber: startIdx + 1,
                lastVideoId: activeEp.key,
                lastAlbumKey: 'standalone',
                imdbItem: novela
              },
              activeEp.key
            );
          }
        } else if (initialAlbum) {
          setActiveNovelaModal((prev) =>
            prev && prev.novela.imdbId === novela.imdbId
              ? {
                  ...prev,
                  matchingVk: false,
                  available: true,
                  albums,
                  standaloneVideos,
                  selectedSourceKey: `album:${initialAlbum!.ownerId}_${initialAlbum!.albumId}`,
                  loadingEpisodes: true
                }
              : prev
          );
          loadVkAlbumForNovela(novela, initialAlbum, standaloneVideos, saved?.lastVideoId, albums.length);
        }
      } catch (e: any) {
        setActiveNovelaModal((prev) =>
          prev && prev.novela.imdbId === novela.imdbId
            ? {
                ...prev,
                matchingVk: false,
                matchError: e?.message || 'Error al buscar capítulos.'
              }
            : prev
        );
      }
    },
    [progressMap, unavailableMap, markNovelaUnavailable, restoreNovelaFromUnavailable, recordProgress, loadVkAlbumForNovela]
  );

  // Batch check all 'No disponibles' novelas: highlight & restore any that are now available in VK!
  const checkAllUnavailableNovelas = useCallback(async () => {
    const itemsToCheck = Object.values(unavailableMap);
    if (itemsToCheck.length === 0 || batchChecking) return;

    setBatchChecking(true);
    setBatchDoneSummary(null);
    setBatchProgress({ current: 0, total: itemsToCheck.length });

    const foundNowAvailable: ImdbNovelaItem[] = [];
    const updatedMap: Record<string, UnavailableNovelaEntry> = { ...unavailableMap };

    for (let i = 0; i < itemsToCheck.length; i++) {
      const entry = itemsToCheck[i];
      setBatchProgress({ current: i + 1, total: itemsToCheck.length });
      try {
        const params = new URLSearchParams({
          title: entry.novela.title,
          originalTitle: entry.novela.originalTitle || entry.novela.title,
          country: entry.novela.countryCode || '',
          fresh: '1'
        });
        const res = await fetch(`/api/dramas/vk/match?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          const hasAlbums = Array.isArray(data.albums) && data.albums.length > 0;
          const hasVideos = Array.isArray(data.videos) && data.videos.length > 0;
          if (Boolean(data.available) && (hasAlbums || hasVideos)) {
            foundNowAvailable.push(entry.novela);
            delete updatedMap[entry.imdbId];
          } else {
            updatedMap[entry.imdbId] = { ...entry, checkedAt: Date.now() };
          }
        }
      } catch {
        // Keep entry untouched on transient network error
      }
    }

    setUnavailableMap(updatedMap);
    saveUnavailableNovelas(updatedMap);

    if (foundNowAvailable.length > 0) {
      setNewlyRestoredItems((prev) => {
        const seen = new Set(foundNowAvailable.map((n) => n.imdbId));
        return [...foundNowAvailable, ...prev.filter((p) => !seen.has(p.imdbId))].slice(0, 20);
      });
      setBatchDoneSummary(
        foundNowAvailable.length === 1
          ? `¡1 novela ya está disponible! Se señaló arriba y volvió al catálogo.`
          : `¡${foundNowAvailable.length} novelas ya están disponibles! Se señalaron arriba y volvieron al catálogo.`
      );
    } else {
      setBatchDoneSummary('Comprobación terminada: ninguna novela nueva disponible todavía.');
    }

    setBatchChecking(false);
    setBatchProgress(null);
  }, [unavailableMap, batchChecking]);

  // Recheck a single unavailable novela directly from the 'No disponibles' list
  const recheckSingleUnavailable = useCallback(
    async (entry: UnavailableNovelaEntry) => {
      if (checkingSingleId || batchChecking) return;
      setCheckingSingleId(entry.imdbId);
      setBatchDoneSummary(null);
      try {
        const params = new URLSearchParams({
          title: entry.novela.title,
          originalTitle: entry.novela.originalTitle || entry.novela.title,
          country: entry.novela.countryCode || '',
          fresh: '1'
        });
        const res = await fetch(`/api/dramas/vk/match?${params.toString()}`);
        if (res.ok) {
          const data = await res.json();
          const isAvail =
            Boolean(data.available) &&
            ((Array.isArray(data.albums) && data.albums.length > 0) ||
              (Array.isArray(data.videos) && data.videos.length > 0));
          if (isAvail) {
            restoreNovelaFromUnavailable(entry.imdbId);
            setNewlyRestoredItems((prev) => [
              entry.novela,
              ...prev.filter((p) => p.imdbId !== entry.imdbId)
            ]);
            setBatchDoneSummary(`¡«${entry.novela.title}» ya está disponible y volvió al catálogo!`);
          } else {
            markNovelaUnavailable(entry.novela);
            setBatchDoneSummary(`«${entry.novela.title}» sigue sin capítulos disponibles por ahora.`);
          }
        }
      } finally {
        setCheckingSingleId(null);
      }
    },
    [checkingSingleId, batchChecking, restoreNovelaFromUnavailable, markNovelaUnavailable]
  );

  const selectNovelaEpisodeIndex = useCallback(
    (index: number) => {
      setActiveNovelaModal((prev) => {
        if (!prev || index < 0 || index >= prev.episodes.length) return prev;
        const ep = prev.episodes[index];
        recordProgress(
          {
            key: `novela:${prev.novela.imdbId}`,
            source: 'imdb_novela',
            id: prev.novela.imdbId,
            title: prev.novela.title,
            subtitle: `${prev.novela.countryLabel}${prev.novela.year ? ` · ${prev.novela.year}` : ''}`,
            thumbnail: prev.novela.poster,
            lastEpisodeLabel: ep.title,
            lastEpisodeNumber: index + 1,
            lastVideoId: ep.key,
            lastAlbumKey: prev.selectedSourceKey,
            imdbItem: prev.novela
          },
          ep.key
        );
        return { ...prev, currentIndex: index };
      });
    },
    [recordProgress]
  );

  const reverseNovelaEpisodeOrder = useCallback(() => {
    setActiveNovelaModal((prev) => {
      if (!prev || prev.episodes.length < 2) return prev;
      const activeKey = prev.episodes[prev.currentIndex]?.key;
      const reversed = [...prev.episodes].reverse();
      const newIdx = activeKey ? Math.max(0, reversed.findIndex((e) => e.key === activeKey)) : 0;
      return { ...prev, episodes: reversed, currentIndex: newIdx };
    });
  }, []);

  // Pandrama Episode Resolver
  const loadPandramaEpisodeSources = useCallback(
    async (slug: string, summary: PandramaItemSummary, ep: PandramaEpisode, epIndex: number) => {
      setActivePdModal((prev) =>
        prev
          ? {
              ...prev,
              currentEpisodeIndex: epIndex,
              sources: [],
              selectedSourceId: null,
              loadingSources: true,
              sourcesError: null
            }
          : null
      );

      recordProgress(
        {
          key: `pd:${slug}`,
          source: 'pandrama',
          id: slug,
          title: summary.title,
          subtitle: `${summary.country}${summary.hasSpanishAudio ? ' · Español Latino' : ' · Sub Español'}`,
          thumbnail: summary.poster || summary.backdrop || '',
          lastEpisodeLabel: ep.name || `Episodio ${ep.episode}`,
          lastEpisodeNumber: ep.episode,
          lastVideoId: String(ep.videoId)
        },
        String(ep.episode)
      );

      try {
        const res = await fetch(`/api/dramas/pandrama/episode/${encodeURIComponent(String(ep.videoId))}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'No se pudieron obtener los servidores');
        const sources: PandramaEmbedSource[] = Array.isArray(data.sources) ? data.sources : [];
        setActivePdModal((prev) =>
          prev && prev.slug === slug
            ? {
                ...prev,
                sources,
                selectedSourceId: sources[0]?.id ?? null,
                loadingSources: false,
                sourcesError:
                  sources.length === 0 ? 'Este episodio no está disponible por ahora.' : null
              }
            : prev
        );
      } catch (e: any) {
        setActivePdModal((prev) =>
          prev && prev.slug === slug
            ? {
                ...prev,
                loadingSources: false,
                sourcesError: e?.message || 'Error al cargar el reproductor.'
              }
            : null
        );
      }
    },
    [recordProgress]
  );

  const openPandramaDrama = useCallback(
    async (item: PandramaItemSummary, resumeEpisodeNumber?: number) => {
      setActivePdModal({
        slug: item.slug,
        summary: item,
        audioLanguages: item.hasSpanishAudio ? ['Español Latino', 'Sub Español'] : ['Sub Español'],
        episodes: [],
        currentEpisodeIndex: 0,
        loadingTitle: true,
        titleError: null,
        sources: [],
        selectedSourceId: null,
        loadingSources: false,
        sourcesError: null
      });

      try {
        const res = await fetch(`/api/dramas/pandrama/title/${encodeURIComponent(item.slug)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'No se pudo cargar este dorama');
        const fullSummary: PandramaItemSummary = data.summary || item;
        const episodes: PandramaEpisode[] = Array.isArray(data.episodes) ? data.episodes : [];
        const saved = progressMap[`pd:${item.slug}`];
        const targetEpNum = resumeEpisodeNumber || saved?.lastEpisodeNumber;
        let startIdx = 0;
        if (targetEpNum) {
          const found = episodes.findIndex((e) => e.episode === targetEpNum);
          if (found >= 0) startIdx = found;
        }

        setActivePdModal({
          slug: item.slug,
          summary: fullSummary,
          audioLanguages: Array.isArray(data.audioLanguages) ? data.audioLanguages : [],
          episodes,
          currentEpisodeIndex: startIdx,
          loadingTitle: false,
          titleError: episodes.length === 0 ? 'No disponible por ahora.' : null,
          sources: [],
          selectedSourceId: null,
          loadingSources: episodes.length > 0,
          sourcesError: null
        });

        if (episodes[startIdx]) {
          loadPandramaEpisodeSources(item.slug, fullSummary, episodes[startIdx], startIdx);
        }
      } catch (e: any) {
        setActivePdModal((prev) =>
          prev ? { ...prev, loadingTitle: false, titleError: e?.message || 'Error al cargar ficha.' } : null
        );
      }
    },
    [progressMap, loadPandramaEpisodeSources]
  );

  const handleResumeProgress = useCallback(
    (entry: DramaProgressEntry) => {
      if (entry.source === 'imdb_novela' && entry.imdbItem) {
        openNovelaModal(entry.imdbItem);
      } else if (entry.source === 'pandrama') {
        openPandramaDrama(
          {
            id: 0,
            slug: entry.id,
            title: entry.title,
            poster: entry.thumbnail,
            backdrop: entry.thumbnail,
            year: '',
            rating: '',
            country: entry.subtitle.split('·')[0]?.trim() || 'Asia',
            episodesCount: 0,
            hasSpanishAudio: /latino/i.test(entry.subtitle),
            status: '',
            synopsis: ''
          },
          entry.lastEpisodeNumber
        );
      }
    },
    [openNovelaModal, openPandramaDrama]
  );

  const scrollRow = (key: string, dir: 'left' | 'right') => {
    const el = rowRefs.current[key];
    if (!el) return;
    el.scrollBy({ left: dir === 'left' ? -460 : 460, behavior: 'smooth' });
  };

  const visibleImdbSections = useMemo(() => {
    const base = regionFilter === 'all' ? imdbSections : imdbSections.filter((s) => s.region === regionFilter);
    return base
      .map((s) => ({
        ...s,
        items: s.items.filter((item) => !unavailableMap[item.imdbId])
      }))
      .filter((s) => s.items.length > 0);
  }, [imdbSections, regionFilter, unavailableMap]);

  const visiblePandramaSections = useMemo(() => {
    if (!pdOnlyLatino) return pdSections;
    return pdSections
      .map((s) => ({
        ...s,
        items: s.items.filter((i) => i.hasSpanishAudio || s.slug === 'con-audio-en-espanol-latino')
      }))
      .filter((s) => s.items.length > 0);
  }, [pdSections, pdOnlyLatino]);

  const filteredNovelaEpisodes = useMemo(() => {
    if (!activeNovelaModal) return [];
    const q = novelaEpisodeFilter.trim().toLowerCase();
    if (!q) return activeNovelaModal.episodes.map((ep, idx) => ({ ep, idx }));
    return activeNovelaModal.episodes
      .map((ep, idx) => ({ ep, idx }))
      .filter(
        ({ ep, idx }) =>
          ep.title.toLowerCase().includes(q) ||
          String(idx + 1) === q ||
          `capitulo ${idx + 1}`.includes(q) ||
          `cap ${idx + 1}`.includes(q)
      );
  }, [activeNovelaModal, novelaEpisodeFilter]);

  const currentNovelaEpisode = activeNovelaModal
    ? activeNovelaModal.episodes[activeNovelaModal.currentIndex] || null
    : null;
  const currentPdEpisode = activePdModal ? activePdModal.episodes[activePdModal.currentEpisodeIndex] : null;
  const currentPdSource = activePdModal
    ? activePdModal.sources.find((s) => s.id === activePdModal.selectedSourceId) || activePdModal.sources[0] || null
    : null;

  // ==========================================================================
  // MANDO DIRECTO + FULLSCREEN FOR DRAMAS (VK Video js_api=1 + Native APK Bridge)
  // ==========================================================================
  const vkIframeRef = useRef<HTMLIFrameElement | null>(null);
  const vkPlayerBoxRef = useRef<HTMLDivElement | null>(null);
  const pdIframeRef = useRef<HTMLIFrameElement | null>(null);
  const pdPlayerBoxRef = useRef<HTMLDivElement | null>(null);

  const vkInitedRef = useRef(false);
  const vkPlayingRef = useRef(false);
  const vkPendingCmdsRef = useRef<Array<Record<string, unknown>>>([]);
  const vkCurrentTimeRef = useRef(0);
  const vkDurationRef = useRef(0);
  const vkLastDisplayedSecRef = useRef(-1);
  const vkLastSavedSecRef = useRef(-1);
  const vkLastSavedAtMsRef = useRef(0);
  const vkPendingResumeSecRef = useRef(0);
  const vkPlayFallbackTimerRef = useRef<number | null>(null);

  const [vkIsPlaying, setVkIsPlaying] = useState(false);
  const [vkHasStarted, setVkHasStarted] = useState(false);
  const [vkPauseVeilDismissed, setVkPauseVeilDismissed] = useState(false);
  const [vkIsMuted, setVkIsMuted] = useState(false);
  const [vkTimeDisplay, setVkTimeDisplay] = useState<string>('');
  const [vkReloadNonce, setVkReloadNonce] = useState(0);
  const [pdReloadNonce, setPdReloadNonce] = useState(0);
  const [isDramaFullscreen, setIsDramaFullscreen] = useState(false);
  const [hideFsControlBar, setHideFsControlBar] = useState(false);
  const [dramaDirectHint, setDramaDirectHint] = useState<string | null>(null);
  const [dramaVideoFit, setDramaVideoFit] = useState<'normal' | 'zoom' | 'fill' | 'stretch'>('normal');

  const dramaVideoFitMeta = useMemo(() => {
    switch (dramaVideoFit) {
      case 'zoom':
        return { label: 'Zoom', className: 'scale-[1.22]' };
      case 'fill':
        return { label: 'Llenar', className: 'scale-[1.42]' };
      case 'stretch':
        return { label: 'Estirar', className: 'scale-x-[1.36] scale-y-[1.06]' };
      default:
        return { label: 'Normal', className: 'scale-100' };
    }
  }, [dramaVideoFit]);

  const cycleDramaVideoFit = useCallback(() => {
    setDramaVideoFit((prev) => {
      if (prev === 'normal') return 'zoom';
      if (prev === 'zoom') return 'fill';
      if (prev === 'fill') return 'stretch';
      return 'normal';
    });
  }, []);

  const activeNovelaModalRef = useRef(activeNovelaModal);
  useEffect(() => {
    activeNovelaModalRef.current = activeNovelaModal;
  }, [activeNovelaModal]);

  const currentVkEmbedUrl = useMemo(
    () => (currentNovelaEpisode ? ensureVkJsApiUrl(currentNovelaEpisode.embedUrl) : ''),
    [currentNovelaEpisode]
  );

  // Persist current VK playback timestamp to localStorage & Firestore (throttled during playback, immediate on pause/seek/close)
  const persistCurrentVkPosition = useCallback(
    (force = false) => {
      const modal = activeNovelaModalRef.current;
      if (!modal || !modal.available) return;
      const ep = modal.episodes[modal.currentIndex];
      if (!ep) return;

      const sec = Math.max(0, Math.floor(vkCurrentTimeRef.current));
      const dur = Math.max(0, Math.floor(vkDurationRef.current || ep.durationSec || 0));
      if (sec < 3) return;

      const now = Date.now();
      if (!force) {
        if (Math.abs(sec - vkLastSavedSecRef.current) < 10) return;
        if (now - vkLastSavedAtMsRef.current < 15000) return;
      } else if (sec === vkLastSavedSecRef.current) {
        return;
      }

      vkLastSavedSecRef.current = sec;
      vkLastSavedAtMsRef.current = now;

      const dramaKey = `novela:${modal.novela.imdbId}`;
      let updatedEntry: DramaProgressEntry | null = null;

      setProgressMap((prev) => {
        const existing = prev[dramaKey];
        if (!existing) return prev;
        updatedEntry = {
          ...existing,
          elapsedSeconds: sec,
          durationSeconds: dur > 0 ? dur : existing.durationSeconds || 0,
          updatedAt: now
        };
        const next = { ...prev, [dramaKey]: updatedEntry };
        saveDramaProgress(next);
        return next;
      });

      const uid = cloudUidRef.current;
      if (uid) {
        void updateDramaPlaybackPositionCloud(uid, dramaKey, sec, dur)
          .then((updated) => {
            if (!updated && updatedEntry) {
              return upsertDramaProgressCloud(uid, toSyncedProgressRecord(updatedEntry));
            }
          })
          .then(() => onCloudSyncActivityRef.current?.())
          .catch(() => {});
      }
    },
    [toSyncedProgressRecord]
  );

  const closeNovelaModal = useCallback(() => {
    persistCurrentVkPosition(true);
    setShowListPickerInModal(false);
    setActiveNovelaModal(null);
  }, [persistCurrentVkPosition]);

  // Reset VK JS API state & arm saved timestamp auto-resume on episode change or reload
  useEffect(() => {
    vkInitedRef.current = false;
    vkPlayingRef.current = false;
    vkPendingCmdsRef.current = [];
    vkCurrentTimeRef.current = 0;
    vkDurationRef.current = currentNovelaEpisode?.durationSec || 0;
    vkLastDisplayedSecRef.current = -1;
    vkLastSavedSecRef.current = -1;
    vkLastSavedAtMsRef.current = 0;
    setVkIsPlaying(false);
    setVkHasStarted(false);
    setVkPauseVeilDismissed(false);
    setDramaDirectHint(null);
    if (vkPlayFallbackTimerRef.current) {
      window.clearTimeout(vkPlayFallbackTimerRef.current);
      vkPlayFallbackTimerRef.current = null;
    }

    // Check if we have a saved playback position (>= 10s) for this exact novela + episode
    const modal = activeNovelaModalRef.current;
    const savedEntry = modal ? progressMapRef.current[`novela:${modal.novela.imdbId}`] : undefined;
    const savedSec =
      savedEntry &&
      currentNovelaEpisode &&
      savedEntry.lastVideoId === currentNovelaEpisode.key &&
      typeof savedEntry.elapsedSeconds === 'number' &&
      savedEntry.elapsedSeconds >= 10 &&
      (!savedEntry.durationSeconds || savedEntry.elapsedSeconds < savedEntry.durationSeconds - 20)
        ? Math.floor(savedEntry.elapsedSeconds)
        : 0;

    vkPendingResumeSecRef.current = savedSec;
    if (savedSec >= 10) {
      vkCurrentTimeRef.current = savedSec;
      const dur = savedEntry?.durationSeconds || currentNovelaEpisode?.durationSec || 0;
      setVkTimeDisplay(`${formatDramaClock(savedSec)}${dur > 0 ? ` / ${formatDramaClock(dur)}` : ''}`);
    } else {
      setVkTimeDisplay('');
    }
  }, [currentNovelaEpisode?.key, vkReloadNonce, currentNovelaEpisode?.durationSec]);

  // Reset fullscreen when modals close
  useEffect(() => {
    if (!activeNovelaModal && !activePdModal && isDramaFullscreen) {
      setIsDramaFullscreen(false);
      setHideFsControlBar(false);
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
        try {
          doc.webkitExitFullscreen();
        } catch {
          // Non-blocking
        }
      }
    }
  }, [activeNovelaModal, activePdModal, isDramaFullscreen]);

  // Keep isDramaFullscreen in sync with browser native fullscreen exit / Escape key
  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
        setIsDramaFullscreen(false);
        setHideFsControlBar(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && isDramaFullscreen) {
        setIsDramaFullscreen(false);
        setHideFsControlBar(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isDramaFullscreen]);

  const sendVkPlayerCommand = useCallback((cmd: Record<string, unknown>) => {
    const win = vkIframeRef.current?.contentWindow;
    if (!win) return;
    if (cmd.method !== 'init' && !vkInitedRef.current) {
      vkPendingCmdsRef.current.push(cmd);
      try {
        win.postMessage({ method: 'init' }, '*');
      } catch {
        // Non-blocking
      }
    }
    try {
      win.postMessage(cmd, '*');
    } catch {
      // Non-blocking
    }
  }, []);

  const triggerNativeIframeCenterTap = useCallback((iframeEl: HTMLIFrameElement | null): boolean => {
    if (typeof window === 'undefined' || typeof window.CineStreamNative?.tapViewportPoint !== 'function') {
      return false;
    }
    const rect = iframeEl?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return false;
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const xRatio = (rect.left + rect.width / 2) / vw;
    const yRatio = (rect.top + rect.height / 2) / vh;
    window.CineStreamNative.tapViewportPoint(xRatio, yRatio);
    return true;
  }, []);

  // Listen to official VK Video js_api=1 player events (position sync + auto-resume)
  useEffect(() => {
    if (!activeNovelaModal || !currentNovelaEpisode) return;

    const applyPendingResume = (iframeWin: Window) => {
      const targetSec = vkPendingResumeSecRef.current;
      if (targetSec >= 10) {
        vkPendingResumeSecRef.current = 0;
        try {
          iframeWin.postMessage({ method: 'seek', time: targetSec }, '*');
        } catch {
          // Non-blocking
        }
        setDramaDirectHint(`Retomando donde quedaste (${formatDramaClock(targetSec)})`);
        window.setTimeout(() => setDramaDirectHint(null), 4000);
      }
    };

    const handleVkMessage = (event: MessageEvent) => {
      const iframeWin = vkIframeRef.current?.contentWindow;
      if (!iframeWin || event.source !== iframeWin) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const evName = String((data as any).event || '');

      if (typeof (data as any).time === 'number') {
        vkCurrentTimeRef.current = (data as any).time;
      }
      if (typeof (data as any).duration === 'number' && (data as any).duration > 0) {
        vkDurationRef.current = (data as any).duration;
      }
      if (typeof (data as any).muted === 'boolean') {
        setVkIsMuted((data as any).muted);
      }

      if (evName === 'inited') {
        vkInitedRef.current = true;
        const queued = vkPendingCmdsRef.current.splice(0);
        for (const cmd of queued) {
          try {
            iframeWin.postMessage(cmd, '*');
          } catch {
            // Non-blocking
          }
        }
        applyPendingResume(iframeWin);
      } else if (evName === 'started' || evName === 'resumed') {
        vkPlayingRef.current = true;
        setVkIsPlaying(true);
        setVkHasStarted(true);
        setVkPauseVeilDismissed(false);
        if (vkPlayFallbackTimerRef.current) {
          window.clearTimeout(vkPlayFallbackTimerRef.current);
          vkPlayFallbackTimerRef.current = null;
        }
        if (vkPendingResumeSecRef.current >= 10) {
          applyPendingResume(iframeWin);
        } else {
          setDramaDirectHint(null);
        }
      } else if (evName === 'paused' || evName === 'ended') {
        vkPlayingRef.current = false;
        setVkIsPlaying(false);
        setVkPauseVeilDismissed(false);
        persistCurrentVkPosition(true);
      } else if (evName === 'timeupdate' || evName === 'seeked') {
        const secInt = Math.floor(vkCurrentTimeRef.current);
        if (secInt !== vkLastDisplayedSecRef.current) {
          vkLastDisplayedSecRef.current = secInt;
          const curStr = formatDramaClock(vkCurrentTimeRef.current);
          const durStr = vkDurationRef.current > 0 ? ` / ${formatDramaClock(vkDurationRef.current)}` : '';
          setVkTimeDisplay(`${curStr}${durStr}`);
        }
        persistCurrentVkPosition(evName === 'seeked');
      } else if (evName === 'autoplaySoundProhibited') {
        if (!triggerNativeIframeCenterTap(vkIframeRef.current)) {
          setDramaDirectHint('Si el navegador bloquea el inicio automático, toca una sola vez el video y luego Mando Directo controla todo.');
          window.setTimeout(() => setDramaDirectHint(null), 4500);
        }
      }
    };

    window.addEventListener('message', handleVkMessage);
    return () => {
      window.removeEventListener('message', handleVkMessage);
      persistCurrentVkPosition(true);
    };
  }, [activeNovelaModal, currentNovelaEpisode, triggerNativeIframeCenterTap, persistCurrentVkPosition]);

  const handleVkDirectPlay = useCallback(() => {
    setDramaDirectHint(null);
    setVkPauseVeilDismissed(false);
    setVkHasStarted(true);
    setVkIsPlaying(true);
    sendVkPlayerCommand({ method: 'play' });

    if (vkPlayFallbackTimerRef.current) {
      window.clearTimeout(vkPlayFallbackTimerRef.current);
      vkPlayFallbackTimerRef.current = null;
    }

    // If running inside Native Android / Fire TV APK and VK hasn't confirmed playback yet, dispatch native center tap
    if (!vkPlayingRef.current && typeof window !== 'undefined' && typeof window.CineStreamNative?.tapViewportPoint === 'function') {
      vkPlayFallbackTimerRef.current = window.setTimeout(() => {
        if (!vkPlayingRef.current) {
          triggerNativeIframeCenterTap(vkIframeRef.current);
          window.setTimeout(() => sendVkPlayerCommand({ method: 'play' }), 450);
        }
      }, 360);
    }
  }, [sendVkPlayerCommand, triggerNativeIframeCenterTap]);

  const handleVkDirectPause = useCallback(() => {
    setDramaDirectHint(null);
    sendVkPlayerCommand({ method: 'pause' });
    vkPlayingRef.current = false;
    setVkIsPlaying(false);
    setVkPauseVeilDismissed(false);
    persistCurrentVkPosition(true);
  }, [sendVkPlayerCommand, persistCurrentVkPosition]);

  const handleVkSeekDelta = useCallback(
    (deltaSec: number) => {
      const dur = vkDurationRef.current;
      const rawNext = vkCurrentTimeRef.current + deltaSec;
      const clamped = Math.max(0, dur > 0 ? Math.min(dur - 1, rawNext) : rawNext);
      vkCurrentTimeRef.current = clamped;
      const curStr = formatDramaClock(clamped);
      const durStr = dur > 0 ? ` / ${formatDramaClock(dur)}` : '';
      setVkTimeDisplay(`${curStr}${durStr}`);
      sendVkPlayerCommand({ method: 'seek', time: Math.floor(clamped) });
      persistCurrentVkPosition(true);
    },
    [sendVkPlayerCommand, persistCurrentVkPosition]
  );

  const handleVkToggleMute = useCallback(() => {
    const nextMuted = !vkIsMuted;
    setVkIsMuted(nextMuted);
    sendVkPlayerCommand({ method: nextMuted ? 'mute' : 'unmute' });
  }, [vkIsMuted, sendVkPlayerCommand]);

  const handlePdPlayPause = useCallback(() => {
    setDramaDirectHint(null);
    if (triggerNativeIframeCenterTap(pdIframeRef.current)) return;
    const win = pdIframeRef.current?.contentWindow;
    if (win) {
      try {
        win.postMessage({ method: 'play' }, '*');
        win.postMessage({ type: 'command', command: 'play' }, '*');
      } catch {
        // Non-blocking
      }
    }
    setDramaDirectHint('En navegador web, toca una vez el reproductor si no arranca automáticamente.');
    window.setTimeout(() => setDramaDirectHint(null), 4000);
  }, [triggerNativeIframeCenterTap]);

  const handleToggleDramaFullscreen = useCallback(
    (containerEl: HTMLDivElement | null) => {
      const hasNativeLandscapeFs =
        typeof window !== 'undefined' &&
        typeof window.CineStreamNative?.setLandscapeFullscreen === 'function';

      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
        webkitExitFullscreen?: () => Promise<void> | void;
      };
      const activeFsEl = document.fullscreenElement || doc.webkitFullscreenElement || null;

      if (activeFsEl || isDramaFullscreen) {
        setIsDramaFullscreen(false);
        setHideFsControlBar(false);
        if (hasNativeLandscapeFs) {
          window.CineStreamNative?.setLandscapeFullscreen?.(false);
        }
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

      setHideFsControlBar(false);

      // Inside Native Android APK v1.0.28+, rotate directly to edge-to-edge immersive landscape while keeping our Mando Directo + Zoom live!
      if (hasNativeLandscapeFs) {
        setIsDramaFullscreen(true);
        window.CineStreamNative?.setLandscapeFullscreen?.(true);
        return;
      }

      const container = containerEl as
        | (HTMLDivElement & {
            webkitRequestFullscreen?: () => Promise<void> | void;
          })
        | null;
      if (!container) return;

      const enterTheater = () => setIsDramaFullscreen(true);

      if (typeof container.requestFullscreen === 'function') {
        try {
          const res = container.requestFullscreen();
          if (res && typeof res.then === 'function') {
            res
              .then(enterTheater)
              .catch(() => {
                if (typeof container.webkitRequestFullscreen === 'function') {
                  try {
                    container.webkitRequestFullscreen();
                  } catch {
                    // Fallback below
                  }
                }
                enterTheater();
              });
          } else {
            enterTheater();
          }
        } catch {
          enterTheater();
        }
      } else if (typeof container.webkitRequestFullscreen === 'function') {
        try {
          container.webkitRequestFullscreen();
        } catch {
          // Fallback below
        }
        enterTheater();
      } else {
        enterTheater();
      }
    },
    [isDramaFullscreen]
  );

  // Register VK Video & Pandrama core domains with Native Android ad-blocker allowlist
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.CineStreamNative?.setDynamicAllowedDomains?.(
        JSON.stringify([
          'vk.com',
          'vkvideo.ru',
          'vk.ru',
          'vk-cdn.net',
          'vkuservideo.net',
          'vkuservideo.com',
          'userapi.com',
          'mycdn.me',
          'pandrama.com',
          'pandrama.tv',
          'ok.ru'
        ])
      );
    } catch {
      // Non-blocking
    }
  }, []);

  // Keep Android/Fire TV screen awake during Dramas playback or fullscreen
  useEffect(() => {
    const keepAwake = Boolean(
      (activeNovelaModal && (vkIsPlaying || isDramaFullscreen)) ||
        (activePdModal && (Boolean(currentPdSource) || isDramaFullscreen))
    );
    try {
      window.CineStreamNative?.setKeepScreenOn?.(keepAwake);
    } catch {
      // Non-blocking
    }
    return () => {
      try {
        window.CineStreamNative?.setKeepScreenOn?.(false);
      } catch {
        // Non-blocking
      }
    };
  }, [activeNovelaModal, activePdModal, vkIsPlaying, isDramaFullscreen, currentPdSource]);

  // Sync native Android landscape immersive mode with isDramaFullscreen (and always release on unmount)
  useEffect(() => {
    try {
      window.CineStreamNative?.setLandscapeFullscreen?.(isDramaFullscreen);
    } catch {
      // Non-blocking
    }
  }, [isDramaFullscreen]);

  useEffect(() => {
    return () => {
      try {
        window.CineStreamNative?.setLandscapeFullscreen?.(false);
      } catch {
        // Non-blocking
      }
    };
  }, []);

  // Native Android Back button & Fire TV physical remote media keys support
  useEffect(() => {
    const onNativeBack = () => {
      const win = window as Window & { __cinestreamBackHandled?: boolean };
      if (confirmDialog) {
        setConfirmDialog(null);
        win.__cinestreamBackHandled = true;
        return;
      }
      if (isDramaFullscreen) {
        setIsDramaFullscreen(false);
        setHideFsControlBar(false);
        try {
          window.CineStreamNative?.setLandscapeFullscreen?.(false);
        } catch {
          // Non-blocking
        }
        win.__cinestreamBackHandled = true;
        return;
      }
      if (activeNovelaModal) {
        closeNovelaModal();
        win.__cinestreamBackHandled = true;
        return;
      }
      if (activePdModal) {
        setShowListPickerInModal(false);
        setActivePdModal(null);
        win.__cinestreamBackHandled = true;
      }
    };

    const onTvMediaKey = (ev: Event) => {
      const action = (ev as CustomEvent<{ action?: string }>).detail?.action;
      if (!action) return;
      if (activeNovelaModal && currentNovelaEpisode) {
        if (action === 'play_pause') {
          if (vkPlayingRef.current) handleVkDirectPause();
          else handleVkDirectPlay();
        } else if (action === 'play') {
          handleVkDirectPlay();
        } else if (action === 'pause') {
          handleVkDirectPause();
        } else if (action === 'rewind') {
          handleVkSeekDelta(-10);
        } else if (action === 'fast_forward') {
          handleVkSeekDelta(10);
        }
      } else if (activePdModal && currentPdSource) {
        if (action === 'play_pause' || action === 'play' || action === 'pause') {
          handlePdPlayPause();
        }
      }
    };

    window.addEventListener('cinestream:tv-back', onNativeBack);
    window.addEventListener('cinestream:tv-media-key', onTvMediaKey);
    return () => {
      window.removeEventListener('cinestream:tv-back', onNativeBack);
      window.removeEventListener('cinestream:tv-media-key', onTvMediaKey);
    };
  }, [
    confirmDialog,
    isDramaFullscreen,
    activeNovelaModal,
    activePdModal,
    currentNovelaEpisode,
    currentPdSource,
    closeNovelaModal,
    handleVkDirectPlay,
    handleVkDirectPause,
    handleVkSeekDelta,
    handlePdPlayPause
  ]);

  // Sleek Vertical IMDb Novela Poster Card (same proportions as Anime & Pandrama)
  const renderNovelaCard = (item: ImdbNovelaItem, keyPrefix: string, isGrid = false) => {
    const imgBroken = !item.poster || Boolean(brokenImages[item.poster]);
    const isMarkedUnavailable = Boolean(unavailableMap[item.imdbId]);
    const isSaved = savedKeysSet.has(`novela:${item.imdbId}`);
    return (
      <button
        key={`${keyPrefix}-${item.imdbId}`}
        type="button"
        onClick={() => {
          setShowListPickerInModal(false);
          openNovelaModal(item, isMarkedUnavailable);
        }}
        className={`group text-left flex flex-col items-stretch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-2xl ${
          isGrid ? 'w-full' : 'w-[140px] sm:w-[168px] shrink-0 snap-start'
        }`}
      >
        <div className="w-full aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 bg-[#121622] shadow-lg relative">
          {!imgBroken ? (
            <img
              src={item.poster}
              alt={item.title}
              loading="lazy"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => markImageBroken(item.poster)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-slate-900 to-slate-950">
              <Tv className="w-7 h-7 text-amber-400/70 mb-2" />
              <span className="text-xs font-semibold text-slate-200 line-clamp-3">{item.title}</span>
            </div>
          )}
          {isMarkedUnavailable && (
            <span className="absolute top-2 left-2 right-2 text-[10px] font-semibold text-amber-200 bg-black/80 border border-amber-500/40 px-2 py-0.5 rounded-md truncate">
              Sin fuente antes · Reprobar
            </span>
          )}
          {!isMarkedUnavailable && isSaved && (
            <span
              title="En tus listas"
              className="absolute top-2 right-2 w-6 h-6 rounded-md bg-black/75 border border-amber-400/50 text-amber-400 flex items-center justify-center"
            >
              <Bookmark className="w-3.5 h-3.5 fill-amber-400" />
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />
          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-100">
            <span className="text-amber-300 font-semibold">
              {item.rating ? `★ ${item.rating}` : 'IMDb'}
            </span>
            <span className="text-slate-200/90 truncate ml-1.5">{item.year}</span>
          </div>
        </div>
        <p className="text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 mt-2 group-hover:text-amber-300 transition-colors">
          {item.title}
        </p>
        <p className="text-[11px] text-slate-400 truncate mt-0.5">
          {item.countryLabel}
          {item.genres[0] ? ` · ${item.genres[0]}` : ''}
        </p>
      </button>
    );
  };

  // Sleek Vertical Pandrama Poster Card
  const renderPandramaCard = (item: PandramaItemSummary, keyPrefix: string, isGrid = false) => {
    const imgBroken = !item.poster || Boolean(brokenImages[item.poster]);
    const isSaved = savedKeysSet.has(`dorama:${item.slug}`);
    return (
      <button
        key={`${keyPrefix}-${item.id}-${item.slug}`}
        type="button"
        onClick={() => {
          setShowListPickerInModal(false);
          openPandramaDrama(item);
        }}
        className={`group text-left flex flex-col items-stretch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-2xl ${
          isGrid ? 'w-full' : 'w-[140px] sm:w-[168px] shrink-0 snap-start'
        }`}
      >
        <div className="w-full aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 bg-[#121622] shadow-lg relative">
          {!imgBroken ? (
            <img
              src={item.poster}
              alt={item.title}
              loading="lazy"
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => markImageBroken(item.poster)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-gradient-to-br from-slate-900 to-slate-950">
              <Tv className="w-7 h-7 text-amber-400/70 mb-2" />
              <span className="text-xs font-semibold text-slate-200 line-clamp-3">{item.title}</span>
            </div>
          )}
          {isSaved && (
            <span
              title="En tus listas"
              className="absolute top-2 right-2 w-6 h-6 rounded-md bg-black/75 border border-amber-400/50 text-amber-400 flex items-center justify-center"
            >
              <Bookmark className="w-3.5 h-3.5 fill-amber-400" />
            </span>
          )}
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />
          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-100">
            <span className="text-amber-300 font-semibold">
              {item.rating ? `★ ${item.rating}` : item.hasSpanishAudio ? 'Latino' : ''}
            </span>
            <span className="text-slate-200/90 truncate ml-1.5">
              {item.episodesCount > 0 ? `${item.episodesCount} eps` : item.year}
            </span>
          </div>
        </div>
        <p className="text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 mt-2 group-hover:text-amber-300 transition-colors">
          {item.title}
        </p>
        <p className="text-[11px] text-slate-400 truncate mt-0.5">
          {item.country}
          {item.hasSpanishAudio ? ' · Audio Latino' : item.year ? ` · ${item.year}` : ''}
        </p>
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-6 sm:gap-7 pb-10">
      {/* Compact Header + Clean 2-Tab Switcher + Search */}
      <section className="flex flex-col gap-3.5 border-b border-slate-800/70 pb-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
              Novelas y Dramas
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Catálogo oficial IMDb (Mexicanas, Turcas y Latinas vía VK Video sin anuncios) · Doramas en Español Latino
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Secciones de Dramas"
            className="inline-flex items-center gap-1 p-1 bg-[#11141E] border border-slate-800 rounded-xl self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'novelas'}
              onClick={() => setActiveTab('novelas')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'novelas'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Tv className="w-4 h-4 shrink-0" />
              Novelas (IMDb)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'doramas'}
              onClick={() => setActiveTab('doramas')}
              className={`min-h-[38px] px-3 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'doramas'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" />
              Doramas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'listas'}
              onClick={() => setActiveTab('listas')}
              className={`min-h-[38px] px-3 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'listas'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Bookmark className="w-4 h-4 shrink-0" />
              Mis listas{totalUniqueSavedCount > 0 ? ` (${totalUniqueSavedCount})` : ''}
            </button>
          </div>
        </div>

        {/* Search & Filters for Novelas (IMDb) */}
        {activeTab === 'novelas' && (
          <div className="flex flex-col gap-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runNovelaSearch();
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={novelaSearchInput}
                  onChange={(e) => setNovelaSearchInput(e.target.value)}
                  placeholder="Buscar novela mexicana, turca o latina (ej. Rubí, La desalmada, Tierra amarga)..."
                  className="w-full min-h-[44px] pl-10 pr-9 bg-[#11141E] border border-slate-800 focus:border-amber-500 rounded-xl text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-colors"
                />
                {novelaSearchInput && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => {
                      setNovelaSearchInput('');
                      setNovelaSearchQueryDone('');
                      setNovelaSearchItems([]);
                      setNovelaSearchError(null);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={novelaSearching || novelaSearchInput.trim().length < 2}
                className="min-h-[44px] px-4 sm:px-5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs sm:text-sm rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                {novelaSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Buscar
              </button>
            </form>

            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'mx', label: 'Mexicanas' },
                  { id: 'tr', label: 'Turcas' },
                  { id: 'latam', label: 'Colombianas y Latinas' }
                ] as Array<{ id: NovelaRegionFilter; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setRegionFilter(f.id);
                    setShowUnavailableView(false);
                    if (novelaSearchQueryDone) {
                      setNovelaSearchQueryDone('');
                      setNovelaSearchInput('');
                      setNovelaSearchItems([]);
                    }
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    regionFilter === f.id && !showUnavailableView && !novelaSearchQueryDone
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-[#11141E] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setShowUnavailableView((v) => !v);
                  if (novelaSearchQueryDone) {
                    setNovelaSearchQueryDone('');
                    setNovelaSearchInput('');
                    setNovelaSearchItems([]);
                  }
                }}
                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  showUnavailableView && !novelaSearchQueryDone
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-[#11141E] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                No disponibles{unavailableList.length > 0 ? ` (${unavailableList.length})` : ''}
              </button>
              <span className="text-slate-700 text-xs shrink-0">|</span>
              {QUICK_NOVELA_SUGGESTIONS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => {
                    setShowUnavailableView(false);
                    runNovelaSearch(term);
                  }}
                  className="min-h-[34px] px-3 py-1 bg-[#11141E] hover:bg-slate-800 border border-slate-800 rounded-lg text-xs text-slate-300 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search & Filters for Doramas (Pandrama) */}
        {activeTab === 'doramas' && (
          <div className="flex flex-col gap-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runPandramaSearch();
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pdSearchInput}
                  onChange={(e) => setPdSearchInput(e.target.value)}
                  placeholder="Buscar dorama coreano, chino o japonés..."
                  className="w-full min-h-[44px] pl-10 pr-9 bg-[#11141E] border border-slate-800 focus:border-amber-500 rounded-xl text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-colors"
                />
                {pdSearchInput && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => {
                      setPdSearchInput('');
                      setPdSearchQueryDone('');
                      setPdSearchItems([]);
                      setPdSearchError(null);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={pdSearching || pdSearchInput.trim().length < 2}
                className="min-h-[44px] px-4 sm:px-5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs sm:text-sm rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                {pdSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                Buscar
              </button>
            </form>

            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
              <button
                type="button"
                onClick={() => setPdOnlyLatino((v) => !v)}
                className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 ${
                  pdOnlyLatino
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-[#11141E] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                Solo Español Latino
              </button>
              <span className="text-slate-700 text-xs shrink-0">|</span>
              {QUICK_PANDRAMA_SUGGESTIONS.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => runPandramaSearch(term)}
                  className="min-h-[34px] px-3 py-1 bg-[#11141E] hover:bg-slate-800 border border-slate-800 rounded-lg text-xs text-slate-300 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Continue Watching Row (Compact portrait cards with official posters) */}
      {continueWatchingList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400" />
              Continuar viendo
            </h2>
            <span className="text-xs text-slate-400">Toca para retomar tu capítulo</span>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-slate-700">
            {continueWatchingList.map((entry) => (
              <div
                key={entry.key}
                className="relative group w-[250px] sm:w-[275px] shrink-0 snap-start rounded-xl bg-[#11141E] border border-white/10 hover:border-amber-400/60 overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => handleResumeProgress(entry)}
                  className="w-full text-left flex items-center gap-3 p-2.5 focus-visible:outline-none"
                >
                  <div className="w-12 h-[72px] shrink-0 rounded-lg overflow-hidden bg-slate-900 relative">
                    {entry.thumbnail && !brokenImages[entry.thumbnail] ? (
                      <img
                        src={entry.thumbnail}
                        alt={entry.title}
                        referrerPolicy="no-referrer"
                        onError={() => markImageBroken(entry.thumbnail)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-500">
                        <Tv className="w-5 h-5" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play className="w-4 h-4 text-amber-400 fill-amber-400" />
                    </div>
                  </div>
                  <div className="min-w-0 flex-1 pr-5">
                    <p className="text-xs sm:text-sm font-semibold text-white line-clamp-1 group-hover:text-amber-300">
                      {entry.title}
                    </p>
                    <p className="text-[11px] text-amber-300/90 line-clamp-1 mt-0.5">
                      {entry.lastEpisodeLabel}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {entry.elapsedSeconds && entry.elapsedSeconds >= 10
                        ? `En ${formatDramaClock(entry.elapsedSeconds)}${
                            entry.durationSeconds && entry.durationSeconds > 0
                              ? ` / ${formatDramaClock(entry.durationSeconds)}`
                              : ''
                          } · ${entry.subtitle}`
                        : entry.subtitle}
                    </p>
                    {entry.elapsedSeconds &&
                      entry.elapsedSeconds >= 10 &&
                      entry.durationSeconds &&
                      entry.durationSeconds > 0 && (
                        <div className="mt-1.5 h-1 w-full bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-400 rounded-full"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(4, Math.round((entry.elapsedSeconds / entry.durationSeconds) * 100))
                              )}%`
                            }}
                          />
                        </div>
                      )}
                  </div>
                </button>
                <button
                  type="button"
                  title="Quitar de Continuar viendo"
                  onClick={() =>
                    setConfirmDialog({
                      title: 'Quitar de Continuar viendo',
                      message: `¿Seguro que quieres quitar «${entry.title}» de Continuar viendo?`,
                      confirmLabel: 'Quitar',
                      onConfirm: () => removeProgressEntry(entry.key)
                    })
                  }
                  className="absolute top-2 right-2 w-6 h-6 rounded-md bg-black/60 hover:bg-red-600 text-slate-300 hover:text-white flex items-center justify-center transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* =====================================================================
          TAB 1: NOVELAS (OFFICIAL IMDb CATALOG -> SMART VK VIDEO MATCHER)
         ===================================================================== */}
      {activeTab === 'novelas' && (
        <div className="flex flex-col gap-7">
          {novelaSearchError && (
            <div className="rounded-xl border border-red-500/30 bg-red-950/30 px-4 py-3 text-sm text-red-200">
              {novelaSearchError}
            </div>
          )}

          {/* IMDb Search Results */}
          {novelaSearchQueryDone && !novelaSearching && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  Resultados para «{novelaSearchQueryDone}»
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setNovelaSearchInput('');
                    setNovelaSearchQueryDone('');
                    setNovelaSearchItems([]);
                  }}
                  className="text-xs font-semibold text-amber-400 hover:text-amber-300"
                >
                  Ver catálogo completo
                </button>
              </div>

              {novelaSearchItems.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#11141E] p-8 text-center">
                  <p className="text-sm font-semibold text-slate-200">
                    No encontramos esa novela en IMDb.
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Prueba con otro título o menos palabras (ej. «Rubí», «Tierra amarga», «La desalmada»).
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                  {novelaSearchItems.map((item) => renderNovelaCard(item, 'imdb-search', true))}
                </div>
              )}
            </div>
          )}

          {/* Dedicated «No disponibles» Panel with Batch Recheck Button */}
          {!novelaSearchQueryDone && showUnavailableView && (
            <section className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-[#11141E] p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                    <EyeOff className="w-4 h-4 text-amber-400" />
                    Novelas no disponibles ({unavailableList.length})
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Se ocultan automáticamente de los carruseles para mantener el catálogo limpio. Comprueba aquí cuándo ya tengan capítulos en VK.
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    disabled={batchChecking || unavailableList.length === 0}
                    onClick={checkAllUnavailableNovelas}
                    className="min-h-[38px] px-3.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-xs sm:text-sm rounded-xl flex items-center gap-1.5 transition-colors"
                  >
                    {batchChecking ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {batchProgress
                          ? `Comprobando ${batchProgress.current}/${batchProgress.total}…`
                          : 'Comprobando…'}
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4" />
                        Comprobar no disponibles
                      </>
                    )}
                  </button>
                  {unavailableList.length > 0 && (
                    <button
                      type="button"
                      disabled={batchChecking}
                      onClick={() =>
                        setConfirmDialog({
                          title: 'Restaurar todas las novelas',
                          message: `¿Seguro que quieres vaciar «No disponibles» y devolver las ${unavailableList.length} novelas a los carruseles?`,
                          confirmLabel: 'Restaurar todas',
                          onConfirm: () => clearAllUnavailable()
                        })
                      }
                      className="min-h-[38px] px-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-semibold text-xs rounded-xl transition-colors"
                    >
                      Restaurar todas
                    </button>
                  )}
                </div>
              </div>

              {batchDoneSummary && (
                <div className="rounded-xl border border-slate-700/80 bg-slate-900/80 px-3.5 py-2.5 text-xs sm:text-sm text-slate-200 flex items-center justify-between gap-2">
                  <span>{batchDoneSummary}</span>
                  <button
                    type="button"
                    onClick={() => setBatchDoneSummary(null)}
                    className="text-slate-400 hover:text-white p-1"
                    aria-label="Cerrar aviso"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Newly Restored (Signaled in Emerald Green!) */}
              {newlyRestoredItems.length > 0 && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/25 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm font-bold text-emerald-300 flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      ¡Ya disponibles y devueltas a los carruseles! ({newlyRestoredItems.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => setNewlyRestoredItems([])}
                      className="text-[11px] font-semibold text-emerald-300/80 hover:text-emerald-200"
                    >
                      Ocultar aviso
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {newlyRestoredItems.map((item) => (
                      <div
                        key={`restored-${item.imdbId}`}
                        className="flex items-center gap-3 p-2 rounded-xl bg-black/35 border border-emerald-500/30"
                      >
                        <img
                          src={item.poster}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-10 h-14 rounded-lg object-cover shrink-0 bg-slate-900"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-semibold text-white truncate">{item.title}</p>
                          <p className="text-[11px] text-emerald-300/90 truncate">
                            {item.countryLabel}
                            {item.year ? ` · ${item.year}` : ''} · Lista en VK
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openNovelaModal(item)}
                          className="min-h-[32px] px-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold rounded-lg shrink-0 flex items-center gap-1"
                        >
                          <Play className="w-3 h-3 fill-slate-950" />
                          Ver
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {unavailableList.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-semibold text-slate-200">
                    No tienes novelas en la lista de no disponibles.
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Cuando abras una novela que aún no tenga capítulos en VK Video, aparecerá aquí automáticamente y se ocultará de los carruseles.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {unavailableList.map((entry) => {
                    const isCheckingThis = checkingSingleId === entry.imdbId;
                    return (
                      <div
                        key={entry.imdbId}
                        className="flex items-center gap-3 p-2.5 rounded-xl bg-[#0D111C] border border-slate-800/90"
                      >
                        <img
                          src={entry.novela.poster}
                          alt={entry.novela.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-[72px] rounded-lg object-cover shrink-0 bg-slate-900 border border-white/10"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-xs sm:text-sm font-semibold text-white line-clamp-1">
                            {entry.novela.title}
                          </p>
                          <p className="text-[11px] text-slate-400 truncate">
                            {entry.novela.countryLabel}
                            {entry.novela.year ? ` · ${entry.novela.year}` : ''}
                            {entry.novela.rating ? ` · ★ ${entry.novela.rating}` : ''}
                          </p>
                          <p className="text-[10px] text-slate-500">{formatCheckedAgo(entry.checkedAt)}</p>
                          <div className="flex items-center gap-1.5 pt-0.5">
                            <button
                              type="button"
                              disabled={batchChecking || isCheckingThis}
                              onClick={() => recheckSingleUnavailable(entry)}
                              className="min-h-[28px] px-2.5 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-semibold rounded-lg flex items-center gap-1 disabled:opacity-50"
                            >
                              {isCheckingThis ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3 h-3" />
                              )}
                              Comprobar
                            </button>
                            <button
                              type="button"
                              disabled={batchChecking}
                              onClick={() => restoreNovelaFromUnavailable(entry.imdbId)}
                              title="Devolver al carrusel"
                              className="min-h-[28px] px-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold rounded-lg flex items-center gap-1 disabled:opacity-50"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Devolver
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* IMDb Official Novelas Home Carousels */}
          {!novelaSearchQueryDone && !showUnavailableView && (
            <>
              {imdbHomeLoading && !imdbHomeLoaded ? (
                <div className="flex flex-col gap-6">
                  {[0, 1, 2].map((r) => (
                    <div key={r} className="space-y-3">
                      <div className="h-5 w-56 bg-slate-800/80 rounded animate-pulse" />
                      <div className="flex gap-3.5 overflow-hidden">
                        {[0, 1, 2, 3, 4, 5].map((c) => (
                          <div key={c} className="w-[140px] sm:w-[168px] shrink-0 space-y-2">
                            <div className="w-full aspect-[2/3] rounded-2xl bg-slate-800/60 animate-pulse" />
                            <div className="h-3.5 w-4/5 bg-slate-800/60 rounded animate-pulse" />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : imdbHomeError ? (
                <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-red-200">{imdbHomeError}</p>
                  <button
                    type="button"
                    onClick={fetchImdbHome}
                    className="inline-flex items-center gap-2 min-h-[40px] px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm rounded-xl"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Reintentar
                  </button>
                </div>
              ) : (
                visibleImdbSections.map((section) => (
                  <section key={section.id} className="space-y-3">
                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <h2 className="text-base sm:text-lg font-bold text-white">{section.title}</h2>
                        <p className="text-xs text-slate-400">{section.subtitle}</p>
                      </div>
                      <div className="hidden sm:flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => scrollRow(`imdb-${section.id}`, 'left')}
                          aria-label="Desplazar izquierda"
                          className="w-8 h-8 rounded-lg bg-[#11141E] hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollRow(`imdb-${section.id}`, 'right')}
                          aria-label="Desplazar derecha"
                          className="w-8 h-8 rounded-lg bg-[#11141E] hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div
                      ref={(el) => {
                        rowRefs.current[`imdb-${section.id}`] = el;
                      }}
                      className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-slate-700"
                    >
                      {section.items.map((item) => renderNovelaCard(item, `imdb-${section.id}`, false))}
                    </div>
                  </section>
                ))
              )}
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 2: DORAMAS (PANDRAMA — ASIAN DRAMAS EN ESPAÑOL LATINO & SUB)
         ===================================================================== */}
      {activeTab === 'doramas' && (
        <div className="flex flex-col gap-7">
          {pdSearchError && (
            <div className="rounded-xl border border-red-500/30 bg-red-950/30 px-4 py-3 text-sm text-red-200">
              {pdSearchError}
            </div>
          )}

          {pdSearchQueryDone && !pdSearching && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  Resultados para «{pdSearchQueryDone}»
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setPdSearchInput('');
                    setPdSearchQueryDone('');
                    setPdSearchItems([]);
                  }}
                  className="text-xs font-semibold text-amber-400 hover:text-amber-300"
                >
                  Volver al catálogo
                </button>
              </div>

              {pdSearchItems.length === 0 ? (
                <div className="rounded-xl border border-slate-800 bg-[#11141E] p-8 text-center">
                  <p className="text-sm font-semibold text-slate-200">
                    No se encontraron doramas con ese nombre.
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Intenta con el título corto o en inglés (ej. «Goblin», «Belleza verdadera»).
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                  {pdSearchItems.map((item) => renderPandramaCard(item, 'pd-search', true))}
                </div>
              )}
            </div>
          )}

          {!pdSearchQueryDone && (
            <>
              {pdHomeLoading && !pdHomeLoaded ? (
                <div className="flex flex-col gap-6">
                  {[0, 1].map((r) => (
                    <div key={r} className="space-y-3">
                      <div className="h-5 w-48 bg-slate-800/80 rounded animate-pulse" />
                      <div className="flex gap-3.5 overflow-hidden">
                        {[0, 1, 2, 3, 4, 5].map((c) => (
                          <div key={c} className="w-[140px] sm:w-[168px] shrink-0 space-y-2">
                            <div className="w-full aspect-[2/3] rounded-2xl bg-slate-800/60 animate-pulse" />
                            <div className="h-3.5 w-4/5 bg-slate-800/60 rounded animate-pulse" />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : pdHomeError ? (
                <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-6 text-center space-y-3">
                  <p className="text-sm font-semibold text-red-200">{pdHomeError}</p>
                  <button
                    type="button"
                    onClick={fetchPandramaHome}
                    className="inline-flex items-center gap-2 min-h-[40px] px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm rounded-xl"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Reintentar
                  </button>
                </div>
              ) : (
                visiblePandramaSections.map((section) => (
                  <section key={section.slug} className="space-y-3">
                    <div className="flex items-end justify-between gap-2">
                      <div>
                        <h2 className="text-base sm:text-lg font-bold text-white">{section.title}</h2>
                        <p className="text-xs text-slate-400">{section.subtitle}</p>
                      </div>
                      <div className="hidden sm:flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => scrollRow(`pd-${section.slug}`, 'left')}
                          aria-label="Desplazar izquierda"
                          className="w-8 h-8 rounded-lg bg-[#11141E] hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => scrollRow(`pd-${section.slug}`, 'right')}
                          aria-label="Desplazar derecha"
                          className="w-8 h-8 rounded-lg bg-[#11141E] hover:bg-slate-800 border border-slate-800 text-slate-300 flex items-center justify-center"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div
                      ref={(el) => {
                        rowRefs.current[`pd-${section.slug}`] = el;
                      }}
                      className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory scrollbar-thin scrollbar-thumb-slate-700"
                    >
                      {section.items.map((item) => renderPandramaCard(item, `pd-${section.slug}`, false))}
                    </div>
                  </section>
                ))
              )}
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 3: MIS LISTAS (LIGHTWEIGHT UNIFIED LISTS FOR NOVELAS & DORAMAS)
         ===================================================================== */}
      {activeTab === 'listas' && (
        <section className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-[#11141E] p-4 sm:p-5">
          {/* List Selector Chips + Compact Create Input */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
              {userLists.map((list) => {
                const isActive = activeUserList?.id === list.id;
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => setSelectedListId(list.id)}
                    className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                        : 'bg-[#0D111C] border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {list.name}
                    <span className="text-[11px] font-mono opacity-75">({list.items.length})</span>
                  </button>
                );
              })}
            </div>

            {userLists.length < 10 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createDramaList(newListName);
                }}
                className="flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="Nueva lista (ej. Mamá)..."
                  maxLength={36}
                  className="h-9 w-44 sm:w-48 px-3 bg-[#0D111C] border border-slate-800 focus:border-amber-500 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 outline-none"
                />
                <button
                  type="submit"
                  disabled={newListName.trim().length < 2}
                  className="h-9 px-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold rounded-lg flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Crear
                </button>
              </form>
            )}
          </div>

          {activeUserList && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-white">
                    {activeUserList.name} ({activeUserList.items.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Guarda novelas o doramas desde su reproductor con el botón «Guardar».
                  </p>
                </div>

                {!activeUserList.isDefault && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDialog({
                        title: 'Eliminar lista',
                        message: `¿Seguro que quieres eliminar la lista «${activeUserList.name}» y todos sus elementos guardados?`,
                        confirmLabel: 'Eliminar lista',
                        onConfirm: () => deleteDramaList(activeUserList.id)
                      })
                    }
                    className="min-h-[34px] px-3 bg-red-950/50 hover:bg-red-900/60 border border-red-500/30 text-red-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar lista
                  </button>
                )}
              </div>

              {activeUserList.items.length === 0 ? (
                <div className="py-10 text-center rounded-xl border border-dashed border-slate-800 bg-[#0D111C]/60">
                  <Bookmark className="w-7 h-7 text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-200">
                    Esta lista está vacía
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                    Abre cualquier novela o dorama y toca «Guardar» para añadirlo aquí en un toque.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
                  {activeUserList.items.map((saved) => (
                    <div key={saved.key} className="relative group flex flex-col">
                      <button
                        type="button"
                        onClick={() => {
                          setShowListPickerInModal(false);
                          if (saved.kind === 'novela' && saved.novela) {
                            openNovelaModal(saved.novela);
                          } else if (saved.kind === 'dorama' && saved.dorama) {
                            openPandramaDrama(saved.dorama);
                          }
                        }}
                        className="text-left flex flex-col items-stretch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-2xl w-full"
                      >
                        <div className="w-full aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 group-hover:border-amber-400/70 bg-[#121622] shadow-lg relative">
                          {saved.poster && !brokenImages[saved.poster] ? (
                            <img
                              src={saved.poster}
                              alt={saved.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onError={() => markImageBroken(saved.poster)}
                              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-slate-900">
                              <Tv className="w-7 h-7 text-amber-400/70 mb-2" />
                              <span className="text-xs font-semibold text-slate-200 line-clamp-3">
                                {saved.title}
                              </span>
                            </div>
                          )}
                          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />
                          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-100">
                            <span className="text-amber-300 font-semibold">
                              {saved.rating ? `★ ${saved.rating}` : saved.kind === 'novela' ? 'Novela' : 'Dorama'}
                            </span>
                            <span className="text-slate-200/90 truncate ml-1.5">{saved.year}</span>
                          </div>
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-slate-100 line-clamp-1 mt-2 group-hover:text-amber-300 transition-colors">
                          {saved.title}
                        </p>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">{saved.subtitle}</p>
                      </button>

                      <button
                        type="button"
                        title={`Quitar de ${activeUserList.name}`}
                        onClick={() =>
                          setConfirmDialog({
                            title: `Quitar de «${activeUserList.name}»`,
                            message: `¿Seguro que quieres quitar «${saved.title}» de la lista «${activeUserList.name}»?`,
                            confirmLabel: 'Quitar',
                            onConfirm: () => removeItemFromDramaList(activeUserList.id, saved.key)
                          })
                        }
                        className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/75 hover:bg-red-600 text-slate-200 hover:text-white flex items-center justify-center transition-colors border border-white/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* =====================================================================
          FULL-SCREEN VIEW 1: IMDb NOVELA DETAIL + SMART SPANISH VK VIDEO PLAYER
         ===================================================================== */}
      {activeNovelaModal && (
        <div className="fixed inset-0 z-50 bg-[#090A0F] flex flex-col overflow-hidden">
          <div className="w-full h-full flex flex-col overflow-hidden">
            {/* Compact Full-Screen Header Bar */}
            <div className="flex items-center justify-between gap-2.5 px-3 sm:px-5 py-2.5 border-b border-slate-800/90 bg-[#0D111C] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  aria-label="Volver"
                  onClick={closeNovelaModal}
                  className="h-9 px-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-100 flex items-center gap-1 text-xs font-semibold shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Volver</span>
                </button>
                {activeNovelaModal.novela.poster && (
                  <img
                    src={activeNovelaModal.novela.poster}
                    alt={activeNovelaModal.novela.title}
                    referrerPolicy="no-referrer"
                    className="w-8 h-11 rounded-md object-cover border border-white/10 shrink-0"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white truncate leading-tight">
                    {activeNovelaModal.novela.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 truncate mt-0.5">
                    {activeNovelaModal.novela.countryLabel}
                    {activeNovelaModal.novela.year ? ` · ${activeNovelaModal.novela.year}` : ''}
                    {activeNovelaModal.novela.rating ? ` · ★ ${activeNovelaModal.novela.rating}` : ''}
                    {activeNovelaModal.novela.genres.length > 0
                      ? ` · ${activeNovelaModal.novela.genres.slice(0, 2).join(', ')}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowListPickerInModal((v) => !v)}
                  className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    savedKeysSet.has(`novela:${activeNovelaModal.novela.imdbId}`)
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${
                      savedKeysSet.has(`novela:${activeNovelaModal.novela.imdbId}`) ? 'fill-amber-400' : ''
                    }`}
                  />
                  <span>Guardar</span>
                </button>
                <button
                  type="button"
                  aria-label="Cerrar"
                  onClick={closeNovelaModal}
                  className="hidden sm:flex w-9 h-9 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Inline Quick List Picker */}
            {showListPickerInModal && (
              <div className="px-4 py-2.5 bg-[#0D111C] border-b border-slate-800 flex items-center gap-2 overflow-x-auto scrollbar-none">
                <span className="text-[11px] font-semibold text-slate-400 shrink-0">Guardar en:</span>
                {userLists.map((list) => {
                  const key = `novela:${activeNovelaModal.novela.imdbId}`;
                  const inList = list.items.some((x) => x.key === key);
                  const payload: DramaSavedListItem = {
                    key,
                    kind: 'novela',
                    title: activeNovelaModal.novela.title,
                    subtitle: activeNovelaModal.novela.countryLabel,
                    poster: activeNovelaModal.novela.poster,
                    rating: activeNovelaModal.novela.rating,
                    year: activeNovelaModal.novela.year,
                    novela: activeNovelaModal.novela,
                    addedAt: Date.now()
                  };
                  return (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => toggleItemInDramaList(list.id, payload)}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
                        inList
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#121726] border-slate-700 text-slate-200 hover:border-amber-500/50'
                      }`}
                    >
                      {inList ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      {list.name}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Matching Loading State */}
            {activeNovelaModal.matchingVk ? (
              <div className="flex-1 overflow-y-auto p-6 sm:p-10 flex flex-col items-center justify-center text-center gap-4">
                <Loader2 className="w-9 h-9 animate-spin text-amber-400" />
                <div>
                  <p className="text-sm sm:text-base font-semibold text-white">
                    Buscando capítulos en español en VK Video…
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-md">
                    Filtrando listas completas y capítulos en español para «{activeNovelaModal.novela.title}».
                  </p>
                </div>
                {activeNovelaModal.novela.synopsis && (
                  <p className="text-xs text-slate-400 max-w-xl leading-relaxed border-t border-slate-800/80 pt-4 mt-2">
                    {activeNovelaModal.novela.synopsis}
                  </p>
                )}
              </div>
            ) : activeNovelaModal.matchError ? (
              <div className="flex-1 p-8 flex flex-col items-center justify-center text-center gap-3">
                <p className="text-sm font-semibold text-red-300">{activeNovelaModal.matchError}</p>
                <button
                  type="button"
                  onClick={() => openNovelaModal(activeNovelaModal.novela)}
                  className="inline-flex items-center gap-2 min-h-[40px] px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm rounded-xl"
                >
                  <RefreshCw className="w-4 h-4" />
                  Reintentar
                </button>
              </div>
            ) : !activeNovelaModal.available ? (
              /* Clean, honest "No disponible por ahora" empty state */
              <div className="flex-1 overflow-y-auto p-6 sm:p-10 flex flex-col items-center justify-center text-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-slate-400">
                  <Info className="w-7 h-7" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h4 className="text-base sm:text-lg font-bold text-white">
                    No disponible por ahora
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-400">
                    Esta novela todavía no tiene una lista completa de capítulos en español en VK Video. Se ocultó de los carruseles y se guardó en <span className="text-amber-300 font-semibold">No disponibles</span> para que puedas comprobarla más adelante o buscarla directamente por nombre.
                  </p>
                </div>
                {activeNovelaModal.novela.synopsis && (
                  <p className="text-xs text-slate-400 max-w-xl leading-relaxed border-t border-slate-800/80 pt-4 mt-1">
                    {activeNovelaModal.novela.synopsis}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setActiveNovelaModal(null)}
                  className="min-h-[40px] px-5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-semibold rounded-xl"
                >
                  Volver al catálogo
                </button>
              </div>
            ) : (
              /* Available in VK Video — Full-Screen Player + Compact Mando Directo + Chapters */
              <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
                {/* Left / Top: Player + Compact Non-Clipped Mando Directo */}
                <div className="lg:flex-1 flex flex-col bg-black shrink-0 lg:min-h-0 lg:overflow-y-auto">
                  <div
                    ref={vkPlayerBoxRef}
                    className={
                      isDramaFullscreen
                        ? 'fixed inset-0 z-[90] bg-black flex flex-col'
                        : 'relative w-full aspect-video bg-black shrink-0 overflow-hidden'
                    }
                  >
                    <div
                      className={
                        isDramaFullscreen
                          ? 'relative flex-1 w-full min-h-0 bg-black overflow-hidden'
                          : 'relative w-full h-full overflow-hidden'
                      }
                    >
                      {activeNovelaModal.loadingEpisodes ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                          <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
                          <span className="text-xs">Cargando capítulos desde VK Video…</span>
                        </div>
                      ) : currentNovelaEpisode ? (
                        <>
                          <iframe
                            ref={vkIframeRef}
                            key={`${currentNovelaEpisode.key}-${vkReloadNonce}`}
                            src={currentVkEmbedUrl}
                            title={currentNovelaEpisode.title}
                            onLoad={() => {
                              sendVkPlayerCommand({ method: 'init' });
                            }}
                            className={`w-full h-full border-0 origin-center transition-transform duration-200 ${dramaVideoFitMeta.className}`}
                            allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock"
                            allowFullScreen
                            referrerPolicy="no-referrer-when-downgrade"
                          />

                          {/* Clean Pause Veil: hides VK's "Ver también / Similar" suggestions when paused */}
                          {vkHasStarted && !vkIsPlaying && !vkPauseVeilDismissed && (
                            <div className="absolute inset-0 z-10 bg-[#090A0F]/90 backdrop-blur-md flex flex-col items-center justify-center gap-2.5 p-4 text-center">
                              <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                                En pausa
                              </span>
                              <p className="text-xs sm:text-sm font-semibold text-white line-clamp-1 max-w-md">
                                {currentNovelaEpisode.title}
                              </p>
                              {vkTimeDisplay && (
                                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                  {vkTimeDisplay}
                                </span>
                              )}
                              <div className="flex items-center gap-2 mt-1">
                                <button
                                  type="button"
                                  onClick={handleVkDirectPlay}
                                  className="min-h-[40px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-2 shadow-lg"
                                >
                                  <Play className="w-4 h-4 fill-current" />
                                  Reanudar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setVkPauseVeilDismissed(true)}
                                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-medium"
                                >
                                  Ver controles VK
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300">
                          <Info className="w-8 h-8 text-slate-500 mb-2" />
                          <p className="text-sm font-semibold">
                            {activeNovelaModal.episodesError || 'No disponible por ahora'}
                          </p>
                        </div>
                      )}

                      {isDramaFullscreen && hideFsControlBar && (
                        <button
                          type="button"
                          onClick={() => setHideFsControlBar(false)}
                          className="absolute bottom-3 right-3 z-20 min-h-[36px] px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm"
                        >
                          <Minimize2 className="w-3.5 h-3.5" />
                          Mando / Salir
                        </button>
                      )}
                    </div>

                    {/* Slim Mando Directo Dock inside Fullscreen — never covers video */}
                    {isDramaFullscreen && !hideFsControlBar && currentNovelaEpisode && (
                      <div className="bg-[#0B0E17] border-t border-slate-800 px-3 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={handleVkDirectPlay}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            Play
                          </button>
                          <button
                            type="button"
                            onClick={handleVkDirectPause}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-medium text-xs flex items-center gap-1"
                          >
                            <Pause className="w-3.5 h-3.5 text-amber-400" />
                            Pausa
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVkSeekDelta(-10)}
                            className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-mono text-xs flex items-center gap-1"
                          >
                            <Rewind className="w-3.5 h-3.5 text-amber-400" />
                            -10s
                          </button>
                          <button
                            type="button"
                            onClick={() => handleVkSeekDelta(10)}
                            className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-mono text-xs flex items-center gap-1"
                          >
                            <FastForward className="w-3.5 h-3.5 text-amber-400" />
                            +10s
                          </button>
                          <button
                            type="button"
                            onClick={handleVkToggleMute}
                            className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs flex items-center gap-1"
                          >
                            {vkIsMuted ? (
                              <>
                                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                                Audio
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                                Silenciar
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={cycleDramaVideoFit}
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 ${
                              dramaVideoFit !== 'normal'
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                                : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
                            }`}
                          >
                            <ZoomIn className="w-3.5 h-3.5 text-amber-400" />
                            {dramaVideoFitMeta.label}
                          </button>
                          {vkTimeDisplay && (
                            <span className="text-[11px] font-mono tabular-nums text-slate-400 px-1">
                              {vkTimeDisplay}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={activeNovelaModal.currentIndex <= 0}
                            onClick={() => selectNovelaEpisodeIndex(activeNovelaModal.currentIndex - 1)}
                            className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1"
                          >
                            <SkipBack className="w-3.5 h-3.5" />
                            Ant.
                          </button>
                          <button
                            type="button"
                            disabled={activeNovelaModal.currentIndex >= activeNovelaModal.episodes.length - 1}
                            onClick={() => selectNovelaEpisodeIndex(activeNovelaModal.currentIndex + 1)}
                            className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-800 text-slate-200 text-xs font-semibold flex items-center gap-1"
                          >
                            Sig.
                            <SkipForward className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setHideFsControlBar(true)}
                            className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-medium"
                          >
                            Ocultar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleDramaFullscreen(vkPlayerBoxRef.current)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1"
                          >
                            <Minimize2 className="w-3.5 h-3.5" />
                            Salir
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Compact Non-Clipped Mando Directo + Source / Playlist Switcher + Chapter Nav */}
                  <div className="px-3 py-2.5 bg-[#101524] border-t border-slate-800 space-y-2 shrink-0">
                    {currentNovelaEpisode && (
                      <>
                        {/* EXTERNAL REMOTE CONTROL BAR ("Mando Directo") — Compact 2-row grid on mobile so nothing ever clips */}
                        <div className="bg-[#0B0E17] border border-slate-800/90 rounded-xl p-2 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 px-0.5">
                            <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">
                              Mando Directo
                            </span>
                            {vkTimeDisplay && (
                              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                {vkTimeDisplay}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleVkDirectPlay}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg font-semibold text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap ${
                                vkIsPlaying
                                  ? 'bg-amber-400 text-slate-950'
                                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                              }`}
                            >
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Play</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleVkDirectPause}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-medium text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <Pause className="w-3.5 h-3.5 text-amber-400" />
                              <span>Pausa</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVkSeekDelta(-10)}
                              className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-mono text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <Rewind className="w-3.5 h-3.5 text-amber-400" />
                              <span>-10s</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVkSeekDelta(10)}
                              className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 font-mono text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <FastForward className="w-3.5 h-3.5 text-amber-400" />
                              <span>+10s</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleVkToggleMute}
                              className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              {vkIsMuted ? (
                                <>
                                  <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                                  <span>Audio</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                                  <span>Mute</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={cycleDramaVideoFit}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
                                dramaVideoFit !== 'normal'
                                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                                  : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
                              }`}
                            >
                              <ZoomIn className="w-3.5 h-3.5 text-amber-400" />
                              <span>{dramaVideoFitMeta.label}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setVkReloadNonce((n) => n + 1)}
                              className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                              <span>Recargar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleDramaFullscreen(vkPlayerBoxRef.current)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-semibold text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                            >
                              {isDramaFullscreen ? (
                                <>
                                  <Minimize2 className="w-3.5 h-3.5" />
                                  <span>Salir</span>
                                </>
                              ) : (
                                <>
                                  <Maximize2 className="w-3.5 h-3.5" />
                                  <span>Pantalla Completa</span>
                                </>
                              )}
                            </button>
                          </div>

                          {dramaDirectHint && (
                            <p className="w-full text-[11px] text-amber-300/95 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                              {dramaDirectHint}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-semibold text-white line-clamp-1">
                              {currentNovelaEpisode.title}
                            </p>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              Capítulo {activeNovelaModal.currentIndex + 1} de {activeNovelaModal.episodes.length}
                              {currentNovelaEpisode.duration ? ` · ${currentNovelaEpisode.duration}` : ''}
                              {' · '}VK Video
                              {(currentNovelaEpisode.mayHaveForeignSubs ||
                                activeNovelaModal.albums.find(
                                  (a) => `album:${a.ownerId}_${a.albumId}` === activeNovelaModal.selectedSourceKey
                                )?.mayHaveForeignSubs) && (
                                <span className="text-amber-300/90"> · Respaldo (puede tener subtítulos)</span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={activeNovelaModal.currentIndex <= 0}
                              onClick={() => selectNovelaEpisodeIndex(activeNovelaModal.currentIndex - 1)}
                              className="min-h-[36px] px-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center gap-1"
                            >
                              <SkipBack className="w-3.5 h-3.5" />
                              Anterior
                            </button>
                            <button
                              type="button"
                              disabled={activeNovelaModal.currentIndex >= activeNovelaModal.episodes.length - 1}
                              onClick={() => selectNovelaEpisodeIndex(activeNovelaModal.currentIndex + 1)}
                              className="min-h-[36px] px-3.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold rounded-lg flex items-center gap-1"
                            >
                              Siguiente
                              <SkipForward className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </>
                    )}

                    {/* Alternative VK Playlists / Standalone Switcher */}
                    {(activeNovelaModal.albums.length > 1 ||
                      (activeNovelaModal.albums.length >= 1 && activeNovelaModal.standaloneVideos.length > 0)) && (
                      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1 border-t border-slate-800/80">
                        <span className="text-[11px] font-semibold text-slate-400 shrink-0 mr-1 flex items-center gap-1">
                          <ListVideo className="w-3.5 h-3.5 text-amber-400" />
                          Fuentes VK:
                        </span>
                        {activeNovelaModal.albums.slice(0, 5).map((alb, idx) => {
                          const key = `album:${alb.ownerId}_${alb.albumId}`;
                          const active = activeNovelaModal.selectedSourceKey === key;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() =>
                                loadVkAlbumForNovela(
                                  activeNovelaModal.novela,
                                  alb,
                                  activeNovelaModal.standaloneVideos,
                                  undefined,
                                  activeNovelaModal.albums.length
                                )
                              }
                              className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                                active
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-[#0F131F] border-slate-800 text-slate-300 hover:text-white'
                              }`}
                            >
                              {alb.mayHaveForeignSubs
                                ? `Respaldo ${idx + 1} (${alb.count} caps · puede tener subs)`
                                : `Lista ${idx + 1} (${alb.count} caps)`}
                            </button>
                          );
                        })}
                        {activeNovelaModal.standaloneVideos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveNovelaModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      selectedSourceKey: 'standalone',
                                      loadingEpisodes: false,
                                      episodesError: null,
                                      episodes: prev.standaloneVideos,
                                      currentIndex: 0
                                    }
                                  : prev
                              );
                            }}
                            className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                              activeNovelaModal.selectedSourceKey === 'standalone'
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-[#0F131F] border-slate-800 text-slate-300 hover:text-white'
                            }`}
                          >
                            Capítulos sueltos ({activeNovelaModal.standaloneVideos.length})
                          </button>
                        )}
                      </div>
                    )}

                    {activeNovelaModal.novela.synopsis && (
                      <p className="text-xs text-slate-400 line-clamp-2 hidden lg:block">
                        {activeNovelaModal.novela.synopsis}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right / Bottom: Episodes Sidebar — fills remaining viewport cleanly */}
                <div className="flex-1 min-h-0 lg:flex-none lg:w-[340px] xl:w-[370px] flex flex-col border-t lg:border-t-0 lg:border-l border-slate-800 bg-[#0B0F1A]">
                  <div className="p-3 border-b border-slate-800 space-y-2 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Film className="w-3.5 h-3.5 text-amber-400" />
                        Capítulos ({activeNovelaModal.episodes.length})
                      </span>
                      {activeNovelaModal.episodes.length >= 2 && (
                        <button
                          type="button"
                          onClick={reverseNovelaEpisodeOrder}
                          title="Invertir orden de capítulos"
                          className="text-[11px] font-semibold text-slate-300 hover:text-amber-300 flex items-center gap-1 px-2 py-1 rounded bg-slate-800/80"
                        >
                          <ArrowUpDown className="w-3 h-3" />
                          Invertir
                        </button>
                      )}
                    </div>
                    {activeNovelaModal.episodes.length > 6 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={novelaEpisodeFilter}
                          onChange={(e) => setNovelaEpisodeFilter(e.target.value)}
                          placeholder="Ir al capítulo (ej. 12)..."
                          className="w-full h-8 pl-8 pr-3 bg-[#151B2B] border border-slate-800 focus:border-amber-500 rounded-lg text-xs text-slate-100 placeholder:text-slate-500 outline-none"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin scrollbar-thumb-slate-700">
                    {filteredNovelaEpisodes.map(({ ep, idx }) => {
                      const isActive = idx === activeNovelaModal.currentIndex;
                      const watched = Boolean(
                        progressMap[`novela:${activeNovelaModal.novela.imdbId}`]?.watchedEpisodes?.includes(ep.key)
                      );
                      return (
                        <button
                          key={`${ep.key}-${idx}`}
                          type="button"
                          onClick={() => selectNovelaEpisodeIndex(idx)}
                          className={`w-full text-left flex items-center gap-2.5 p-2 rounded-lg transition-colors ${
                            isActive
                              ? 'bg-amber-500/20 border border-amber-500/50 text-white'
                              : 'hover:bg-slate-800/70 border border-transparent text-slate-300'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 rounded-md text-[11px] font-mono font-bold flex items-center justify-center shrink-0 tabular-nums ${
                              isActive
                                ? 'bg-amber-500 text-slate-950'
                                : watched
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {watched && !isActive ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium line-clamp-2 leading-snug">{ep.title}</p>
                            {ep.duration && (
                              <span className="text-[10px] font-mono text-slate-400">{ep.duration}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          FULL-SCREEN VIEW 2: PANDRAMA DORAMA PLAYER
         ===================================================================== */}
      {activePdModal && (
        <div className="fixed inset-0 z-50 bg-[#090A0F] flex flex-col overflow-hidden">
          <div className="w-full h-full flex flex-col overflow-hidden">
            {/* Compact Full-Screen Header Bar */}
            <div className="flex items-center justify-between gap-2.5 px-3 sm:px-5 py-2.5 border-b border-slate-800/90 bg-[#0D111C] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  aria-label="Volver"
                  onClick={() => {
                    setShowListPickerInModal(false);
                    setActivePdModal(null);
                  }}
                  className="h-9 px-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-100 flex items-center gap-1 text-xs font-semibold shrink-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">Volver</span>
                </button>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-white truncate leading-tight">
                    {activePdModal.summary.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-400 truncate mt-0.5">
                    {activePdModal.summary.country}
                    {activePdModal.summary.year ? ` · ${activePdModal.summary.year}` : ''}
                    {activePdModal.summary.rating ? ` · ★ ${activePdModal.summary.rating}` : ''}
                    {activePdModal.audioLanguages.length > 0
                      ? ` · ${activePdModal.audioLanguages.join(' / ')}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowListPickerInModal((v) => !v)}
                  className={`h-9 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                    savedKeysSet.has(`dorama:${activePdModal.slug}`)
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                      : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <Bookmark
                    className={`w-3.5 h-3.5 ${
                      savedKeysSet.has(`dorama:${activePdModal.slug}`) ? 'fill-amber-400' : ''
                    }`}
                  />
                  <span>Guardar</span>
                </button>
                <button
                  type="button"
                  aria-label="Cerrar"
                  onClick={() => {
                    setShowListPickerInModal(false);
                    setActivePdModal(null);
                  }}
                  className="hidden sm:flex w-9 h-9 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 items-center justify-center shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {showListPickerInModal && (
              <div className="px-4 py-2.5 bg-[#0D111C] border-b border-slate-800 flex items-center gap-2 overflow-x-auto scrollbar-none">
                <span className="text-[11px] font-semibold text-slate-400 shrink-0">Guardar en:</span>
                {userLists.map((list) => {
                  const key = `dorama:${activePdModal.slug}`;
                  const inList = list.items.some((x) => x.key === key);
                  const payload: DramaSavedListItem = {
                    key,
                    kind: 'dorama',
                    title: activePdModal.summary.title,
                    subtitle: activePdModal.summary.country,
                    poster: activePdModal.summary.poster,
                    rating: activePdModal.summary.rating,
                    year: activePdModal.summary.year,
                    dorama: activePdModal.summary,
                    addedAt: Date.now()
                  };
                  return (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => toggleItemInDramaList(list.id, payload)}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1 transition-colors ${
                        inList
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-[#121726] border-slate-700 text-slate-200 hover:border-amber-500/50'
                      }`}
                    >
                      {inList ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      {list.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
              {/* Left / Top: Player + Compact Non-Clipped Mando Directo + Server Picker */}
              <div className="lg:flex-1 flex flex-col bg-black shrink-0 lg:min-h-0 lg:overflow-y-auto">
                <div
                  ref={pdPlayerBoxRef}
                  className={
                    isDramaFullscreen
                      ? 'fixed inset-0 z-[90] bg-black flex flex-col'
                      : 'relative w-full aspect-video bg-black shrink-0 overflow-hidden'
                  }
                >
                  <div
                    className={
                      isDramaFullscreen
                        ? 'relative flex-1 w-full min-h-0 bg-black overflow-hidden'
                        : 'relative w-full h-full overflow-hidden'
                    }
                  >
                    {activePdModal.loadingTitle || activePdModal.loadingSources ? (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                        <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
                        <span className="text-xs">
                          {activePdModal.loadingTitle ? 'Cargando dorama…' : 'Preparando servidor limpio…'}
                        </span>
                      </div>
                    ) : currentPdSource ? (
                      <iframe
                        ref={pdIframeRef}
                        key={`${currentPdEpisode?.videoId}-${currentPdSource.id}-${pdReloadNonce}`}
                        src={currentPdSource.embedUrl}
                        title={`${activePdModal.summary.title} - Episodio ${currentPdEpisode?.episode || 1}`}
                        className={`w-full h-full border-0 origin-center transition-transform duration-200 ${dramaVideoFitMeta.className}`}
                        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                        allowFullScreen
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-300">
                        <Info className="w-8 h-8 text-slate-500 mb-2" />
                        <p className="text-sm font-semibold">
                          {activePdModal.titleError ||
                            activePdModal.sourcesError ||
                            'No disponible por ahora'}
                        </p>
                      </div>
                    )}

                    {isDramaFullscreen && hideFsControlBar && (
                      <button
                        type="button"
                        onClick={() => setHideFsControlBar(false)}
                        className="absolute bottom-3 right-3 z-20 min-h-[36px] px-3 py-1.5 rounded-xl bg-black/75 hover:bg-black/90 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 backdrop-blur-sm"
                      >
                        <Minimize2 className="w-3.5 h-3.5" />
                        Mando / Salir
                      </button>
                    )}
                  </div>

                  {isDramaFullscreen && !hideFsControlBar && currentPdSource && (
                    <div className="bg-[#0B0E17] border-t border-slate-800 px-3 py-1.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={handlePdPlayPause}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          Play / Pausa
                        </button>
                        <button
                          type="button"
                          onClick={cycleDramaVideoFit}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 ${
                            dramaVideoFit !== 'normal'
                              ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
                          }`}
                        >
                          <ZoomIn className="w-3.5 h-3.5 text-amber-400" />
                          {dramaVideoFitMeta.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdReloadNonce((n) => n + 1)}
                          className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs flex items-center gap-1"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                          Recargar
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setHideFsControlBar(true)}
                          className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-medium"
                        >
                          Ocultar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDramaFullscreen(pdPlayerBoxRef.current)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1"
                        >
                          <Minimize2 className="w-3.5 h-3.5" />
                          Salir
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact Non-Clipped Mando Directo + Episode Controls & Server Switcher */}
                <div className="px-3 py-2.5 bg-[#101524] border-t border-slate-800 space-y-2 shrink-0">
                  {currentPdSource && (
                    <div className="bg-[#0B0E17] border border-slate-800/90 rounded-xl p-2 space-y-1.5">
                      <span className="block text-[10px] font-bold text-amber-400 uppercase tracking-wider px-0.5">
                        Mando Directo
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handlePdPlayPause}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Play / Pausa</span>
                        </button>
                        <button
                          type="button"
                          onClick={cycleDramaVideoFit}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold flex items-center gap-1 transition-colors whitespace-nowrap ${
                            dramaVideoFit !== 'normal'
                              ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-200'
                          }`}
                        >
                          <ZoomIn className="w-3.5 h-3.5 text-amber-400" />
                          <span>{dramaVideoFitMeta.label}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdReloadNonce((n) => n + 1)}
                          className="min-h-[34px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                          <span>Recargar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleDramaFullscreen(pdPlayerBoxRef.current)}
                          className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-semibold text-[11px] sm:text-xs flex items-center gap-1 transition-colors whitespace-nowrap"
                        >
                          {isDramaFullscreen ? (
                            <>
                              <Minimize2 className="w-3.5 h-3.5" />
                              <span>Salir</span>
                            </>
                          ) : (
                            <>
                              <Maximize2 className="w-3.5 h-3.5" />
                              <span>Pantalla Completa</span>
                            </>
                          )}
                        </button>
                      </div>
                      {dramaDirectHint && (
                        <p className="w-full text-[11px] text-amber-300/95 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                          {dramaDirectHint}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {currentPdEpisode
                          ? `Episodio ${currentPdEpisode.episode}: ${currentPdEpisode.name}`
                          : activePdModal.summary.title}
                      </p>
                      {activePdModal.summary.synopsis && (
                        <p className="text-xs text-slate-400 line-clamp-2 mt-0.5">
                          {activePdModal.summary.synopsis}
                        </p>
                      )}
                    </div>

                    {activePdModal.episodes.length > 1 && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={activePdModal.currentEpisodeIndex <= 0}
                          onClick={() => {
                            const prevIdx = activePdModal.currentEpisodeIndex - 1;
                            if (activePdModal.episodes[prevIdx]) {
                              loadPandramaEpisodeSources(
                                activePdModal.slug,
                                activePdModal.summary,
                                activePdModal.episodes[prevIdx],
                                prevIdx
                              );
                            }
                          }}
                          className="min-h-[36px] px-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white text-xs font-semibold rounded-lg flex items-center gap-1"
                        >
                          <SkipBack className="w-3.5 h-3.5" />
                          Anterior
                        </button>
                        <button
                          type="button"
                          disabled={activePdModal.currentEpisodeIndex >= activePdModal.episodes.length - 1}
                          onClick={() => {
                            const nextIdx = activePdModal.currentEpisodeIndex + 1;
                            if (activePdModal.episodes[nextIdx]) {
                              loadPandramaEpisodeSources(
                                activePdModal.slug,
                                activePdModal.summary,
                                activePdModal.episodes[nextIdx],
                                nextIdx
                              );
                            }
                          }}
                          className="min-h-[36px] px-3.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-semibold rounded-lg flex items-center gap-1"
                        >
                          Siguiente
                          <SkipForward className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {activePdModal.sources.length > 0 && (
                    <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1 border-t border-slate-800/80">
                      <span className="text-[11px] font-semibold text-slate-400 shrink-0 mr-1 flex items-center gap-1">
                        <Server className="w-3.5 h-3.5 text-amber-400" />
                        Servidor:
                      </span>
                      {activePdModal.sources.map((src) => {
                        const active = src.id === currentPdSource?.id;
                        return (
                          <button
                            key={src.id}
                            type="button"
                            onClick={() =>
                              setActivePdModal((prev) =>
                                prev ? { ...prev, selectedSourceId: src.id } : null
                              )
                            }
                            className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                              active
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-[#0F131F] border-slate-800 text-slate-300 hover:text-white'
                            }`}
                          >
                            {src.serverLabel} · {src.languageLabel}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Right / Bottom: Episodes List — fills remaining viewport cleanly */}
              <div className="flex-1 min-h-0 lg:flex-none lg:w-[330px] xl:w-[360px] flex flex-col border-t lg:border-t-0 lg:border-l border-slate-800 bg-[#0B0F1A]">
                <div className="p-3 border-b border-slate-800 shrink-0">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-amber-400" />
                    Episodios ({activePdModal.episodes.length})
                  </span>
                </div>
                <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin scrollbar-thumb-slate-700">
                  {activePdModal.episodes.map((ep, idx) => {
                    const isActive = idx === activePdModal.currentEpisodeIndex;
                    const watched = Boolean(
                      progressMap[`pd:${activePdModal.slug}`]?.watchedEpisodes?.includes(String(ep.episode))
                    );
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() =>
                          loadPandramaEpisodeSources(activePdModal.slug, activePdModal.summary, ep, idx)
                        }
                        className={`w-full text-left flex items-center gap-2.5 p-2 rounded-lg transition-colors ${
                          isActive
                            ? 'bg-amber-500/20 border border-amber-500/50 text-white'
                            : 'hover:bg-slate-800/70 border border-transparent text-slate-300'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md text-[11px] font-mono font-bold flex items-center justify-center shrink-0 tabular-nums ${
                            isActive
                              ? 'bg-amber-500 text-slate-950'
                              : watched
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {watched && !isActive ? <Check className="w-3.5 h-3.5" /> : ep.episode}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium line-clamp-1">{ep.name}</p>
                          {ep.runtime && (
                            <span className="text-[10px] font-mono text-slate-400">{ep.runtime} min</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* =====================================================================
          MODAL 3: CONFIRMATION DIALOG FOR ALL DELETE / REMOVE ACTIONS
         ===================================================================== */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="drama-confirm-title"
            className="w-full max-w-sm rounded-2xl bg-[#121726] border border-slate-700 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 id="drama-confirm-title" className="text-base font-bold text-white">
                {confirmDialog.title}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {confirmDialog.message}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="min-h-[38px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-semibold transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  action();
                }}
                className="min-h-[38px] px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                {confirmDialog.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
