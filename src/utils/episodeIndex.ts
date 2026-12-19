import type { EpisodeInfo } from '../data/imdbCatalog';

export interface IndexedEpisode {
  season: number;
  episode: number;
  absoluteNumber: number;
  title: string;
  duration?: string;
  overview?: string;
}

export interface SeasonEpisodeRange {
  start: number;
  end: number;
  count: number;
}

export interface SeriesEpisodeIndex {
  totalEpisodes: number;
  seasonRanges: Record<number, SeasonEpisodeRange>;
  absoluteByKey: Record<string, number>;
  allEpisodes: IndexedEpisode[];
}

export interface EpisodeSearchMatch extends IndexedEpisode {
  matchKind: 'exact_number' | 'neighbor_number' | 'season_episode' | 'title';
}

function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function buildSeriesEpisodeIndex(
  seasonsMap: Record<number, EpisodeInfo[]> | undefined,
  availableSeasons: number[]
): SeriesEpisodeIndex {
  const seasonRanges: Record<number, SeasonEpisodeRange> = {};
  const absoluteByKey: Record<string, number> = {};
  const allEpisodes: IndexedEpisode[] = [];

  if (!seasonsMap) {
    return { totalEpisodes: 0, seasonRanges, absoluteByKey, allEpisodes };
  }

  const orderedSeasons = [...availableSeasons].sort((a, b) => a - b);
  let cursor = 0;

  for (const sNum of orderedSeasons) {
    const rawList = seasonsMap[sNum];
    if (!Array.isArray(rawList) || rawList.length === 0) continue;

    const sorted = [...rawList].sort((a, b) => a.episode - b.episode);
    const rangeStart = cursor + 1;

    for (const ep of sorted) {
      cursor += 1;
      const key = `${sNum}:${ep.episode}`;
      absoluteByKey[key] = cursor;
      allEpisodes.push({
        season: sNum,
        episode: ep.episode,
        absoluteNumber: cursor,
        title: ep.title || `Episodio ${ep.episode}`,
        duration: ep.duration,
        overview: ep.overview
      });
    }

    seasonRanges[sNum] = {
      start: rangeStart,
      end: cursor,
      count: sorted.length
    };
  }

  return {
    totalEpisodes: cursor,
    seasonRanges,
    absoluteByKey,
    allEpisodes
  };
}

export function searchSeriesEpisodes(
  index: SeriesEpisodeIndex,
  rawQuery: string,
  maxResults = 12
): EpisodeSearchMatch[] {
  const trimmed = rawQuery.trim();
  if (!trimmed || index.allEpisodes.length === 0) return [];

  // 1. Explicit Season + Episode syntax: "T17E92", "S17 E92", "17x92", "17:92", "17 92"
  const seMatch = trimmed.match(/^(?:[ts]\s*)?(\d{1,3})\s*(?:[xe:\-/\s]+)\s*(?:e(?:p)?\.?\s*)?(\d{1,4})$/i);
  if (seMatch) {
    const targetSeason = parseInt(seMatch[1], 10);
    const targetEpisode = parseInt(seMatch[2], 10);
    const exact = index.allEpisodes.find(
      ep => ep.season === targetSeason && ep.episode === targetEpisode
    );
    if (exact) {
      return [{ ...exact, matchKind: 'season_episode' }];
    }
  }

  // 2. Absolute chapter number: "720", "#720", "cap 720", "ep 720", "episodio 720"
  const numMatch = trimmed.match(/^(?:#|(?:cap(?:itulo|ítulo)?|ep(?:isodio)?)\.?\s*)?(\d{1,5})$/i);
  if (numMatch) {
    const targetAbs = parseInt(numMatch[1], 10);
    if (targetAbs > 0) {
      const results: EpisodeSearchMatch[] = [];
      const exact = index.allEpisodes.find(ep => ep.absoluteNumber === targetAbs);
      if (exact) {
        results.push({ ...exact, matchKind: 'exact_number' });
      }
      // Include ±1 immediate neighbors so users instantly spot titles when anime crossovers shift IMDb numbering by 1
      const prevNeighbor = index.allEpisodes.find(ep => ep.absoluteNumber === targetAbs - 1);
      const nextNeighbor = index.allEpisodes.find(ep => ep.absoluteNumber === targetAbs + 1);
      if (prevNeighbor) {
        results.push({ ...prevNeighbor, matchKind: 'neighbor_number' });
      }
      if (nextNeighbor) {
        results.push({ ...nextNeighbor, matchKind: 'neighbor_number' });
      }
      if (results.length > 0) {
        return results;
      }
    }
  }

  // 3. Title / Synopsis search across ALL seasons (accent-insensitive)
  const normQuery = normalizeSearchText(trimmed);
  if (normQuery.length < 2) return [];

  const titleHits: EpisodeSearchMatch[] = [];
  const overviewHits: EpisodeSearchMatch[] = [];

  for (const ep of index.allEpisodes) {
    const normTitle = normalizeSearchText(ep.title);
    if (normTitle.includes(normQuery)) {
      titleHits.push({ ...ep, matchKind: 'title' });
      if (titleHits.length >= maxResults) break;
      continue;
    }
    if (ep.overview && overviewHits.length < maxResults) {
      const normOverview = normalizeSearchText(ep.overview);
      if (normOverview.includes(normQuery)) {
        overviewHits.push({ ...ep, matchKind: 'title' });
      }
    }
  }

  return [...titleHits, ...overviewHits].slice(0, maxResults);
}
