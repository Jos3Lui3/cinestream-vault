// Multi-Database Skip Intro, End Credits & Post-Credits Engine
// Combines:
//   1. TheIntroDB v2 (https://api.theintrodb.org/v2/media) — exact ms intro/recap/credits & multi-block post-credits gaps
//   2. IntroDB (https://api.introdb.app/segments) — independent community DB with outro & explicit post_credits
//   3. IMDb GraphQL (keywords + crazyCredits) — spoiler-free mid/post-credits confirmation even on brand-new releases
//   4. AniSkip v2 (https://api.aniskip.com/v2) — Anime OP/ED/Recap (with fallback to TheIntroDB v2 + IntroDB)

export interface SegmentRange {
  startSec: number;
  endSec: number;
}

export interface PostCreditsInfo {
  hasMidCredits: boolean;
  hasAfterCredits: boolean;
  startSec: number | null;
  endSec: number | null;
  summary: string;
  sources: string[];
}

export interface SkipSegmentsPayload {
  intro: SegmentRange | null;
  recap: SegmentRange | null;
  creditsStartSec: number | null;
  creditsEndSec: number | null;
  postCredits: PostCreditsInfo | null;
  sources: string[];
  source: 'theintrodb' | 'introdb' | 'aniskip' | 'combined' | 'none';
}

const SKIP_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_SKIP_CACHE = 500;
const skipSegmentsCache = new Map<string, { expiresAt: number; data: SkipSegmentsPayload }>();
const malIdCache = new Map<string, { expiresAt: number; malId: number | null }>();

const IMDB_GQL_HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'x-imdb-client-name': 'imdb-web-next',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
};

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 3800,
  init?: RequestInit
): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'CineStreamVault/1.0.24',
        ...(init?.headers || {})
      }
    });
    if (!resp.ok) return null;
    return await resp.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface RawTimeBlock {
  start_sec?: number | null;
  end_sec?: number | null;
  start_ms?: number | null;
  end_ms?: number | null;
}

function toSec(secVal?: number | null, msVal?: number | null): number | null {
  if (typeof secVal === 'number' && Number.isFinite(secVal) && secVal >= 0) {
    return Math.round(secVal);
  }
  if (typeof msVal === 'number' && Number.isFinite(msVal) && msVal >= 0) {
    return Math.round(msVal / 1000);
  }
  return null;
}

function extractValidIntroOrRecap(
  block: RawTimeBlock | null | undefined,
  isMovie: boolean
): SegmentRange | null {
  if (!block) return null;
  const s = toSec(block.start_sec, block.start_ms);
  const e = toSec(block.end_sec, block.end_ms);
  if (s === null || e === null || e <= s + 5) return null;
  // Sanity guard: reject mis-tagged community intros placed late in a movie (e.g. during end credits)
  if (isMovie && (s > 900 || e - s > 300)) return null;
  if (!isMovie && e - s > 240) return null;
  return { startSec: s, endSec: e };
}

interface SourceSegmentsPartial {
  intro: SegmentRange | null;
  recap: SegmentRange | null;
  creditsStartSec: number | null;
  creditsEndSec: number | null;
  postCreditsStartSec: number | null;
  postCreditsEndSec: number | null;
  hasMidCreditsHint: boolean;
  hasAfterCreditsHint: boolean;
  sourceTag: string;
}

/**
 * Database 1: TheIntroDB v2 (https://api.theintrodb.org/v2/media)
 * Returns millisecond-accurate arrays for intro[], recap[], credits[].
 * Multiple credits blocks or a finite credits[0].end_ms reveal the exact post-credits scene timestamp.
 */
async function queryTheIntroDbV2(
  imdbId: string,
  type: 'movie' | 'series',
  season: number,
  episode: number
): Promise<SourceSegmentsPartial | null> {
  const qs = new URLSearchParams({ imdb_id: imdbId });
  if (type === 'series') {
    qs.set('season', String(season));
    qs.set('episode', String(episode));
  }

  const raw = (await fetchJsonWithTimeout(
    `https://api.theintrodb.org/v2/media?${qs.toString()}`,
    3800
  )) as {
    intro?: RawTimeBlock[] | RawTimeBlock | null;
    recap?: RawTimeBlock[] | RawTimeBlock | null;
    credits?: RawTimeBlock[] | RawTimeBlock | null;
    outro?: RawTimeBlock[] | RawTimeBlock | null;
  } | null;

  if (!raw || typeof raw !== 'object') return null;

  const toList = (val?: RawTimeBlock[] | RawTimeBlock | null): RawTimeBlock[] => {
    if (!val) return [];
    return Array.isArray(val) ? val : [val];
  };

  const isMovie = type === 'movie';
  let intro: SegmentRange | null = null;
  for (const blk of toList(raw.intro)) {
    const valid = extractValidIntroOrRecap(blk, isMovie);
    if (valid) {
      intro = valid;
      break;
    }
  }

  let recap: SegmentRange | null = null;
  for (const blk of toList(raw.recap)) {
    const valid = extractValidIntroOrRecap(blk, isMovie);
    if (valid) {
      recap = valid;
      break;
    }
  }

  const rawCredits = [...toList(raw.credits), ...toList(raw.outro)]
    .map(b => ({
      startSec: toSec(b.start_sec, b.start_ms),
      endSec: toSec(b.end_sec, b.end_ms)
    }))
    .filter((b): b is { startSec: number; endSec: number | null } => b.startSec !== null && b.startSec > 120)
    .sort((a, b) => a.startSec - b.startSec);

  let creditsStartSec: number | null = null;
  let creditsEndSec: number | null = null;
  let postCreditsStartSec: number | null = null;
  let postCreditsEndSec: number | null = null;
  let hasMidCreditsHint = false;
  let hasAfterCreditsHint = false;

  if (rawCredits.length > 0) {
    const first = rawCredits[0];
    creditsStartSec = first.startSec;
    creditsEndSec = first.endSec;

    if (isMovie) {
      if (rawCredits.length >= 2 && first.endSec !== null && rawCredits[1].startSec > first.endSec + 5) {
        // Explicit gap between two credits blocks => confirmed mid/post-credits scene!
        postCreditsStartSec = first.endSec;
        postCreditsEndSec = rawCredits[1].startSec;
        hasMidCreditsHint = true;
        if (rawCredits[1].endSec !== null && rawCredits[1].endSec > rawCredits[1].startSec + 10) {
          hasAfterCreditsHint = true;
        }
      } else if (first.endSec !== null && first.endSec > first.startSec + 30) {
        // Finite end_ms on a movie's credits block usually marks a scene right after credits end
        postCreditsStartSec = first.endSec;
        hasAfterCreditsHint = true;
      }
    }
  }

  if (!intro && !recap && creditsStartSec === null) return null;

  return {
    intro,
    recap,
    creditsStartSec,
    creditsEndSec,
    postCreditsStartSec,
    postCreditsEndSec,
    hasMidCreditsHint,
    hasAfterCreditsHint,
    sourceTag: 'theintrodb_v2'
  };
}

/**
 * Database 2: IntroDB (https://api.introdb.app/segments)
 * Independent community database with explicit `outro` (credits) and `post_credits` segments.
 */
async function queryIntroDbApp(
  imdbId: string,
  type: 'movie' | 'series',
  season: number,
  episode: number
): Promise<SourceSegmentsPartial | null> {
  const qs = new URLSearchParams({ imdb_id: imdbId });
  if (type === 'movie') {
    qs.set('is_movie', 'true');
  } else {
    qs.set('season', String(season));
    qs.set('episode', String(episode));
  }

  const raw = (await fetchJsonWithTimeout(
    `https://api.introdb.app/segments?${qs.toString()}`,
    3800
  )) as {
    intro?: RawTimeBlock | null;
    recap?: RawTimeBlock | null;
    outro?: RawTimeBlock | null;
    post_credits?: RawTimeBlock | null;
  } | null;

  if (!raw || typeof raw !== 'object') return null;

  const isMovie = type === 'movie';
  const intro = extractValidIntroOrRecap(raw.intro, isMovie);
  const recap = extractValidIntroOrRecap(raw.recap, isMovie);

  const outroStart = toSec(raw.outro?.start_sec, raw.outro?.start_ms);
  const outroEnd = toSec(raw.outro?.end_sec, raw.outro?.end_ms);
  const creditsStartSec = outroStart !== null && outroStart > 120 ? outroStart : null;
  const creditsEndSec = outroEnd !== null && creditsStartSec !== null && outroEnd > creditsStartSec ? outroEnd : null;

  const pcStart = toSec(raw.post_credits?.start_sec, raw.post_credits?.start_ms);
  const pcEnd = toSec(raw.post_credits?.end_sec, raw.post_credits?.end_ms);
  const postCreditsStartSec = pcStart !== null && pcStart > 120 ? pcStart : null;
  const postCreditsEndSec =
    pcEnd !== null && postCreditsStartSec !== null && pcEnd > postCreditsStartSec ? pcEnd : null;

  if (!intro && !recap && creditsStartSec === null && postCreditsStartSec === null) return null;

  return {
    intro,
    recap,
    creditsStartSec,
    creditsEndSec,
    postCreditsStartSec,
    postCreditsEndSec,
    hasMidCreditsHint: false,
    hasAfterCreditsHint: postCreditsStartSec !== null,
    sourceTag: 'introdb_app'
  };
}

/**
 * Database 3: IMDb GraphQL full keywords (first 150) + crazyCredits (first 8)
 * Detects mid-credits and after-credits scenes reliably WITHOUT exposing spoiler text.
 */
async function queryImdbPostCredits(imdbId: string): Promise<{
  hasMidCredits: boolean;
  hasAfterCredits: boolean;
} | null> {
  if (!/^tt\d{6,10}$/.test(imdbId)) return null;

  const query = `query {
    title(id: "${imdbId}") {
      keywords(first: 150) {
        edges { node { text } }
      }
      crazyCredits(first: 8) {
        edges { node { text { plainText } } }
      }
    }
  }`;

  const raw = (await fetchJsonWithTimeout('https://api.graphql.imdb.com/', 3800, {
    method: 'POST',
    headers: IMDB_GQL_HEADERS,
    body: JSON.stringify({ query })
  })) as {
    data?: {
      title?: {
        keywords?: { edges?: Array<{ node?: { text?: string } }> };
        crazyCredits?: { edges?: Array<{ node?: { text?: { plainText?: string } } }> };
      };
    };
  } | null;

  const titleNode = raw?.data?.title;
  if (!titleNode) return null;

  const keywords = (titleNode.keywords?.edges || [])
    .map(e => String(e.node?.text || '').toLowerCase().trim())
    .filter(Boolean);

  const crazyTexts = (titleNode.crazyCredits?.edges || [])
    .map(e => String(e.node?.text?.plainText || '').toLowerCase().trim())
    .filter(Boolean);

  let hasMidCredits = keywords.some(
    k =>
      k.includes('during-credits-stinger') ||
      k.includes('mid-credits') ||
      k.includes('mid credits') ||
      k.includes('scene during end credits') ||
      k.includes('surprise during end credits')
  );

  let hasAfterCredits = keywords.some(
    k =>
      k.includes('after-credits-stinger') ||
      k.includes('post-credits') ||
      k.includes('post credits') ||
      k.includes('scene after end credits') ||
      k.includes('scene after closing credits') ||
      k.includes('after the end credits') ||
      k.includes('after closing credits')
  );

  for (const text of crazyTexts) {
    if (
      /mid[- ]?credits?\s+scene|during\s+the\s+(?:end|closing)\s+credits|halfway\s+through\s+the\s+credits/i.test(
        text
      )
    ) {
      hasMidCredits = true;
    }
    if (
      /post[- ]?credits?\s+scene|after\s+the\s+(?:end|closing|final)\s+credits|at\s+the\s+very\s+end\s+of\s+the\s+credits|extra\s+scene\s+after\s+(?:the\s+)?credits|scene\s+appears\s+after\s+the\s+(?:end|closing)\s+credits/i.test(
        text
      )
    ) {
      hasAfterCredits = true;
    }
  }

  if (!hasMidCredits && !hasAfterCredits) return null;
  return { hasMidCredits, hasAfterCredits };
}

/**
 * Database 4: AniSkip v2 for Anime OP/ED/Recap
 */
async function queryAniSkip(
  title: string,
  episode: number
): Promise<SourceSegmentsPartial | null> {
  if (!title) return null;
  const malKey = title.toLowerCase();
  let malId: number | null = null;
  const cachedMal = malIdCache.get(malKey);
  if (cachedMal && cachedMal.expiresAt > Date.now()) {
    malId = cachedMal.malId;
  } else {
    const jikan = (await fetchJsonWithTimeout(
      `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=1`,
      3000
    )) as { data?: Array<{ mal_id?: number }> } | null;
    malId = jikan?.data?.[0]?.mal_id ?? null;
    malIdCache.set(malKey, { expiresAt: Date.now() + 24 * 60 * 60 * 1000, malId });
  }

  if (!malId || malId <= 0) return null;

  const aniSkip = (await fetchJsonWithTimeout(
    `https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types=op&types=ed&types=recap&episodeLength=0`,
    3200
  )) as {
    found?: boolean;
    results?: Array<{
      skipType?: string;
      interval?: { startTime?: number; endTime?: number };
    }>;
  } | null;

  if (!aniSkip?.found || !Array.isArray(aniSkip.results)) return null;

  let intro: SegmentRange | null = null;
  let recap: SegmentRange | null = null;
  let creditsStartSec: number | null = null;
  let creditsEndSec: number | null = null;

  for (const entry of aniSkip.results) {
    const s = Math.round(Number(entry.interval?.startTime ?? -1));
    const e = Math.round(Number(entry.interval?.endTime ?? -1));
    if (s < 0 || e <= s) continue;
    if (entry.skipType === 'op' && !intro) {
      intro = { startSec: s, endSec: e };
    } else if (entry.skipType === 'recap' && !recap) {
      recap = { startSec: s, endSec: e };
    } else if (entry.skipType === 'ed' && creditsStartSec === null) {
      creditsStartSec = s;
      creditsEndSec = e;
    }
  }

  if (!intro && !recap && creditsStartSec === null) return null;

  return {
    intro,
    recap,
    creditsStartSec,
    creditsEndSec,
    postCreditsStartSec: null,
    postCreditsEndSec: null,
    hasMidCreditsHint: false,
    hasAfterCreditsHint: false,
    sourceTag: 'aniskip'
  };
}

function formatSecLabel(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export async function resolveSkipAndPostCredits(params: {
  imdbId: string;
  type: 'movie' | 'series';
  season?: number;
  episode?: number;
  title?: string;
  isAnime?: boolean;
}): Promise<SkipSegmentsPayload> {
  const imdbId = params.imdbId.trim().toLowerCase();
  const type = params.type === 'series' ? 'series' : 'movie';
  const season = Math.max(1, Math.round(params.season || 1));
  const episode = Math.max(1, Math.round(params.episode || 1));
  const title = (params.title || '').trim().slice(0, 120);
  const isAnime = Boolean(params.isAnime);

  const emptyResult: SkipSegmentsPayload = {
    intro: null,
    recap: null,
    creditsStartSec: null,
    creditsEndSec: null,
    postCredits: null,
    sources: [],
    source: 'none'
  };

  const validImdb = /^tt\d{6,10}$/.test(imdbId);
  if (!validImdb && !title) return emptyResult;

  const cacheKey = `${imdbId}|${type}|${type === 'series' ? `${season}:${episode}` : 'm'}|${isAnime ? 'a' : 'n'}`;
  const cached = skipSegmentsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Run independent databases in parallel for minimal latency & automatic cross-fallback
  const [aniData, tidbData, introDbData, imdbPostData] = await Promise.all([
    isAnime && type === 'series' && title ? queryAniSkip(title, episode) : Promise.resolve(null),
    validImdb ? queryTheIntroDbV2(imdbId, type, season, episode) : Promise.resolve(null),
    validImdb ? queryIntroDbApp(imdbId, type, season, episode) : Promise.resolve(null),
    validImdb && type === 'movie' ? queryImdbPostCredits(imdbId) : Promise.resolve(null)
  ]);

  // Priority merge:
  // - For Anime series: AniSkip -> TheIntroDB v2 -> IntroDB.app
  // - For Movies & TV Series: TheIntroDB v2 -> IntroDB.app
  const ordered: SourceSegmentsPartial[] = [];
  if (aniData) ordered.push(aniData);
  if (tidbData) ordered.push(tidbData);
  if (introDbData) ordered.push(introDbData);

  let intro: SegmentRange | null = null;
  let recap: SegmentRange | null = null;
  let creditsStartSec: number | null = null;
  let creditsEndSec: number | null = null;
  let postCreditsStartSec: number | null = null;
  let postCreditsEndSec: number | null = null;
  const usedSources = new Set<string>();

  for (const part of ordered) {
    let contributed = false;
    if (!intro && part.intro) {
      intro = part.intro;
      contributed = true;
    }
    if (!recap && part.recap) {
      recap = part.recap;
      contributed = true;
    }
    if (creditsStartSec === null && part.creditsStartSec !== null) {
      creditsStartSec = part.creditsStartSec;
      creditsEndSec = part.creditsEndSec;
      contributed = true;
    }
    // Prefer explicit IntroDB.app post_credits OR TheIntroDB v2 multi-block/end_ms timestamp
    if (postCreditsStartSec === null && part.postCreditsStartSec !== null) {
      postCreditsStartSec = part.postCreditsStartSec;
      postCreditsEndSec = part.postCreditsEndSec;
      contributed = true;
    }
    if (contributed) {
      usedSources.add(part.sourceTag);
    }
  }

  // Prefer explicit IntroDB.app `post_credits` if it exists AND we only had an inferred creditsEndSec
  if (
    type === 'movie' &&
    introDbData?.postCreditsStartSec !== null &&
    introDbData?.postCreditsStartSec !== undefined
  ) {
    // Only override if TheIntroDB didn't already give us an explicit multi-block gap
    const tidbHadGap = Boolean(tidbData?.hasMidCreditsHint && tidbData?.postCreditsStartSec !== null);
    if (!tidbHadGap) {
      postCreditsStartSec = introDbData.postCreditsStartSec;
      postCreditsEndSec = introDbData.postCreditsEndSec;
      usedSources.add('introdb_app');
    }
  }

  // Build unified, reliable post-credits assessment for movies
  let postCredits: PostCreditsInfo | null = null;
  if (type === 'movie') {
    const pcSources: string[] = [];
    const tidbHasGap = Boolean(tidbData?.hasMidCreditsHint && tidbData?.postCreditsStartSec !== null);
    const tidbHasFiniteEnd = Boolean(tidbData?.hasAfterCreditsHint && tidbData?.postCreditsStartSec !== null);
    const introDbHasPc = Boolean(introDbData?.postCreditsStartSec !== null && introDbData?.postCreditsStartSec !== undefined);
    const imdbConfirmed = Boolean(imdbPostData && (imdbPostData.hasMidCredits || imdbPostData.hasAfterCredits));

    if (imdbConfirmed) {
      pcSources.push('imdb');
      usedSources.add('imdb');
    }
    if (introDbHasPc) pcSources.push('introdb_app');
    if (tidbHasGap || (tidbHasFiniteEnd && (imdbConfirmed || introDbHasPc))) {
      pcSources.push('theintrodb_v2');
    }

    // Confirm post-credits if:
    //  1) IMDb GraphQL confirms mid/after-credits scene, OR
    //  2) IntroDB.app has an explicit `post_credits` segment, OR
    //  3) TheIntroDB v2 has an explicit multi-block credits gap (2+ credits blocks with a scene in between), OR
    //  4) TheIntroDB v2 has a finite credits[0].end_ms (meaning credits end before the file ends — e.g. Deadpool & Wolverine)
    const hasConfirmedPostCredits = imdbConfirmed || introDbHasPc || tidbHasGap || tidbHasFiniteEnd;

    if (hasConfirmedPostCredits) {
      const hasMidCredits = Boolean(imdbPostData?.hasMidCredits || tidbHasGap);
      const hasAfterCredits = Boolean(
        imdbPostData?.hasAfterCredits || introDbHasPc || (!hasMidCredits && tidbHasFiniteEnd)
      );

      // Ensure jump target is strictly after creditsStartSec (+15s) to be meaningful
      const validJumpSec =
        postCreditsStartSec !== null &&
        (creditsStartSec === null || postCreditsStartSec >= creditsStartSec + 15)
          ? postCreditsStartSec
          : null;

      let summary = 'Esta película incluye escena adicional durante o después de los créditos.';
      if (hasMidCredits && hasAfterCredits) {
        summary = 'Incluye escena a mitad de créditos y escena adicional al final de todos los créditos.';
      } else if (hasMidCredits) {
        summary = 'Incluye escena adicional a mitad de los créditos.';
      } else if (hasAfterCredits) {
        summary = '¡Quédate hasta el final! Incluye escena post-créditos.';
      }
      if (validJumpSec !== null) {
        summary += ` (Escena extra cerca del ${formatSecLabel(validJumpSec)} · salto disponible en el reproductor).`;
      }

      if (pcSources.length === 0 && tidbHasFiniteEnd) {
        pcSources.push('theintrodb_v2');
      }

      postCredits = {
        hasMidCredits,
        hasAfterCredits,
        startSec: validJumpSec,
        endSec: validJumpSec !== null ? postCreditsEndSec : null,
        summary,
        sources: pcSources
      };
    }
  }

  const sourcesArr = Array.from(usedSources);
  const primarySource: SkipSegmentsPayload['source'] =
    sourcesArr.length === 0
      ? 'none'
      : sourcesArr.length > 1
        ? 'combined'
        : sourcesArr[0] === 'aniskip'
          ? 'aniskip'
          : sourcesArr[0] === 'introdb_app'
            ? 'introdb'
            : 'theintrodb';

  const result: SkipSegmentsPayload = {
    intro,
    recap,
    creditsStartSec,
    creditsEndSec,
    postCredits,
    sources: sourcesArr,
    source: primarySource
  };

  if (skipSegmentsCache.size >= MAX_SKIP_CACHE) {
    skipSegmentsCache.clear();
  }
  const ttl = result.source === 'none' ? 30 * 60 * 1000 : SKIP_CACHE_TTL_MS;
  skipSegmentsCache.set(cacheKey, {
    expiresAt: Date.now() + ttl,
    data: result
  });

  return result;
}
