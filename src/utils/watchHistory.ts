import { MediaItem } from '../data/imdbCatalog';

export interface WatchHistoryItem {
  imdbId: string;
  title: string;
  type: 'movie' | 'series';
  year: string;
  imdbRating: string;
  posterUrl?: string;
  genres?: string[];
  viewedAt: string;
  season?: number;
  episode?: number;
}

const MAX_HISTORY_ITEMS = 250;

function historyKey(profileId?: string): string {
  const clean = (profileId || 'default').trim() || 'default';
  return `cinestream_watch_history_v1_${clean}`;
}

export function loadWatchHistory(profileId?: string): WatchHistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(historyKey(profileId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is WatchHistoryItem =>
        Boolean(entry && typeof entry.imdbId === 'string' && typeof entry.title === 'string')
    );
  } catch {
    return [];
  }
}

export function saveWatchHistory(profileId: string | undefined, items: WatchHistoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(historyKey(profileId), JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS)));
    window.dispatchEvent(new CustomEvent('cinestream:local-vault-updated'));
  } catch {
    // Ignore quota errors
  }
}

export function recordWatchHistoryItem(
  profileId: string | undefined,
  item: MediaItem,
  season?: number,
  episode?: number
): WatchHistoryItem[] {
  const existing = loadWatchHistory(profileId);
  const entry: WatchHistoryItem = {
    imdbId: item.imdbId,
    title: item.title,
    type: item.type,
    year: item.year || '',
    imdbRating: item.imdbRating || '8.0',
    posterUrl: item.posterUrl,
    genres: item.genres,
    viewedAt: new Date().toISOString(),
    ...(item.type === 'series' && season ? { season } : {}),
    ...(item.type === 'series' && episode ? { episode } : {})
  };
  const deduped = [entry, ...existing.filter(e => e.imdbId !== item.imdbId)].slice(
    0,
    MAX_HISTORY_ITEMS
  );
  saveWatchHistory(profileId, deduped);
  return deduped;
}

export function removeWatchHistoryItems(
  profileId: string | undefined,
  imdbIds: string[]
): WatchHistoryItem[] {
  const removeSet = new Set(imdbIds);
  const next = loadWatchHistory(profileId).filter(e => !removeSet.has(e.imdbId));
  saveWatchHistory(profileId, next);
  return next;
}

export function clearWatchHistory(profileId: string | undefined): WatchHistoryItem[] {
  saveWatchHistory(profileId, []);
  return [];
}
