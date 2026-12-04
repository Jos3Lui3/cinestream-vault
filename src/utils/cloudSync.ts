import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where
} from 'firebase/firestore';
import { AdShieldMode, CustomList, TvCastQueueItem, WatchProgressEntry } from '../../server';
import { MovieSaga, SagaCategory } from '../data/movieSagas';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SyncedSportsSource } from './e2eeVault';
import { UserUiPreferences } from './i18n';
import { LocalUserProfile } from './profiles';
import { WatchHistoryItem } from './watchHistory';

export interface CloudUserVaultData {
  uid: string;
  displayName: string;
  activeDomain: string;
  autoSwitchDomain: boolean;
  adShieldLevel: AdShieldMode;
  animeExternalDomain: string;
  uiLanguage: 'es' | 'en' | 'pt';
  subtitleLanguage: string;
  subtitleDsLang: string;
  subtitleFontSize: 'normal' | 'large' | 'tv';
  activeProfileId: string;
  tvCastImdbId?: string;
  tvCastTitle?: string;
  tvCastType?: 'none' | 'movie' | 'series';
  tvCastSeason?: number;
  tvCastEpisode?: number;
  tvCastSentBy?: string;
  deviceNames: string[];
}

export interface CloudSyncCallbacks {
  onVaultChanged: (vault: CloudUserVaultData) => void;
  onWatchProgressChanged: (progressMap: Record<string, WatchProgressEntry>) => void;
  onCustomListsChanged: (lists: CustomList[]) => void;
  onWatchedSeriesChanged: (watchedMap: Record<string, string[]>) => void;
  onCustomSagasChanged: (sagas: MovieSaga[]) => void;
  onSportsSourcesChanged: (sources: SyncedSportsSource[]) => void;
  onProfilesChanged: (profiles: Array<{
    id: string;
    name: string;
    avatarColor: LocalUserProfile['avatarColor'];
    isKidsMode: boolean;
    pinHash?: string;
  }>) => void;
  onWatchHistoryChanged?: (items: WatchHistoryItem[]) => void;
  onSyncActivity?: (isoTime: string) => void;
}

// Track known existing cloud document IDs so writes choose create (setDoc + createdAt) vs update (updateDoc)
const knownCloudVaultUsers = new Set<string>();
const knownSubDocIds = new Map<string, Set<string>>();

function getSubSet(uid: string, subName: string): Set<string> {
  const key = `${uid}:${subName}`;
  let s = knownSubDocIds.get(key);
  if (!s) {
    s = new Set<string>();
    knownSubDocIds.set(key, s);
  }
  return s;
}

export function clearCloudKnownCache(uid?: string): void {
  if (!uid) {
    knownCloudVaultUsers.clear();
    knownSubDocIds.clear();
    return;
  }
  knownCloudVaultUsers.delete(uid);
  for (const key of Array.from(knownSubDocIds.keys())) {
    if (key.startsWith(`${uid}:`)) {
      knownSubDocIds.delete(key);
    }
  }
}

// Validation Synchronicity helpers matching firebase-blueprint.json verbatim
export function sanitizeFirestoreId(raw: string, maxLen = 128, fallback = 'item-1'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, maxLen);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function clampString(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val.trim() : fallback;
  return s.slice(0, maxLen);
}

function clampNumber(val: unknown, min: number, max: number, fallback = 0): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Math.max(min, Math.min(max, n));
}

function normalizeAdShield(val: unknown): AdShieldMode {
  return val === 'firefox_native' || val === 'proxy' || val === 'strict' ? val : 'firefox_native';
}

function normalizeUiLang(val: unknown): 'es' | 'en' | 'pt' {
  return val === 'es' || val === 'en' || val === 'pt' ? val : 'es';
}

function normalizeSubSize(val: unknown): 'normal' | 'large' | 'tv' {
  return val === 'normal' || val === 'large' || val === 'tv' ? val : 'normal';
}

function normalizeAvatarColor(val: unknown): LocalUserProfile['avatarColor'] {
  return val === 'amber' || val === 'teal' || val === 'indigo' || val === 'rose' || val === 'emerald'
    ? val
    : 'amber';
}

const VALID_SAGA_CATEGORIES: ReadonlySet<SagaCategory> = new Set([
  'Fantasía',
  'Ciencia Ficción',
  'Acción',
  'Superhéroes',
  'Animación',
  'Terror',
  'Clásicos',
  'Suspense'
]);

function normalizeSagaCategory(val: unknown): SagaCategory {
  return typeof val === 'string' && VALID_SAGA_CATEGORIES.has(val as SagaCategory)
    ? (val as SagaCategory)
    : 'Acción';
}

function sanitizeHttpUrl(raw: unknown): string | null {
  const s = clampString(raw, 512);
  if (s.length < 8 || !/^https?:\/\/.+/i.test(s)) return null;
  return s;
}

export async function ensureParentUserVault(
  uid: string,
  seed: {
    displayName: string;
    activeDomain: string;
    autoSwitchDomain: boolean;
    adShieldLevel: AdShieldMode;
    animeExternalDomain: string;
    uiPrefs: UserUiPreferences;
    activeProfileId: string;
    tvCastQueue?: TvCastQueueItem | null;
    deviceName: string;
  }
): Promise<CloudUserVaultData | null> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const cleanDevice = clampString(seed.deviceName, 60, 'Dispositivo');

  if (existingSnap.exists()) {
    knownCloudVaultUsers.add(uid);
    const data = existingSnap.data() as CloudUserVaultData;
    const prevDevices = Array.isArray(data.deviceNames)
      ? data.deviceNames.filter((d): d is string => typeof d === 'string').slice(0, 15)
      : [];
    const nextDevices = prevDevices.includes(cleanDevice)
      ? prevDevices
      : [cleanDevice, ...prevDevices].slice(0, 15);

    if (!prevDevices.includes(cleanDevice)) {
      try {
        await updateDoc(ref, {
          deviceNames: nextDevices,
          updatedAt: serverTimestamp()
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    }
    return { ...data, deviceNames: nextDevices };
  }

  const createPayload = {
    uid: sanitizeFirestoreId(uid, 128),
    displayName: clampString(seed.displayName, 80, 'Mi Bóveda') || 'Mi Bóveda',
    activeDomain: clampString(seed.activeDomain, 120, 'www.vidsrc.sh') || 'www.vidsrc.sh',
    autoSwitchDomain: Boolean(seed.autoSwitchDomain),
    adShieldLevel: normalizeAdShield(seed.adShieldLevel),
    animeExternalDomain: clampString(seed.animeExternalDomain, 256, ''),
    uiLanguage: normalizeUiLang(seed.uiPrefs.uiLanguage),
    subtitleLanguage: clampString(seed.uiPrefs.subtitleLanguage, 64, 'Español') || 'Español',
    subtitleDsLang: clampString(seed.uiPrefs.subtitleDsLang, 16, 'es') || 'es',
    subtitleFontSize: normalizeSubSize(seed.uiPrefs.subtitleFontSize),
    activeProfileId: sanitizeFirestoreId(seed.activeProfileId || 'profile-main', 64, 'profile-main'),
    tvCastImdbId: clampString(seed.tvCastQueue?.imdbId || '', 32),
    tvCastTitle: clampString(seed.tvCastQueue?.title || '', 160),
    tvCastType: (seed.tvCastQueue?.type === 'movie' || seed.tvCastQueue?.type === 'series'
      ? seed.tvCastQueue.type
      : 'none') as 'none' | 'movie' | 'series',
    tvCastSeason: clampNumber(seed.tvCastQueue?.season ?? 0, 0, 500, 0),
    tvCastEpisode: clampNumber(seed.tvCastQueue?.episode ?? 0, 0, 5000, 0),
    tvCastSentBy: clampString(seed.tvCastQueue?.sentFromDevice || '', 80),
    deviceNames: [cleanDevice],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    await setDoc(ref, createPayload);
    knownCloudVaultUsers.add(uid);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return null;
}

export async function updateUserVaultPrefs(
  uid: string,
  patch: {
    displayName: string;
    activeDomain: string;
    autoSwitchDomain: boolean;
    adShieldLevel: AdShieldMode;
    animeExternalDomain: string;
    uiPrefs: UserUiPreferences;
    activeProfileId: string;
    tvCastQueue?: TvCastQueueItem | null;
    deviceNames: string[];
  }
): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) {
    await ensureParentUserVault(uid, {
      ...patch,
      deviceName: patch.deviceNames[0] || 'Dispositivo'
    });
    return;
  }

  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const safeDevices = patch.deviceNames
    .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
    .map(d => d.trim().slice(0, 60))
    .slice(0, 15);

  const updatePayload = {
    displayName: clampString(patch.displayName, 80, 'Mi Bóveda') || 'Mi Bóveda',
    activeDomain: clampString(patch.activeDomain, 120, 'www.vidsrc.sh') || 'www.vidsrc.sh',
    autoSwitchDomain: Boolean(patch.autoSwitchDomain),
    adShieldLevel: normalizeAdShield(patch.adShieldLevel),
    animeExternalDomain: clampString(patch.animeExternalDomain, 256, ''),
    uiLanguage: normalizeUiLang(patch.uiPrefs.uiLanguage),
    subtitleLanguage: clampString(patch.uiPrefs.subtitleLanguage, 64, 'Español') || 'Español',
    subtitleDsLang: clampString(patch.uiPrefs.subtitleDsLang, 16, 'es') || 'es',
    subtitleFontSize: normalizeSubSize(patch.uiPrefs.subtitleFontSize),
    activeProfileId: sanitizeFirestoreId(patch.activeProfileId || 'profile-main', 64, 'profile-main'),
    tvCastImdbId: clampString(patch.tvCastQueue?.imdbId || '', 32),
    tvCastTitle: clampString(patch.tvCastQueue?.title || '', 160),
    tvCastType: (patch.tvCastQueue?.type === 'movie' || patch.tvCastQueue?.type === 'series'
      ? patch.tvCastQueue.type
      : 'none') as 'none' | 'movie' | 'series',
    tvCastSeason: clampNumber(patch.tvCastQueue?.season ?? 0, 0, 500, 0),
    tvCastEpisode: clampNumber(patch.tvCastQueue?.episode ?? 0, 0, 5000, 0),
    tvCastSentBy: clampString(patch.tvCastQueue?.sentFromDevice || '', 80),
    deviceNames: safeDevices.length > 0 ? safeDevices : ['Dispositivo'],
    updatedAt: serverTimestamp()
  };

  try {
    await updateDoc(ref, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function upsertWatchProgressCloud(
  uid: string,
  entry: WatchProgressEntry
): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(entry.imdbId, 64);
  if (docId.length < 2) return;
  const path = `users/${uid}/watchProgress/${docId}`;
  const ref = doc(db, 'users', uid, 'watchProgress', docId);
  const subSet = getSubSet(uid, 'watchProgress');

  const mutableFields = {
    title: clampString(entry.title, 180, 'Título') || 'Título',
    type: entry.type === 'series' ? ('series' as const) : ('movie' as const),
    season: clampNumber(entry.season ?? 0, 0, 500, 0),
    episode: clampNumber(entry.episode ?? 0, 0, 5000, 0),
    episodeTitle: clampString(entry.episodeTitle || '', 180),
    progressPercent: clampNumber(entry.progressPercent, 0, 100, 0),
    elapsedSeconds: clampNumber(entry.elapsedSeconds, 0, 86400, 0),
    durationSeconds: clampNumber(entry.durationSeconds, 0, 86400, 0),
    deviceLabel: clampString(entry.deviceLabel, 80, 'Dispositivo') || 'Dispositivo',
    posterUrl: clampString(entry.posterUrl || '', 512),
    year: clampString(entry.year || '', 20),
    imdbRating: clampString(entry.imdbRating || '', 16),
    updatedAt: serverTimestamp()
  };

  try {
    if (subSet.has(docId)) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        imdbId: docId,
        ...mutableFields,
        createdAt: serverTimestamp()
      });
      subSet.add(docId);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      subSet.has(docId) ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteWatchProgressCloud(uid: string, imdbId: string): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(imdbId, 64);
  if (docId.length < 2) return;
  const path = `users/${uid}/watchProgress/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'watchProgress', docId));
    getSubSet(uid, 'watchProgress').delete(docId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearWatchProgressCloud(uid: string): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const colPath = `users/${uid}/watchProgress`;
  try {
    const q = query(collection(db, 'users', uid, 'watchProgress'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs.map(d => deleteDoc(doc(db, 'users', uid, 'watchProgress', d.id)))
    );
    getSubSet(uid, 'watchProgress').clear();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

export async function upsertCustomListCloud(uid: string, list: CustomList): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(list.id, 128, `list-${Date.now()}`);
  const path = `users/${uid}/customLists/${docId}`;
  const ref = doc(db, 'users', uid, 'customLists', docId);
  const subSet = getSubSet(uid, 'customLists');

  const itemIds = Array.from(
    new Set(
      (list.itemIds || [])
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map(id => id.trim().slice(0, 64))
    )
  ).slice(0, 250);

  const mutableFields = {
    name: clampString(list.name, 80, 'Mi Lista') || 'Mi Lista',
    description: clampString(list.description || '', 240),
    iconName: clampString(list.iconName || 'bookmark', 32, 'bookmark') || 'bookmark',
    itemIds,
    updatedAt: serverTimestamp()
  };

  try {
    if (subSet.has(docId)) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        id: docId,
        ...mutableFields,
        createdAt: serverTimestamp()
      });
      subSet.add(docId);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      subSet.has(docId) ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteCustomListCloud(uid: string, listId: string): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(listId, 128);
  const path = `users/${uid}/customLists/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customLists', docId));
    getSubSet(uid, 'customLists').delete(docId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function upsertWatchedSeriesCloud(
  uid: string,
  imdbId: string,
  episodes: string[]
): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(imdbId, 64);
  if (docId.length < 2) return;
  const path = `users/${uid}/watchedSeries/${docId}`;
  const ref = doc(db, 'users', uid, 'watchedSeries', docId);
  const subSet = getSubSet(uid, 'watchedSeries');

  const safeEps = Array.from(
    new Set(
      (episodes || [])
        .filter((e): e is string => typeof e === 'string' && e.trim().length > 0)
        .map(e => e.trim().slice(0, 24))
    )
  ).slice(0, 500);

  try {
    if (subSet.has(docId)) {
      await updateDoc(ref, { episodes: safeEps, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        imdbId: docId,
        episodes: safeEps,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      subSet.add(docId);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      subSet.has(docId) ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function upsertCustomSagaCloud(uid: string, saga: MovieSaga): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(saga.id, 128, `saga-${Date.now()}`);
  const path = `users/${uid}/customSagas/${docId}`;
  const ref = doc(db, 'users', uid, 'customSagas', docId);
  const subSet = getSubSet(uid, 'customSagas');

  const safeGenres = (saga.genres || [])
    .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
    .map(g => g.trim().slice(0, 40))
    .slice(0, 10);

  const safeSubLevels = (saga.subLevels || []).slice(0, 15).map(lvl => ({
    id: sanitizeFirestoreId(lvl.id || 'lvl-1', 64, 'lvl-1'),
    title: clampString(lvl.title, 80, 'Entregas') || 'Entregas',
    subtitle: clampString(lvl.subtitle || '', 200),
    entries: (lvl.entries || []).slice(0, 50).map(ent => ({
      imdbId: sanitizeFirestoreId(ent.imdbId, 32, 'tt0000000'),
      title: clampString(ent.title, 160, 'Título') || 'Título',
      year: clampString(ent.year || '', 20),
      order: clampNumber(ent.order, 0, 500, 1),
      imdbRating: clampString(ent.imdbRating || '7.0', 16, '7.0'),
      type: ent.type === 'series' ? 'series' : 'movie',
      note: clampString(ent.note || '', 120)
    }))
  }));

  const mutableFields = {
    title: clampString(saga.title, 120, 'Saga') || 'Saga',
    category: normalizeSagaCategory(saga.category),
    description: clampString(saga.description || '', 320),
    coverImdbId: sanitizeFirestoreId(saga.coverImdbId || 'tt0133093', 32, 'tt0133093'),
    popularityRank: clampNumber(saga.popularityRank ?? 500, 0, 10000, 500),
    genres: safeGenres,
    subLevels: safeSubLevels,
    updatedAt: serverTimestamp()
  };

  try {
    if (subSet.has(docId)) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        id: docId,
        ...mutableFields,
        createdAt: serverTimestamp()
      });
      subSet.add(docId);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      subSet.has(docId) ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteCustomSagaCloud(uid: string, sagaId: string): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(sagaId, 128);
  const path = `users/${uid}/customSagas/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'customSagas', docId));
    getSubSet(uid, 'customSagas').delete(docId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncSportsSourcesToCloud(
  uid: string,
  sources: SyncedSportsSource[]
): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const subSet = getSubSet(uid, 'sportsSources');
  const nextIds = new Set<string>();

  for (const src of sources.slice(0, 30)) {
    const safeUrl = sanitizeHttpUrl(src.url);
    if (!safeUrl) continue;
    const docId = sanitizeFirestoreId(src.id, 128, `src-${Date.now()}`);
    nextIds.add(docId);
    const path = `users/${uid}/sportsSources/${docId}`;
    const ref = doc(db, 'users', uid, 'sportsSources', docId);
    const backups = (src.backupUrls || [])
      .map(u => sanitizeHttpUrl(u))
      .filter((u): u is string => Boolean(u))
      .slice(0, 8);

    const mutableFields = {
      name: clampString(src.name, 100, 'Fuente Deportiva') || 'Fuente Deportiva',
      url: safeUrl,
      backupUrls: backups,
      category: clampString(src.category, 64, 'Fútbol / General') || 'Fútbol / General',
      blocksIframe: Boolean(src.blocksIframe),
      updatedAt: serverTimestamp()
    };

    try {
      if (subSet.has(docId)) {
        await updateDoc(ref, mutableFields);
      } else {
        await setDoc(ref, {
          ownerId: uid,
          id: docId,
          ...mutableFields,
          createdAt: serverTimestamp()
        });
        subSet.add(docId);
      }
    } catch (error) {
      handleFirestoreError(
        error,
        subSet.has(docId) ? OperationType.UPDATE : OperationType.CREATE,
        path
      );
    }
  }

  // Delete removed sports sources from cloud
  for (const existingId of Array.from(subSet)) {
    if (!nextIds.has(existingId)) {
      const path = `users/${uid}/sportsSources/${existingId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'sportsSources', existingId));
        subSet.delete(existingId);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  }
}

export async function syncProfilesToCloud(
  uid: string,
  profiles: LocalUserProfile[]
): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const subSet = getSubSet(uid, 'profiles');
  const nextIds = new Set<string>();

  for (const prof of profiles.slice(0, 12)) {
    const docId = sanitizeFirestoreId(prof.id, 64, 'profile-main');
    nextIds.add(docId);
    const path = `users/${uid}/profiles/${docId}`;
    const ref = doc(db, 'users', uid, 'profiles', docId);

    const mutableFields = {
      name: clampString(prof.name, 60, 'Perfil') || 'Perfil',
      avatarColor: normalizeAvatarColor(prof.avatarColor),
      isKidsMode: Boolean(prof.isKidsMode),
      pinHash: clampString(prof.pinHash || '', 128),
      updatedAt: serverTimestamp()
    };

    try {
      if (subSet.has(docId)) {
        await updateDoc(ref, mutableFields);
      } else {
        await setDoc(ref, {
          ownerId: uid,
          id: docId,
          ...mutableFields,
          createdAt: serverTimestamp()
        });
        subSet.add(docId);
      }
    } catch (error) {
      handleFirestoreError(
        error,
        subSet.has(docId) ? OperationType.UPDATE : OperationType.CREATE,
        path
      );
    }
  }

  for (const existingId of Array.from(subSet)) {
    if (!nextIds.has(existingId)) {
      const path = `users/${uid}/profiles/${existingId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'profiles', existingId));
        subSet.delete(existingId);
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
  }
}

export async function upsertWatchHistoryCloud(
  uid: string,
  entry: WatchHistoryItem
): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const docId = sanitizeFirestoreId(entry.imdbId, 64);
  if (docId.length < 2) return;
  const path = `users/${uid}/watchHistory/${docId}`;
  const ref = doc(db, 'users', uid, 'watchHistory', docId);
  const subSet = getSubSet(uid, 'watchHistory');

  const safeGenres = (entry.genres || [])
    .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
    .map(g => g.trim().slice(0, 40))
    .slice(0, 10);

  const mutableFields = {
    title: clampString(entry.title, 180, 'Título') || 'Título',
    type: entry.type === 'series' ? ('series' as const) : ('movie' as const),
    year: clampString(entry.year || '', 20),
    imdbRating: clampString(entry.imdbRating || '', 16),
    posterUrl: clampString(entry.posterUrl || '', 512),
    genres: safeGenres,
    season: clampNumber(entry.season ?? 0, 0, 500, 0),
    episode: clampNumber(entry.episode ?? 0, 0, 5000, 0),
    viewedAtIso: clampString(entry.viewedAt || new Date().toISOString(), 40),
    updatedAt: serverTimestamp()
  };

  try {
    if (subSet.has(docId)) {
      await updateDoc(ref, mutableFields);
    } else {
      await setDoc(ref, {
        ownerId: uid,
        imdbId: docId,
        ...mutableFields,
        createdAt: serverTimestamp()
      });
      subSet.add(docId);
    }
  } catch (error) {
    handleFirestoreError(
      error,
      subSet.has(docId) ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

export async function deleteWatchHistoryCloud(uid: string, imdbIds: string[]): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const subSet = getSubSet(uid, 'watchHistory');
  for (const rawId of imdbIds) {
    const docId = sanitizeFirestoreId(rawId, 64);
    if (docId.length < 2) continue;
    const path = `users/${uid}/watchHistory/${docId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'watchHistory', docId));
      subSet.delete(docId);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  }
}

export async function clearWatchHistoryCloud(uid: string): Promise<void> {
  if (!knownCloudVaultUsers.has(uid)) return;
  const colPath = `users/${uid}/watchHistory`;
  try {
    const q = query(collection(db, 'users', uid, 'watchHistory'), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    await Promise.all(
      snap.docs.map(d => deleteDoc(doc(db, 'users', uid, 'watchHistory', d.id)))
    );
    getSubSet(uid, 'watchHistory').clear();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

export function subscribeUserCloudVault(
  uid: string,
  callbacks: CloudSyncCallbacks
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];
  const notifyActivity = () => callbacks.onSyncActivity?.(new Date().toISOString());

  // 1. Root UserVault doc
  const userPath = `users/${uid}`;
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      snap => {
        if (!snap.exists()) return;
        knownCloudVaultUsers.add(uid);
        callbacks.onVaultChanged(snap.data() as CloudUserVaultData);
        notifyActivity();
      },
      error => handleFirestoreError(error, OperationType.GET, userPath)
    )
  );

  // 2. Watch Progress subcollection (explicit ownerId filter matching security rules)
  const progressPath = `users/${uid}/watchProgress`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'watchProgress'), where('ownerId', '==', uid)),
      snap => {
        const subSet = getSubSet(uid, 'watchProgress');
        subSet.clear();
        const map: Record<string, WatchProgressEntry> = {};
        snap.forEach(d => {
          subSet.add(d.id);
          const raw = d.data();
          const updatedAt =
            typeof raw.updatedAt?.toDate === 'function'
              ? raw.updatedAt.toDate().toISOString()
              : new Date().toISOString();
          map[d.id] = {
            imdbId: raw.imdbId || d.id,
            title: raw.title || 'Título',
            type: raw.type === 'series' ? 'series' : 'movie',
            season: raw.season || undefined,
            episode: raw.episode || undefined,
            episodeTitle: raw.episodeTitle || undefined,
            progressPercent: Number(raw.progressPercent) || 0,
            elapsedSeconds: Number(raw.elapsedSeconds) || 0,
            durationSeconds: Number(raw.durationSeconds) || 0,
            updatedAt,
            deviceLabel: raw.deviceLabel || 'Nube',
            posterUrl: raw.posterUrl || undefined,
            year: raw.year || undefined,
            imdbRating: raw.imdbRating || undefined
          };
        });
        callbacks.onWatchProgressChanged(map);
        notifyActivity();
      },
      error => handleFirestoreError(error, OperationType.LIST, progressPath)
    )
  );

  // 3. Custom Lists subcollection
  const listsPath = `users/${uid}/customLists`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'customLists'), where('ownerId', '==', uid)),
      snap => {
        const subSet = getSubSet(uid, 'customLists');
        subSet.clear();
        const lists: CustomList[] = [];
        snap.forEach(d => {
          subSet.add(d.id);
          const raw = d.data();
          const updatedAt =
            typeof raw.updatedAt?.toDate === 'function'
              ? raw.updatedAt.toDate().toISOString()
              : new Date().toISOString();
          lists.push({
            id: raw.id || d.id,
            name: raw.name || 'Mi Lista',
            description: raw.description || '',
            iconName: raw.iconName || 'bookmark',
            itemIds: Array.isArray(raw.itemIds) ? raw.itemIds : [],
            updatedAt
          });
        });
        callbacks.onCustomListsChanged(lists);
        notifyActivity();
      },
      error => handleFirestoreError(error, OperationType.LIST, listsPath)
    )
  );

  // 4. Watched Series Episodes subcollection
  const watchedPath = `users/${uid}/watchedSeries`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'watchedSeries'), where('ownerId', '==', uid)),
      snap => {
        const subSet = getSubSet(uid, 'watchedSeries');
        subSet.clear();
        const watchedMap: Record<string, string[]> = {};
        snap.forEach(d => {
          subSet.add(d.id);
          const raw = d.data();
          watchedMap[raw.imdbId || d.id] = Array.isArray(raw.episodes) ? raw.episodes : [];
        });
        callbacks.onWatchedSeriesChanged(watchedMap);
        notifyActivity();
      },
      error => handleFirestoreError(error, OperationType.LIST, watchedPath)
    )
  );

  // 5. Custom Sagas subcollection
  const sagasPath = `users/${uid}/customSagas`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'customSagas'), where('ownerId', '==', uid)),
      snap => {
        const subSet = getSubSet(uid, 'customSagas');
        subSet.clear();
        const sagas: MovieSaga[] = [];
        snap.forEach(d => {
          subSet.add(d.id);
          const raw = d.data();
          if (raw.title && Array.isArray(raw.subLevels) && raw.subLevels.length > 0) {
            sagas.push({
              id: raw.id || d.id,
              title: raw.title,
              category: normalizeSagaCategory(raw.category),
              description: raw.description || '',
              coverImdbId: raw.coverImdbId || 'tt0133093',
              popularityRank: Number(raw.popularityRank) || 500,
              isCustom: true,
              genres: Array.isArray(raw.genres) ? raw.genres : [],
              subLevels: raw.subLevels
            });
          }
        });
        callbacks.onCustomSagasChanged(sagas);
        notifyActivity();
      },
      error => handleFirestoreError(error, OperationType.LIST, sagasPath)
    )
  );

  // 6. Sports Sources subcollection
  const sportsPath = `users/${uid}/sportsSources`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'sportsSources'), where('ownerId', '==', uid)),
      snap => {
        const subSet = getSubSet(uid, 'sportsSources');
        subSet.clear();
        const sources: SyncedSportsSource[] = [];
        snap.forEach(d => {
          subSet.add(d.id);
          const raw = d.data();
          if (raw.url) {
            sources.push({
              id: raw.id || d.id,
              name: raw.name || 'Fuente Deportiva',
              url: raw.url,
              backupUrls: Array.isArray(raw.backupUrls) ? raw.backupUrls : [],
              category: raw.category || 'Fútbol / General',
              blocksIframe: Boolean(raw.blocksIframe),
              status: 'unknown'
            });
          }
        });
        callbacks.onSportsSourcesChanged(sources);
        notifyActivity();
      },
      error => handleFirestoreError(error, OperationType.LIST, sportsPath)
    )
  );

  // 7. Household Profiles subcollection
  const profilesPath = `users/${uid}/profiles`;
  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'profiles'), where('ownerId', '==', uid)),
      snap => {
        const subSet = getSubSet(uid, 'profiles');
        subSet.clear();
        const profiles: Array<{
          id: string;
          name: string;
          avatarColor: LocalUserProfile['avatarColor'];
          isKidsMode: boolean;
          pinHash?: string;
        }> = [];
        snap.forEach(d => {
          subSet.add(d.id);
          const raw = d.data();
          profiles.push({
            id: raw.id || d.id,
            name: raw.name || 'Perfil',
            avatarColor: normalizeAvatarColor(raw.avatarColor),
            isKidsMode: Boolean(raw.isKidsMode),
            pinHash: raw.pinHash || undefined
          });
        });
        callbacks.onProfilesChanged(profiles);
        notifyActivity();
      },
      error => handleFirestoreError(error, OperationType.LIST, profilesPath)
    )
  );

  // 8. Permanent Watch History subcollection (synced across Fire Stick, Android & Web)
  if (callbacks.onWatchHistoryChanged) {
    const historyPath = `users/${uid}/watchHistory`;
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'watchHistory'), where('ownerId', '==', uid)),
        snap => {
          const subSet = getSubSet(uid, 'watchHistory');
          subSet.clear();
          const items: WatchHistoryItem[] = [];
          snap.forEach(d => {
            subSet.add(d.id);
            const raw = d.data();
            const viewedAt =
              typeof raw.viewedAtIso === 'string' && raw.viewedAtIso.trim().length > 0
                ? raw.viewedAtIso
                : typeof raw.updatedAt?.toDate === 'function'
                ? raw.updatedAt.toDate().toISOString()
                : new Date().toISOString();
            items.push({
              imdbId: raw.imdbId || d.id,
              title: raw.title || 'Título',
              type: raw.type === 'series' ? 'series' : 'movie',
              year: raw.year || '',
              imdbRating: raw.imdbRating || '8.0',
              posterUrl: raw.posterUrl || undefined,
              genres: Array.isArray(raw.genres) ? raw.genres : undefined,
              viewedAt,
              season: raw.season > 0 ? Number(raw.season) : undefined,
              episode: raw.episode > 0 ? Number(raw.episode) : undefined
            });
          });
          items.sort((a, b) => new Date(b.viewedAt).getTime() - new Date(a.viewedAt).getTime());
          callbacks.onWatchHistoryChanged?.(items.slice(0, 250));
          notifyActivity();
        },
        error => handleFirestoreError(error, OperationType.LIST, historyPath)
      )
    );
  }

  return () => {
    for (const u of unsubs) {
      try {
        u();
      } catch {
        // Ignore unsubscribe error
      }
    }
  };
}
