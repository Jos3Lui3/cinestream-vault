import type { Express, Request, Response } from 'express';
import { resolveSkipAndPostCredits } from './skipSegmentsService.ts';

export interface ExtraVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  thumbnailUrl: string;
  category: 'making_of' | 'interview' | 'soundtrack' | 'featurette';
}

export interface MultiScoreEntry {
  source: 'IMDb' | 'Metacritic' | 'Rotten Tomatoes' | 'AniList' | 'MyAnimeList';
  value: string;
  detail?: string;
}

export interface MediaExtrasPayload {
  imdbId: string;
  scores: MultiScoreEntry[];
  certificate: string | null;
  parentalNotes: string[];
  postCredits: {
    hasMidCredits: boolean;
    hasAfterCredits: boolean;
    startSec?: number | null;
    summary: string;
  } | null;
  awards: {
    wins: number;
    nominations: number;
    summary: string | null;
  } | null;
  composer: string | null;
  soundtrackLinks: Array<{
    platform: 'YouTube' | 'YouTube Music' | 'Spotify';
    url: string;
  }>;
  makingOfVideos: ExtraVideoItem[];
  interviewVideos: ExtraVideoItem[];
  soundtrackVideos: ExtraVideoItem[];
}

export interface NextEpisodePayload {
  imdbId: string;
  showStatus: string | null; // Running, Ended, In Development, Airing
  network: string | null;
  totalAiredEpisodes: number | null;
  nextEpisode: {
    season: number | null;
    episode: number;
    name: string | null;
    airdate: string | null;
    airstamp: string | null;
    daysUntil: number | null;
    label: string;
  } | null;
  previousEpisode: {
    season: number | null;
    episode: number;
    name: string | null;
    airdate: string | null;
  } | null;
  source: 'tvmaze' | 'anilist' | 'none';
}

const EXTRAS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const NEXT_EP_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 400;

const extrasCache = new Map<string, { expiresAt: number; data: MediaExtrasPayload }>();
const nextEpCache = new Map<string, { expiresAt: number; data: NextEpisodePayload }>();

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 5500
): Promise<globalThis.Response | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function cleanText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim();
}

function extractTitleTokens(title: string): string[] {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(tok => tok.length >= 3 && !['the', 'and', 'los', 'las', 'del', 'una', 'con', 'para'].includes(tok));
}

const CATEGORY_KEYWORD_REGEX: Record<ExtraVideoItem['category'], RegExp> = {
  making_of:
    /making of|behind the scenes|detr[aá]s de c[aá]maras|featurette|blooper|filming|making|vfx|how .* was made|c[oó]mo se hizo/i,
  interview: /interview|entrevista|cast|director|q&a|press tour|actors|reparto/i,
  soundtrack: /soundtrack|ost|score|theme|banda sonora|suite|music|composer/i,
  featurette: /featurette|making of|behind the scenes|special|extra/i,
};

function extractYouTubeVideosFromTree(
  parsed: unknown,
  titleTokens: string[],
  category: ExtraVideoItem['category'],
  maxResults: number
): ExtraVideoItem[] {
  const strictResults: ExtraVideoItem[] = [];
  const categoryResults: ExtraVideoItem[] = [];
  const seenIds = new Set<string>();
  const categoryRx = CATEGORY_KEYWORD_REGEX[category];

  const walk = (node: unknown, depth = 0) => {
    if (
      strictResults.length >= maxResults * 2 ||
      depth > 16 ||
      !node ||
      typeof node !== 'object'
    ) {
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) {
        if (strictResults.length >= maxResults * 2) break;
        walk(item, depth + 1);
      }
      return;
    }

    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
      const vr = obj.videoRenderer as Record<string, unknown>;
      const videoId = typeof vr.videoId === 'string' ? vr.videoId.trim() : '';
      if (/^[A-Za-z0-9_-]{11}$/.test(videoId) && !seenIds.has(videoId)) {
        const titleRuns = vr.title as
          | { runs?: Array<{ text?: string }>; simpleText?: string }
          | undefined;
        const title = cleanText(
          titleRuns?.runs?.map(r => r.text || '').join('') || titleRuns?.simpleText || ''
        );
        const channelRuns = vr.ownerText as { runs?: Array<{ text?: string }> } | undefined;
        const channel = cleanText(
          channelRuns?.runs?.map(r => r.text || '').join('') || 'YouTube'
        );
        const lenObj = vr.lengthText as { simpleText?: string } | undefined;
        const duration = cleanText(lenObj?.simpleText || '');

        // Skip livestreams (no duration) or full-movie spam
        if (title && duration && !/full movie|pelicula completa|película completa/i.test(title)) {
          const normalizedTitle = title
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');

          const matchesTitle =
            titleTokens.length === 0 ||
            titleTokens.some(tok => normalizedTitle.includes(tok));

          const item: ExtraVideoItem = {
            videoId,
            title: title.slice(0, 120),
            channel: channel.slice(0, 60),
            duration: duration.slice(0, 20),
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            category,
          };

          if (matchesTitle) {
            seenIds.add(videoId);
            strictResults.push(item);
          } else if (categoryRx.test(title) && categoryResults.length < maxResults) {
            // Handles localized titles (e.g. "El padrino" -> "The Godfather Behind the Scenes")
            seenIds.add(videoId);
            categoryResults.push(item);
          }
        }
      }
      return;
    }

    for (const val of Object.values(obj)) {
      if (strictResults.length >= maxResults * 2) break;
      if (val && typeof val === 'object') {
        walk(val, depth + 1);
      }
    }
  };

  walk(parsed);
  if (strictResults.length >= maxResults) {
    return strictResults.slice(0, maxResults);
  }
  return [...strictResults, ...categoryResults].slice(0, maxResults);
}

// Safely extract real YouTube video results via InnerTube JSON first (fast & reliable on Cloud Run),
// falling back to YouTube HTML with SOCS consent cookie if needed.
async function searchYouTubeExtras(
  query: string,
  titleTokens: string[],
  category: ExtraVideoItem['category'],
  maxResults = 4
): Promise<ExtraVideoItem[]> {
  // 1. Primary: YouTube InnerTube public search JSON (fast, ~250ms, no EU consent HTML wall)
  try {
    const itResp = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: 'WEB',
              clientVersion: '2.20260101.00.00',
              hl: 'es',
              gl: 'US',
            },
          },
          query,
        }),
      },
      6000
    );
    if (itResp && itResp.ok) {
      const json = (await itResp.json()) as unknown;
      const fromInnerTube = extractYouTubeVideosFromTree(json, titleTokens, category, maxResults);
      if (fromInnerTube.length > 0) {
        return fromInnerTube;
      }
    }
  } catch {
    // Fall through to HTML fallback
  }

  // 2. Fallback: YouTube HTML search with SOCS consent cookie
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=es`;
  const resp = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
        Cookie: 'SOCS=CAI; CONSENT=YES+cb',
      },
    },
    6000
  );
  if (!resp || !resp.ok) return [];

  let html = '';
  try {
    html = await resp.text();
  } catch {
    return [];
  }
  if (!html || html.length > 4_000_000) return [];

  const marker = 'var ytInitialData = ';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return [];
  const jsonStart = startIdx + marker.length;
  const endIdx = html.indexOf(';</script>', jsonStart);
  if (endIdx === -1 || endIdx - jsonStart > 2_500_000) return [];

  try {
    const parsed = JSON.parse(html.slice(jsonStart, endIdx));
    return extractYouTubeVideosFromTree(parsed, titleTokens, category, maxResults);
  } catch {
    return [];
  }
}

// Parse real IMDb public __NEXT_DATA__ for awards, certificate, metascore, post-credits, composer
async function fetchImdbRichExtras(imdbId: string): Promise<{
  metascore: number | null;
  certificate: string | null;
  parentalNotes: string[];
  awards: MediaExtrasPayload['awards'];
  postCredits: MediaExtrasPayload['postCredits'];
  composer: string | null;
}> {
  const empty = {
    metascore: null,
    certificate: null,
    parentalNotes: [] as string[],
    awards: null,
    postCredits: null,
    composer: null,
  };

  const resp = await fetchWithTimeout(
    `https://www.imdb.com/title/${imdbId}/`,
    {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    },
    5500
  );
  if (!resp || !resp.ok) return empty;

  let html = '';
  try {
    html = await resp.text();
  } catch {
    return empty;
  }

  const match = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!match?.[1]) return empty;

  try {
    const nextData = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          aboveTheFoldData?: {
            certificate?: { rating?: string };
            metacritic?: { metascore?: { score?: number } };
            keywords?: { edges?: Array<{ node?: { text?: string } }> };
          };
          mainColumnData?: {
            wins?: { total?: number };
            nominations?: { total?: number };
            nominationsExcludeWins?: { total?: number };
            prestigiousAwardSummary?: {
              award?: { text?: string };
              wins?: number;
              nominations?: number;
            };
            crazyCredits?: { edges?: Array<{ node?: { text?: { plainText?: string } } }> };
            keywords?: { edges?: Array<{ node?: { text?: string } }> };
            categories?: Array<{
              id?: string;
              severity?: { text?: string };
            }>;
            parentsGuide?: {
              categories?: Array<{
                category?: { text?: string };
                severity?: { text?: string };
              }>;
            };
            soundtrack?: { edges?: Array<{ node?: { text?: string } }> };
            credits?: { edges?: Array<unknown> };
          };
        };
      };
    };

    const atf = nextData?.props?.pageProps?.aboveTheFoldData;
    const main = nextData?.props?.pageProps?.mainColumnData;

    const metascore =
      typeof atf?.metacritic?.metascore?.score === 'number'
        ? atf.metacritic.metascore.score
        : null;

    const certificate = cleanText(atf?.certificate?.rating) || null;

    // Awards
    const winsTotal = Number(main?.wins?.total || 0);
    const nomTotal = Number(
      main?.nominations?.total || main?.nominationsExcludeWins?.total || 0
    );
    const prestigious = main?.prestigiousAwardSummary;
    let awardSummary: string | null = null;
    if (prestigious?.award?.text) {
      const pWins = Number(prestigious.wins || 0);
      const pNoms = Number(prestigious.nominations || 0);
      const awardName = cleanText(prestigious.award.text);
      if (pWins > 0) {
        awardSummary = `Ganó ${pWins} ${awardName}`;
      } else if (pNoms > 0) {
        awardSummary = `Nominada a ${pNoms} ${awardName}`;
      }
    }
    const awards =
      winsTotal > 0 || nomTotal > 0 || awardSummary
        ? { wins: winsTotal, nominations: nomTotal, summary: awardSummary }
        : null;

    // Post-credits detection via official IMDb keywords & crazyCredits
    const allKeywords = [
      ...(atf?.keywords?.edges || []).map(e => String(e.node?.text || '').toLowerCase()),
      ...(main?.keywords?.edges || []).map(e => String(e.node?.text || '').toLowerCase()),
    ];
    const hasMidCredits = allKeywords.some(
      k => k.includes('during-credits-stinger') || k.includes('mid-credits')
    );
    const hasAfterCredits = allKeywords.some(
      k => k.includes('after-credits-stinger') || k.includes('post-credits')
    );
    const crazyText = cleanText(main?.crazyCredits?.edges?.[0]?.node?.text?.plainText || '');
    const crazyMentionsPost = /post[- ]?credit|after (?:the )?credits|during (?:the )?credits|extra scene|mid[- ]?credit/i.test(
      crazyText
    );

    let postCredits: MediaExtrasPayload['postCredits'] = null;
    if (hasMidCredits || hasAfterCredits || crazyMentionsPost) {
      let summary = 'Esta película incluye escena adicional durante o después de los créditos.';
      if (hasMidCredits && hasAfterCredits) {
        summary = 'Incluye escena a mitad de créditos y escena adicional al final de todos los créditos.';
      } else if (hasMidCredits) {
        summary = 'Incluye escena adicional a mitad de los créditos.';
      } else if (hasAfterCredits) {
        summary = '¡Quédate hasta el final! Incluye escena post-créditos.';
      }
      postCredits = {
        hasMidCredits: hasMidCredits || (!hasAfterCredits && crazyMentionsPost),
        hasAfterCredits: hasAfterCredits || crazyMentionsPost,
        summary,
      };
    }

    // Parental guide notes
    const parentalNotes: string[] = [];
    const pgCats = main?.parentsGuide?.categories || [];
    const catNameMap: Record<string, string> = {
      'Sex & Nudity': 'Desnudez',
      'Violence & Gore': 'Violencia',
      Profanity: 'Lenguaje',
      'Alcohol, Drugs & Smoking': 'Alcohol/Drogas',
      'Frightening & Intense Scenes': 'Escenas intensas',
    };
    const sevMap: Record<string, string> = {
      Mild: 'Leve',
      Moderate: 'Moderado',
      Severe: 'Alto',
    };
    for (const c of pgCats) {
      const rawName = cleanText(c.category?.text);
      const rawSev = cleanText(c.severity?.text);
      if (rawName && rawSev && rawSev !== 'None') {
        parentalNotes.push(`${catNameMap[rawName] || rawName}: ${sevMap[rawSev] || rawSev}`);
      }
    }

    return {
      metascore,
      certificate,
      parentalNotes,
      awards,
      postCredits,
      composer: null,
    };
  } catch {
    return empty;
  }
}

// Optional OMDb API lookup (if OMDB_API_KEY configured) for Rotten Tomatoes + Metacritic + Awards
async function fetchOmdbRatings(imdbId: string): Promise<{
  rottenTomatoes: string | null;
  metacritic: string | null;
  awardsText: string | null;
  rated: string | null;
}> {
  const apiKey = (process.env['OMDB_API_KEY'] || '').trim();
  if (!apiKey) {
    return { rottenTomatoes: null, metacritic: null, awardsText: null, rated: null };
  }
  const resp = await fetchWithTimeout(
    `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&apikey=${encodeURIComponent(apiKey)}`,
    {},
    4000
  );
  if (!resp || !resp.ok) {
    return { rottenTomatoes: null, metacritic: null, awardsText: null, rated: null };
  }
  try {
    const data = (await resp.json()) as {
      Response?: string;
      Rated?: string;
      Awards?: string;
      Metascore?: string;
      Ratings?: Array<{ Source?: string; Value?: string }>;
    };
    if (data.Response !== 'True') {
      return { rottenTomatoes: null, metacritic: null, awardsText: null, rated: null };
    }
    const rt = data.Ratings?.find(r => r.Source === 'Rotten Tomatoes')?.Value || null;
    const mc =
      data.Metascore && data.Metascore !== 'N/A' ? `${data.Metascore}/100` : null;
    const awardsText = data.Awards && data.Awards !== 'N/A' ? data.Awards : null;
    const rated = data.Rated && data.Rated !== 'N/A' ? data.Rated : null;
    return { rottenTomatoes: rt, metacritic: mc, awardsText, rated };
  } catch {
    return { rottenTomatoes: null, metacritic: null, awardsText: null, rated: null };
  }
}

// Keyless AniList GraphQL lookup for Anime scores + next airing episode
async function fetchAniListByTitle(title: string): Promise<{
  score: number | null;
  status: string | null;
  episodes: number | null;
  nextAiring: { episode: number; airingAt: number; timeUntilAiring: number } | null;
} | null> {
  if (!title || title.length < 2) return null;
  const query = `
    query ($search: String) {
      Media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
        averageScore
        status
        episodes
        nextAiringEpisode {
          episode
          airingAt
          timeUntilAiring
        }
      }
    }
  `;
  const resp = await fetchWithTimeout(
    'https://graphql.anilist.co',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables: { search: title.slice(0, 90) } }),
    },
    4500
  );
  if (!resp || !resp.ok) return null;
  try {
    const json = (await resp.json()) as {
      data?: {
        Media?: {
          averageScore?: number | null;
          status?: string | null;
          episodes?: number | null;
          nextAiringEpisode?: {
            episode?: number;
            airingAt?: number;
            timeUntilAiring?: number;
          } | null;
        };
      };
    };
    const m = json?.data?.Media;
    if (!m) return null;
    return {
      score: typeof m.averageScore === 'number' ? m.averageScore : null,
      status: m.status || null,
      episodes: typeof m.episodes === 'number' ? m.episodes : null,
      nextAiring:
        m.nextAiringEpisode &&
        typeof m.nextAiringEpisode.episode === 'number' &&
        typeof m.nextAiringEpisode.airingAt === 'number'
          ? {
              episode: m.nextAiringEpisode.episode,
              airingAt: m.nextAiringEpisode.airingAt,
              timeUntilAiring: Number(m.nextAiringEpisode.timeUntilAiring || 0),
            }
          : null,
    };
  } catch {
    return null;
  }
}

function formatDaysUntilLabel(daysUntil: number | null, airdate: string | null): string {
  if (daysUntil === null) {
    return airdate ? `Estreno ${airdate}` : 'Próximamente';
  }
  if (daysUntil <= 0) return 'Hoy';
  if (daysUntil === 1) return 'Mañana';
  if (daysUntil <= 14) return `En ${daysUntil} días`;
  return airdate ? `El ${airdate}` : `En ${daysUntil} días`;
}

async function resolveNextEpisodeForSeries(
  imdbId: string,
  title: string,
  isAnime: boolean
): Promise<NextEpisodePayload> {
  const cleanId = imdbId.trim().toLowerCase();
  const cacheKey = `${cleanId}|${isAnime ? 'a' : 't'}`;
  const cached = nextEpCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let payload: NextEpisodePayload = {
    imdbId: cleanId,
    showStatus: null,
    network: null,
    totalAiredEpisodes: null,
    nextEpisode: null,
    previousEpisode: null,
    source: 'none',
  };

  // 1. Keyless TVmaze lookup by IMDb ID
  if (/^tt\d{6,10}$/.test(cleanId)) {
    const resp = await fetchWithTimeout(
      `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(cleanId)}&embed[]=nextepisode&embed[]=previousepisode`,
      { headers: { Accept: 'application/json', 'User-Agent': 'CineStreamVault/1.0.20' } },
      4500
    );
    if (resp && resp.ok) {
      try {
        const show = (await resp.json()) as {
          status?: string;
          network?: { name?: string };
          webChannel?: { name?: string };
          _embedded?: {
            nextepisode?: {
              season?: number;
              number?: number;
              name?: string;
              airdate?: string;
              airstamp?: string;
            };
            previousepisode?: {
              season?: number;
              number?: number;
              name?: string;
              airdate?: string;
            };
          };
        };

        const nextEp = show._embedded?.nextepisode;
        const prevEp = show._embedded?.previousepisode;

        let nextEpisodeObj: NextEpisodePayload['nextEpisode'] = null;
        if (nextEp && typeof nextEp.number === 'number') {
          let daysUntil: number | null = null;
          const targetTs = nextEp.airstamp
            ? new Date(nextEp.airstamp).getTime()
            : nextEp.airdate
            ? new Date(`${nextEp.airdate}T12:00:00Z`).getTime()
            : NaN;
          if (Number.isFinite(targetTs)) {
            daysUntil = Math.max(0, Math.ceil((targetTs - Date.now()) / (24 * 60 * 60 * 1000)));
          }
          nextEpisodeObj = {
            season: typeof nextEp.season === 'number' ? nextEp.season : null,
            episode: nextEp.number,
            name: cleanText(nextEp.name) || null,
            airdate: nextEp.airdate || null,
            airstamp: nextEp.airstamp || null,
            daysUntil,
            label: formatDaysUntilLabel(daysUntil, nextEp.airdate || null),
          };
        }

        const statusMap: Record<string, string> = {
          Running: 'En emisión',
          Ended: 'Finalizada',
          'To Be Determined': 'Por confirmar',
          'In Development': 'En desarrollo',
        };

        payload = {
          imdbId: cleanId,
          showStatus: show.status ? statusMap[show.status] || show.status : null,
          network: show.network?.name || show.webChannel?.name || null,
          totalAiredEpisodes: null,
          nextEpisode: nextEpisodeObj,
          previousEpisode:
            prevEp && typeof prevEp.number === 'number'
              ? {
                  season: typeof prevEp.season === 'number' ? prevEp.season : null,
                  episode: prevEp.number,
                  name: cleanText(prevEp.name) || null,
                  airdate: prevEp.airdate || null,
                }
              : null,
          source: 'tvmaze',
        };
      } catch {
        // Fallback below
      }
    }
  }

  // 2. AniList GraphQL fallback for Anime series if TVmaze had no nextEpisode
  if (!payload.nextEpisode && isAnime && title) {
    const ani = await fetchAniListByTitle(title);
    if (ani?.nextAiring) {
      const airDateIso = new Date(ani.nextAiring.airingAt * 1000).toISOString().slice(0, 10);
      const daysUntil = Math.max(0, Math.ceil(ani.nextAiring.timeUntilAiring / 86400));
      payload = {
        ...payload,
        showStatus: ani.status === 'RELEASING' ? 'En emisión' : payload.showStatus,
        nextEpisode: {
          season: null,
          episode: ani.nextAiring.episode,
          name: `Episodio ${ani.nextAiring.episode}`,
          airdate: airDateIso,
          airstamp: new Date(ani.nextAiring.airingAt * 1000).toISOString(),
          daysUntil,
          label: formatDaysUntilLabel(daysUntil, airDateIso),
        },
        source: 'anilist',
      };
    }
  }

  if (nextEpCache.size >= MAX_CACHE_ENTRIES) {
    nextEpCache.clear();
  }
  nextEpCache.set(cacheKey, {
    expiresAt: Date.now() + NEXT_EP_CACHE_TTL_MS,
    data: payload,
  });
  return payload;
}

export function registerMediaExtrasRoutes(
  app: Express,
  rateLimiter: (req: Request, res: Response, next: () => void) => void
): void {
  // 1. Rich Extras, Making Of, Interviews, Awards, Post-Credits, Multi-Scores & Soundtrack
  app.get('/api/media/extras/:type/:imdbId', rateLimiter, async (req: Request, res: Response) => {
    const imdbId = String(req.params.imdbId || '').trim().toLowerCase();
    const type = String(req.params.type || 'movie').toLowerCase() === 'series' ? 'series' : 'movie';
    const title = cleanText(req.query.title).slice(0, 120);
    const year = cleanText(req.query.year).slice(0, 10);
    const genresRaw = cleanText(req.query.genres).slice(0, 160);
    const imdbRating = cleanText(req.query.imdbRating).slice(0, 10);

    if (!/^tt\d{6,10}$/.test(imdbId)) {
      res.status(400).json({ error: 'ID de IMDb inválido.' });
      return;
    }

    const cacheKey = `${type}|${imdbId}|${title.toLowerCase()}`;
    const cached = extrasCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(cached.data);
      return;
    }

    const isAnimeHint = /anime|animaci|animation|jap[oó]n/i.test(genresRaw);
    const titleTokens = extractTitleTokens(title);
    const yearToken = /^\d{4}$/.test(year) ? ` ${year}` : '';

    // Run real public metadata, multi-DB post-credits & YouTube extra queries in parallel with safe timeouts
    const [
      imdbRich,
      omdbData,
      aniData,
      multiSkipData,
      makingOfVideos,
      interviewVideos,
      soundtrackVideos
    ] = await Promise.all([
      fetchImdbRichExtras(imdbId),
      fetchOmdbRatings(imdbId),
      isAnimeHint && title ? fetchAniListByTitle(title) : Promise.resolve(null),
      type === 'movie'
        ? resolveSkipAndPostCredits({ imdbId, type: 'movie', title }).catch(() => null)
        : Promise.resolve(null),
      title
        ? searchYouTubeExtras(
            `${title}${yearToken} behind the scenes making of featurette`,
            titleTokens,
            'making_of',
            4
          )
        : Promise.resolve([]),
      title
        ? searchYouTubeExtras(
            `${title}${yearToken} cast director interview`,
            titleTokens,
            'interview',
            4
          )
        : Promise.resolve([]),
      title
        ? searchYouTubeExtras(
            `${title}${yearToken} official soundtrack main theme score`,
            titleTokens,
            'soundtrack',
            3
          )
        : Promise.resolve([])
    ]);

    const scores: MultiScoreEntry[] = [];
    if (imdbRating && /^\d+(\.\d+)?$/.test(imdbRating)) {
      scores.push({ source: 'IMDb', value: `${imdbRating}/10` });
    }
    if (omdbData.rottenTomatoes) {
      scores.push({ source: 'Rotten Tomatoes', value: omdbData.rottenTomatoes });
    }
    if (imdbRich.metascore !== null) {
      scores.push({ source: 'Metacritic', value: `${imdbRich.metascore}/100` });
    } else if (omdbData.metacritic) {
      scores.push({ source: 'Metacritic', value: omdbData.metacritic });
    }
    if (aniData?.score) {
      scores.push({ source: 'AniList', value: `${aniData.score}%` });
    }

    const awards = imdbRich.awards
      ? imdbRich.awards
      : omdbData.awardsText
      ? { wins: 0, nominations: 0, summary: omdbData.awardsText }
      : null;

    const soundtrackQuery = encodeURIComponent(`${title}${yearToken} soundtrack`);
    const soundtrackLinks: MediaExtrasPayload['soundtrackLinks'] = title
      ? [
          {
            platform: 'YouTube Music',
            url: `https://music.youtube.com/search?q=${soundtrackQuery}`,
          },
          {
            platform: 'Spotify',
            url: `https://open.spotify.com/search/${soundtrackQuery}`,
          },
          {
            platform: 'YouTube',
            url: `https://www.youtube.com/results?search_query=${soundtrackQuery}`,
          },
        ]
      : [];

    // Prefer rich multi-DB postCredits (TheIntroDB v2 + IntroDB.app + IMDb GraphQL), falling back to IMDb HTML
    const mergedPostCredits = multiSkipData?.postCredits
      ? {
          hasMidCredits:
            multiSkipData.postCredits.hasMidCredits || Boolean(imdbRich.postCredits?.hasMidCredits),
          hasAfterCredits:
            multiSkipData.postCredits.hasAfterCredits || Boolean(imdbRich.postCredits?.hasAfterCredits),
          startSec: multiSkipData.postCredits.startSec,
          summary: multiSkipData.postCredits.summary,
        }
      : imdbRich.postCredits;

    const payload: MediaExtrasPayload = {
      imdbId,
      scores,
      certificate: imdbRich.certificate || omdbData.rated,
      parentalNotes: imdbRich.parentalNotes,
      postCredits: mergedPostCredits,
      awards,
      composer: imdbRich.composer,
      soundtrackLinks,
      makingOfVideos,
      interviewVideos,
      soundtrackVideos,
    };

    if (extrasCache.size >= MAX_CACHE_ENTRIES) {
      extrasCache.clear();
    }
    const hasAnyVideos =
      makingOfVideos.length > 0 || interviewVideos.length > 0 || soundtrackVideos.length > 0;
    const ttlMs = hasAnyVideos ? EXTRAS_CACHE_TTL_MS : 2 * 60 * 1000;
    extrasCache.set(cacheKey, {
      expiresAt: Date.now() + ttlMs,
      data: payload,
    });

    res.setHeader('Cache-Control', hasAnyVideos ? 'public, max-age=3600' : 'no-store');
    res.json(payload);
  });

  // 2. Single series live Next Episode countdown (TVmaze + AniList)
  app.get('/api/series/next-episode', async (req: Request, res: Response) => {
    const imdbId = String(req.query.imdbId || '').trim().toLowerCase();
    const title = cleanText(req.query.title).slice(0, 120);
    const isAnime = String(req.query.isAnime || '').toLowerCase() === 'true';

    if (!/^tt\d{6,10}$/.test(imdbId)) {
      res.status(400).json({ error: 'ID de IMDb inválido.' });
      return;
    }

    const result = await resolveNextEpisodeForSeries(imdbId, title, isAnime);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.json(result);
  });

  // 3. Batch Next Episode lookup for active series in Continuar Viendo (max 12 per request)
  app.post('/api/series/next-episodes', rateLimiter, async (req: Request, res: Response) => {
    const rawItems: unknown[] = Array.isArray(req.body?.items) ? req.body.items : [];
    const safeItems: Array<{ imdbId: string; title?: string; isAnime?: boolean }> = rawItems
      .filter(
        (it: unknown): it is { imdbId: string; title?: string; isAnime?: boolean } =>
          Boolean(it && typeof it === 'object' && typeof (it as { imdbId?: unknown }).imdbId === 'string') &&
          /^tt\d{6,10}$/i.test((it as { imdbId: string }).imdbId.trim())
      )
      .slice(0, 12);

    const results = await Promise.all(
      safeItems.map(it =>
        resolveNextEpisodeForSeries(
          it.imdbId.trim().toLowerCase(),
          cleanText(it.title).slice(0, 100),
          Boolean(it.isAnime)
        )
      )
    );

    const byId: Record<string, NextEpisodePayload> = {};
    for (const r of results) {
      byId[r.imdbId] = r;
    }
    res.json({ items: byId });
  });
}
