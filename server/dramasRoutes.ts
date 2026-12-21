import type { Express, Request, Response, RequestHandler } from 'express';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_EMBED_SCHEMES = new Set(['https:']);
const BLOCKED_PANDRAMA_HOSTS = new Set(['e.img-webp.com']);

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number): void {
  if (cache.size > 400) {
    const now = Date.now();
    for (const [k, v] of cache.entries()) {
      if (v.expiresAt <= now) cache.delete(k);
    }
    if (cache.size > 400) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, data });
}

function sanitizeQuery(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (!ALLOWED_EMBED_SCHEMES.has(u.protocol)) return false;
    const host = u.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractJsonAssignment(html: string, markerRegex: RegExp): any | null {
  const m = html.match(markerRegex);
  if (!m?.[1]) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

// ============================================================================
// YOUTUBE LIVE DATABASE PARSERS
// ============================================================================

export interface YouTubePlaylistSummary {
  id: string;
  title: string;
  channel: string;
  verified: boolean;
  videoCountLabel: string;
  thumbnail: string;
  firstVideoId?: string;
}

export interface YouTubeVideoSummary {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  publishedTime?: string;
  thumbnail: string;
  index?: number;
}

function pickBestThumb(sources: any[] | undefined, fallbackVideoId?: string): string {
  if (Array.isArray(sources) && sources.length > 0) {
    const sorted = [...sources]
      .filter((s) => typeof s?.url === 'string' && isSafeHttpsUrl(s.url))
      .sort((a, b) => (Number(b?.width) || 0) - (Number(a?.width) || 0));
    if (sorted[0]?.url) return sorted[0].url;
  }
  if (fallbackVideoId && /^[A-Za-z0-9_-]{11}$/.test(fallbackVideoId)) {
    return `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg`;
  }
  return '';
}

function parseYouTubeSearchPlaylists(data: any): YouTubePlaylistSummary[] {
  const results: YouTubePlaylistSummary[] = [];
  const seen = new Set<string>();

  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;

    if (node.lockupViewModel) {
      const l = node.lockupViewModel;
      const contentId = String(l.contentId || '').trim();
      if (/^[A-Za-z0-9_-]{10,64}$/.test(contentId) && !seen.has(contentId)) {
        const title = String(l?.metadata?.lockupMetadataViewModel?.title?.content || '').trim();
        const rows = l?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        let channel = '';
        let verified = false;
        if (Array.isArray(rows) && rows[0]?.metadataParts?.[0]) {
          const part = rows[0].metadataParts[0];
          channel = String(part?.text?.content || '').trim();
          verified = Boolean(part?.icon?.name && /CHECK_CIRCLE/i.test(String(part.icon.name)));
        }
        const primaryThumb =
          l?.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel ||
          l?.contentImage?.thumbnailViewModel;
        const badgeText =
          primaryThumb?.overlays
            ?.flatMap((o: any) => [
              ...(o?.thumbnailOverlayBadgeViewModel?.thumbnailBadges || []),
              ...(o?.thumbnailBottomOverlayViewModel?.badges || [])
            ])
            ?.map((b: any) => String(b?.thumbnailBadgeViewModel?.text || '').trim())
            ?.find((t: string) => t.length > 0) || '';
        const firstVideoId =
          l?.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId || undefined;
        const thumbnail = pickBestThumb(primaryThumb?.image?.sources, firstVideoId);

        if (title) {
          seen.add(contentId);
          results.push({
            id: contentId,
            title,
            channel: channel || 'Canal oficial en YouTube',
            verified,
            videoCountLabel: badgeText || 'Lista de capítulos',
            thumbnail,
            firstVideoId
          });
        }
      }
      return;
    }

    if (node.playlistRenderer) {
      const p = node.playlistRenderer;
      const id = String(p.playlistId || '').trim();
      const title = String(p?.title?.simpleText || p?.title?.runs?.[0]?.text || '').trim();
      if (/^[A-Za-z0-9_-]{10,64}$/.test(id) && title && !seen.has(id)) {
        seen.add(id);
        const channel = String(
          p?.shortBylineText?.runs?.[0]?.text || p?.longBylineText?.runs?.[0]?.text || 'YouTube'
        ).trim();
        const count = String(p?.videoCount || '').trim();
        const thumbSources = p?.thumbnails?.[0]?.thumbnails || [];
        const firstVideoId = p?.navigationEndpoint?.watchEndpoint?.videoId;
        results.push({
          id,
          title,
          channel,
          verified: false,
          videoCountLabel: count ? `${count} videos` : 'Lista de capítulos',
          thumbnail: pickBestThumb(thumbSources, firstVideoId),
          firstVideoId
        });
      }
      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else {
      for (const val of Object.values(node)) walk(val);
    }
  };

  walk(data);
  return results;
}

function parseYouTubeSearchVideos(data: any): YouTubeVideoSummary[] {
  const results: YouTubeVideoSummary[] = [];
  const seen = new Set<string>();

  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.videoRenderer) {
      const v = node.videoRenderer;
      const videoId = String(v.videoId || '').trim();
      const title = String(v?.title?.runs?.[0]?.text || v?.title?.simpleText || '').trim();
      const duration = String(v?.lengthText?.simpleText || '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(videoId) && title && !seen.has(videoId)) {
        // Filter out live streams without duration or ultra-short clips
        if (!duration) return;
        seen.add(videoId);
        results.push({
          videoId,
          title,
          channel: String(v?.ownerText?.runs?.[0]?.text || v?.shortBylineText?.runs?.[0]?.text || 'YouTube').trim(),
          duration,
          publishedTime: String(v?.publishedTimeText?.simpleText || '').trim() || undefined,
          thumbnail: pickBestThumb(v?.thumbnail?.thumbnails, videoId)
        });
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else {
      for (const val of Object.values(node)) walk(val);
    }
  };

  walk(data);
  return results;
}

function parseYouTubePlaylistPage(data: any): {
  title: string;
  channel: string;
  episodes: YouTubeVideoSummary[];
} {
  let pageTitle =
    String(
      data?.header?.pageHeaderRenderer?.pageTitle ||
        data?.header?.playlistHeaderRenderer?.title?.simpleText ||
        data?.metadata?.playlistMetadataRenderer?.title ||
        'Lista de capítulos'
    ).trim();

  let pageChannel = String(
    data?.header?.playlistHeaderRenderer?.ownerText?.runs?.[0]?.text || ''
  ).trim();

  const episodes: YouTubeVideoSummary[] = [];
  const seen = new Set<string>();

  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;

    if (node.playlistVideoRenderer) {
      const v = node.playlistVideoRenderer;
      const videoId = String(v.videoId || '').trim();
      const title = String(v?.title?.runs?.[0]?.text || v?.title?.simpleText || '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(videoId) && title && !seen.has(videoId)) {
        seen.add(videoId);
        const channel = String(v?.shortBylineText?.runs?.[0]?.text || pageChannel || 'YouTube').trim();
        if (!pageChannel && channel) pageChannel = channel;
        episodes.push({
          videoId,
          title,
          channel,
          duration: String(v?.lengthText?.simpleText || '').trim(),
          thumbnail: pickBestThumb(v?.thumbnail?.thumbnails, videoId),
          index: episodes.length + 1
        });
      }
      return;
    }

    if (node.lockupViewModel) {
      const l = node.lockupViewModel;
      const videoId = String(l.contentId || '').trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
        const title = String(l?.metadata?.lockupMetadataViewModel?.title?.content || '').trim();
        const rows = l?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows || [];
        const channel = String(rows?.[0]?.metadataParts?.[0]?.text?.content || pageChannel || 'YouTube').trim();
        if (!pageChannel && channel) pageChannel = channel;
        const thumbVm = l?.contentImage?.thumbnailViewModel;
        const duration =
          thumbVm?.overlays
            ?.flatMap((o: any) => [
              ...(o?.thumbnailBottomOverlayViewModel?.badges || []),
              ...(o?.thumbnailOverlayBadgeViewModel?.thumbnailBadges || [])
            ])
            ?.map((b: any) => String(b?.thumbnailBadgeViewModel?.text || '').trim())
            ?.find((t: string) => /\d+:\d+/.test(t)) || '';
        if (title) {
          seen.add(videoId);
          episodes.push({
            videoId,
            title,
            channel,
            duration,
            thumbnail: pickBestThumb(thumbVm?.image?.sources, videoId),
            index: episodes.length + 1
          });
        }
      }
      return;
    }

    if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else {
      for (const val of Object.values(node)) walk(val);
    }
  };

  walk(data?.contents || data);
  return {
    title: pageTitle || 'Lista de capítulos',
    channel: pageChannel || 'YouTube',
    episodes
  };
}

async function fetchYouTubeInitialData(url: string): Promise<any | null> {
  const res = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'es-419,es;q=0.9,en;q=0.5',
      Cookie: 'CONSENT=YES+cb; SOCS=CAI'
    },
    signal: AbortSignal.timeout(9000)
  });
  if (!res.ok) return null;
  const html = await res.text();
  return extractJsonAssignment(html, /var ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
}

async function searchYouTubePlaylists(query: string, limit = 12): Promise<YouTubePlaylistSummary[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAw%3D%3D`;
  const data = await fetchYouTubeInitialData(url);
  if (!data) return [];
  return parseYouTubeSearchPlaylists(data).slice(0, limit);
}

async function searchYouTubeLongEpisodes(
  query: string,
  sortByDate = false,
  limit = 16
): Promise<YouTubeVideoSummary[]> {
  // EgIYAg== = Long videos (>20 min); CAISBBgC = Upload date + Long videos (>20 min)
  const sp = sortByDate ? 'CAISBBgC' : 'EgIYAg%3D%3D';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=${sp}`;
  const data = await fetchYouTubeInitialData(url);
  if (!data) return [];
  return parseYouTubeSearchVideos(data).slice(0, limit);
}

// ============================================================================
// PANDRAMA LIVE CONNECTOR
// ============================================================================

export interface PandramaItemSummary {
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

function mapCountryLabel(code: string | null | undefined, lang: string | null | undefined): string {
  const c = String(code || '').toLowerCase();
  if (c === 'kr' || lang === 'ko') return 'Corea del Sur';
  if (c === 'cn' || c === 'tw' || c === 'hk' || lang === 'zh') return 'China';
  if (c === 'jp' || lang === 'ja') return 'Japón';
  if (c === 'th' || lang === 'th') return 'Tailandia';
  return 'Asia';
}

function mapPandramaTitleCard(raw: any): PandramaItemSummary | null {
  const id = Number(raw?.id);
  const slug = String(raw?.slug || '').trim();
  const title = String(raw?.name || '').trim();
  if (!Number.isFinite(id) || !slug || !title) return null;
  if (!/^[a-z0-9-]+$/i.test(slug)) return null;

  const rawPoster = typeof raw?.poster === 'string' && isSafeHttpsUrl(raw.poster) ? raw.poster : '';
  const rawBackdrop = typeof raw?.backdrop === 'string' && isSafeHttpsUrl(raw.backdrop) ? raw.backdrop : undefined;
  const poster = rawPoster.replace('https://image.tmdb.org/t/p/original/', 'https://image.tmdb.org/t/p/w342/');
  const backdrop = rawBackdrop
    ? rawBackdrop.replace('https://image.tmdb.org/t/p/original/', 'https://image.tmdb.org/t/p/w780/')
    : undefined;
  const year = String(raw?.release_date || '').slice(0, 4);
  const ratingNum = Number(raw?.rating);
  const rating = Number.isFinite(ratingNum) && ratingNum > 0 ? ratingNum.toFixed(1) : '';
  const epsCount = Number(raw?.last_video_episode || raw?.episodes_count || 0) || 0;

  return {
    id,
    slug: slug.toLowerCase(),
    title,
    originalTitle: typeof raw?.alternative_title === 'string' ? raw.alternative_title : undefined,
    poster,
    backdrop,
    year,
    rating,
    country: mapCountryLabel(raw?.url_country, raw?.language),
    episodesCount: epsCount,
    hasSpanishAudio: Boolean(raw?.has_spanish_video),
    status: raw?.series_ended === false || raw?.status === 'returning' ? 'En emisión' : 'Finalizado',
    synopsis: String(raw?.description || '').trim(),
    tmdbId: Number(raw?.tmdb_id) || undefined,
    imdbId: typeof raw?.imdb_id === 'string' && /^tt\d+$/i.test(raw.imdb_id) ? raw.imdb_id : undefined
  };
}

function extractPandramaBootstrap(html: string): any | null {
  return extractJsonAssignment(html, /window\.bootstrapData\s*=\s*(\{[\s\S]*?\});?\s*<\/script>/);
}

function getPandramaLangLabel(lang: string | null | undefined): {
  code: string;
  label: string;
  isDub: boolean;
} {
  const l = String(lang || '').toLowerCase();
  if (l === 'es-419' || l === 'es_mx' || l === 'es-mx' || l === 'lat') {
    return { code: 'es-419', label: 'Español Latino', isDub: true };
  }
  if (l === 'es-es' || l === 'es') {
    return { code: 'es-ES', label: 'Español España', isDub: true };
  }
  return { code: l || 'sub', label: 'Sub Español', isDub: false };
}

function classifyEmbedHost(urlStr: string, rawName: string): {
  serverLabel: string;
  priority: number;
  clean: boolean;
  host: string;
} {
  try {
    const host = new URL(urlStr).hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('ok.ru')) {
      return { serverLabel: 'OK.ru (Rápido y limpio)', priority: 1, clean: true, host };
    }
    if (host.includes('vk.com') || host.includes('vkvideo.ru')) {
      return { serverLabel: 'VK Video (Limpio)', priority: 2, clean: true, host };
    }
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      return { serverLabel: 'YouTube', priority: 3, clean: true, host };
    }
    const cleanName = rawName ? rawName.replace(/[^a-zA-Z0-9 áéíóúñÁÉÍÓÚÑ-]/g, '').trim() : host;
    return { serverLabel: `${cleanName || host} (Respaldo)`, priority: 10, clean: false, host };
  } catch {
    return { serverLabel: 'Respaldo', priority: 99, clean: false, host: '' };
  }
}

// ============================================================================
// EXPRESS ROUTE REGISTRATION
// ============================================================================

export function registerDramasRoutes(app: Express, limiter: RequestHandler) {
  // 1. YouTube Live Home (Curated live queries for Turkish dubbed + fresh uploads + Latin novelas)
  app.get('/api/dramas/youtube/home', limiter, async (_req: Request, res: Response) => {
    const cacheKey = 'yt:home:v1';
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const [
        freshTurkishEpisodes,
        turkishPlaylistsA,
        turkishPlaylistsB,
        latinPlaylists
      ] = await Promise.all([
        searchYouTubeLongEpisodes('novela turca capitulo completo español latino 2026', true, 16),
        searchYouTubePlaylists('novelas turcas completas en español latino capitulos completos', 12),
        searchYouTubePlaylists('serie turca capitulos completos doblada al español oficial', 10),
        searchYouTubePlaylists('telenovela mexicana colombiana capitulos completos español', 10)
      ]);

      // Deduplicate Turkish playlists
      const seenPl = new Set<string>();
      const turkishPlaylists: YouTubePlaylistSummary[] = [];
      for (const pl of [...turkishPlaylistsA, ...turkishPlaylistsB]) {
        if (!seenPl.has(pl.id)) {
          seenPl.add(pl.id);
          turkishPlaylists.push(pl);
        }
      }

      const payload = {
        updatedAt: new Date().toISOString(),
        freshEpisodes: freshTurkishEpisodes,
        turkishPlaylists: turkishPlaylists.slice(0, 18),
        latinPlaylists: latinPlaylists.slice(0, 10)
      };

      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
    } catch (err: any) {
      res.status(502).json({ error: 'No se pudo consultar el catálogo de YouTube en este momento.' });
    }
  });

  // 2. YouTube Live Database Search (Playlists + Full Episodes >20 min)
  app.get('/api/dramas/youtube/search', limiter, async (req: Request, res: Response) => {
    const rawQ = sanitizeQuery(req.query.q);
    if (rawQ.length < 2) {
      res.status(400).json({ error: 'Escribe al menos 2 letras para buscar.' });
      return;
    }
    const mode = String(req.query.mode || 'all').toLowerCase();
    const sortByDate = req.query.recent === '1';

    // Help parent-friendly searches find full Spanish chapters automatically if they just type the drama title
    const hasSpanishHint = /español|espanol|latino|doblada|sub/i.test(rawQ);
    const hasChapterHint = /cap[ií]tulo|episodio|completa|novela|lista/i.test(rawQ);
    const episodeQuery = `${rawQ}${hasChapterHint ? '' : ' capitulo completo'}${hasSpanishHint ? '' : ' español'}`;
    const playlistQuery = `${rawQ}${hasChapterHint ? '' : ' capitulos completos'}${hasSpanishHint ? '' : ' español'}`;

    const cacheKey = `yt:search:${mode}:${sortByDate ? '1' : '0'}:${rawQ.toLowerCase()}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const [playlists, episodes] = await Promise.all([
        mode === 'episodes' ? Promise.resolve([]) : searchYouTubePlaylists(playlistQuery, 12),
        mode === 'playlists' ? Promise.resolve([]) : searchYouTubeLongEpisodes(episodeQuery, sortByDate, 18)
      ]);

      const payload = { query: rawQ, playlists, episodes };
      setCached(cacheKey, payload, 10 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Error al buscar en YouTube. Intenta de nuevo en unos segundos.' });
    }
  });

  // 3. YouTube Playlist Episode List
  app.get('/api/dramas/youtube/playlist/:listId', limiter, async (req: Request, res: Response) => {
    const listId = String(req.params.listId || '').trim();
    if (!/^[A-Za-z0-9_-]{10,64}$/.test(listId)) {
      res.status(400).json({ error: 'Identificador de lista inválido.' });
      return;
    }

    const cacheKey = `yt:pl:${listId}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const data = await fetchYouTubeInitialData(`https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`);
      if (!data) {
        res.status(404).json({ error: 'No se pudo cargar esta lista de YouTube.' });
        return;
      }
      const parsed = parseYouTubePlaylistPage(data);
      const payload = {
        listId,
        title: parsed.title,
        channel: parsed.channel,
        episodes: parsed.episodes
      };
      setCached(cacheKey, payload, 30 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudieron obtener los capítulos de la lista.' });
    }
  });

  // 4. Pandrama Live Home Catalog
  app.get('/api/dramas/pandrama/home', limiter, async (_req: Request, res: Response) => {
    const cacheKey = 'pandrama:home:v1';
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const upstream = await fetch('https://pandrama.vip/', {
        headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'es-419,es;q=0.9' },
        signal: AbortSignal.timeout(9000)
      });
      if (!upstream.ok) {
        res.status(502).json({ error: 'Pandrama no respondió en este momento.' });
        return;
      }
      const html = await upstream.text();
      const bd = extractPandramaBootstrap(html);
      const rawChannels = bd?.loaders?.channelPage?.channel?.content?.data || [];

      const wantedSlugs: Array<{ slug: string; title: string; subtitle: string }> = [
        {
          slug: 'con-audio-en-espanol-latino',
          title: 'Doramas en Español Latino',
          subtitle: 'Listos con doblaje en español latino'
        },
        {
          slug: 'en-emision',
          title: 'En Emisión (Actualizados hoy)',
          subtitle: 'Estrenos nuevos con capítulos semanales'
        },
        {
          slug: 'lo-mas-visto-este',
          title: 'Lo Más Visto del Año',
          subtitle: 'Los dramas más populares entre el público'
        },
        {
          slug: 'doramas-romance',
          title: 'Romance y Melodrama',
          subtitle: 'Historias románticas e intensas'
        },
        {
          slug: 'dramas-de-china',
          title: 'Dramas de China',
          subtitle: 'Épicos, románticos y modernos'
        },
        {
          slug: 'dramas-de-japon',
          title: 'Dramas de Japón',
          subtitle: 'Selección japonesa recomendada'
        },
        {
          slug: 'top-dramas-de-todos-los-tiempos',
          title: 'Clásicos Imperdibles',
          subtitle: 'Los mejores valorados de todos los tiempos'
        }
      ];

      const sections = wantedSlugs
        .map((spec) => {
          const found = rawChannels.find((c: any) => c?.slug === spec.slug);
          const items = (found?.content?.data || [])
            .map(mapPandramaTitleCard)
            .filter((x: PandramaItemSummary | null): x is PandramaItemSummary => Boolean(x));
          return {
            slug: spec.slug,
            title: spec.title,
            subtitle: spec.subtitle,
            items
          };
        })
        .filter((s) => s.items.length > 0);

      const payload = { updatedAt: new Date().toISOString(), sections };
      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudo cargar el catálogo de doramas en este momento.' });
    }
  });

  // 5. Pandrama Live Search
  app.get('/api/dramas/pandrama/search', limiter, async (req: Request, res: Response) => {
    const rawQ = sanitizeQuery(req.query.q);
    if (rawQ.length < 2) {
      res.status(400).json({ error: 'Escribe al menos 2 letras para buscar.' });
      return;
    }

    const cacheKey = `pandrama:search:${rawQ.toLowerCase()}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const upstream = await fetch(`https://pandrama.vip/search/${encodeURIComponent(rawQ)}`, {
        headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'es-419,es;q=0.9' },
        signal: AbortSignal.timeout(9000)
      });
      if (!upstream.ok) {
        res.status(502).json({ error: 'No se pudo buscar en Pandrama.' });
        return;
      }
      const html = await upstream.text();
      const bd = extractPandramaBootstrap(html);
      const rawResults =
        bd?.loaders?.searchPage?.results ||
        bd?.loaders?.searchAutocomplete?.results ||
        [];

      const items = rawResults
        .filter((r: any) => r?.model_type === 'title' && r?.slug)
        .map(mapPandramaTitleCard)
        .filter((x: PandramaItemSummary | null): x is PandramaItemSummary => Boolean(x));

      const payload = { query: rawQ, items };
      setCached(cacheKey, payload, 10 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Error al buscar doramas.' });
    }
  });

  // 6. Pandrama Title Details + Episode List
  app.get('/api/dramas/pandrama/title/:slug', limiter, async (req: Request, res: Response) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{1,120}$/.test(slug)) {
      res.status(400).json({ error: 'Identificador de dorama inválido.' });
      return;
    }

    const cacheKey = `pandrama:title:${slug}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      // Pandrama serves series under /drama/{slug} and movies under /pelicula/{slug}
      let html = '';
      let upstream = await fetch(`https://pandrama.vip/drama/${encodeURIComponent(slug)}`, {
        headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'es-419,es;q=0.9' },
        signal: AbortSignal.timeout(9000)
      });
      if (!upstream.ok) {
        upstream = await fetch(`https://pandrama.vip/pelicula/${encodeURIComponent(slug)}`, {
          headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'es-419,es;q=0.9' },
          signal: AbortSignal.timeout(9000)
        });
      }
      if (!upstream.ok) {
        res.status(404).json({ error: 'No se encontró la ficha de este dorama.' });
        return;
      }
      html = await upstream.text();
      const bd = extractPandramaBootstrap(html);
      const tp = bd?.loaders?.titlePage;
      const t = tp?.title;
      if (!t) {
        res.status(404).json({ error: 'Ficha no disponible.' });
        return;
      }

      const rawEpisodes = tp?.episodes?.data || [];
      const episodes = rawEpisodes
        .map((ep: any) => ({
          id: Number(ep?.id),
          season: Number(ep?.season_number || 1),
          episode: Number(ep?.episode_number || 1),
          name: String(ep?.name || `Episodio ${ep?.episode_number || 1}`),
          description: String(ep?.description || '').trim(),
          poster: typeof ep?.poster === 'string' && isSafeHttpsUrl(ep.poster) ? ep.poster : undefined,
          runtime: Number(ep?.runtime) || undefined,
          videoId: Number(ep?.primary_video?.id) || null
        }))
        .filter((ep: any) => ep.videoId && ep.videoId > 0);

      // For movies without episodes array, fall back to primary_video
      if (episodes.length === 0 && t?.primary_video?.id) {
        episodes.push({
          id: Number(t.id),
          season: 1,
          episode: 1,
          name: 'Película completa',
          description: String(t.description || '').trim(),
          poster: typeof t.backdrop === 'string' && isSafeHttpsUrl(t.backdrop) ? t.backdrop : undefined,
          runtime: Number(t.runtime) || undefined,
          videoId: Number(t.primary_video.id)
        });
      }

      const audioLangs: string[] = Array.isArray(tp?.audio_languages)
        ? tp.audio_languages.map((l: any) => getPandramaLangLabel(String(l)).label)
        : [];

      const payload = {
        summary: mapPandramaTitleCard(t),
        audioLanguages: [...new Set(audioLangs)],
        episodes
      };
      setCached(cacheKey, payload, 20 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudieron cargar los episodios de este dorama.' });
    }
  });

  // 7. Pandrama Episode Embed Server Resolver (Prioritizes OK.ru & VK, filters Referer-locked hosts)
  app.get('/api/dramas/pandrama/episode/:videoId', limiter, async (req: Request, res: Response) => {
    const videoId = String(req.params.videoId || '').trim();
    if (!/^\d{1,12}$/.test(videoId)) {
      res.status(400).json({ error: 'Identificador de episodio inválido.' });
      return;
    }

    const cacheKey = `pandrama:ep:${videoId}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const pageRes = await fetch(`https://pandrama.vip/ver/${encodeURIComponent(videoId)}`, {
        headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'es-419,es;q=0.9' },
        signal: AbortSignal.timeout(9000)
      });
      if (!pageRes.ok) {
        res.status(404).json({ error: 'Episodio no disponible.' });
        return;
      }

      const rawCookies = (pageRes.headers as any).getSetCookie?.() || [];
      const cookieHeader = Array.isArray(rawCookies)
        ? rawCookies.map((c: string) => c.split(';')[0]).join('; ')
        : '';

      const html = await pageRes.text();
      const bd = extractPandramaBootstrap(html);
      const csrf = String(bd?.csrf_token || '');
      const epPage = bd?.loaders?.episodePage;
      const allVideos: any[] = epPage?.episode?.videos || (epPage?.current_video ? [epPage.current_video] : []);

      // Prioritize non-rosado servers (OK.ru = iframe, VK = vaca, Server 2, tulipan, girasol)
      // because rosado (e.img-webp.com) returns 404 without Pandrama's Referer in browser iframes
      const rankedCandidates = [...allVideos]
        .filter((v) => v?.id && String(v?.name || '').toLowerCase() !== 'rosado')
        .sort((a, b) => {
          const score = (v: any) => {
            const n = String(v?.name || '').toLowerCase();
            const isLat = String(v?.language || '').toLowerCase() === 'es-419' ? -2 : 0;
            if (n === 'iframe') return 1 + isLat; // Usually OK.ru
            if (n === 'vaca') return 2 + isLat; // Usually VK
            if (n === 'server 2') return 4 + isLat;
            return 6 + isLat;
          };
          return score(a) - score(b);
        })
        .slice(0, 8);

      const resolvedSources: Array<{
        id: number;
        embedUrl: string;
        serverLabel: string;
        languageLabel: string;
        languageCode: string;
        isDub: boolean;
        clean: boolean;
        priority: number;
      }> = [];

      await Promise.all(
        rankedCandidates.map(async (v) => {
          try {
            const detailRes = await fetch(`https://pandrama.vip/api/v1/videos/${encodeURIComponent(String(v.id))}`, {
              headers: {
                'User-Agent': BROWSER_UA,
                Cookie: cookieHeader,
                'X-CSRF-TOKEN': csrf,
                Accept: 'application/json',
                Referer: `https://pandrama.vip/ver/${videoId}`
              },
              signal: AbortSignal.timeout(6000)
            });
            if (!detailRes.ok) return;
            const detailJson: any = await detailRes.json();
            const sealed = String(detailJson?.video?.sealed_src || '');
            if (!sealed.startsWith('/api/v1/videos/')) return;

            const srcRes = await fetch(`https://pandrama.vip${sealed}`, {
              headers: {
                'User-Agent': BROWSER_UA,
                Cookie: cookieHeader,
                'X-CSRF-TOKEN': csrf,
                Accept: 'application/json',
                Referer: `https://pandrama.vip/ver/${videoId}`
              },
              signal: AbortSignal.timeout(6000)
            });
            if (!srcRes.ok) return;
            const srcJson: any = await srcRes.json();
            const embedUrl = String(srcJson?.src || '').trim();
            if (!embedUrl || !isSafeHttpsUrl(embedUrl)) return;

            const host = new URL(embedUrl).hostname.toLowerCase();
            if (BLOCKED_PANDRAMA_HOSTS.has(host)) return;

            const langInfo = getPandramaLangLabel(v.language);
            const hostInfo = classifyEmbedHost(embedUrl, String(v.name || ''));

            resolvedSources.push({
              id: Number(v.id),
              embedUrl,
              serverLabel: hostInfo.serverLabel,
              languageLabel: langInfo.label,
              languageCode: langInfo.code,
              isDub: langInfo.isDub,
              clean: hostInfo.clean,
              priority: hostInfo.priority
            });
          } catch {
            // Skip unreachable individual mirror
          }
        })
      );

      // Sort: clean hosts (OK.ru, VK) first, Spanish Latino ahead of others within same tier
      resolvedSources.sort((a, b) => {
        if (a.clean !== b.clean) return a.clean ? -1 : 1;
        if (a.isDub !== b.isDub) return a.isDub ? -1 : 1;
        return a.priority - b.priority;
      });

      const payload = {
        videoId: Number(videoId),
        sources: resolvedSources
      };

      setCached(cacheKey, payload, 10 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudieron obtener los servidores de este episodio.' });
    }
  });

  // ============================================================================
  // VK VIDEO LIVE DATABASE (ANONYMOUS TOKEN — MEXICAN & TURKISH NOVELAS)
  // ============================================================================

  const VK_MOBILE_UA =
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  const VK_ANONYM_CLIENT_ID = '6287487';
  const VK_API_VERSION = '5.250';

  let vkTokenCache: { token: string; expiresAt: number } | null = null;

  async function getVkAnonymousToken(): Promise<string> {
    if (vkTokenCache && vkTokenCache.expiresAt > Date.now() + 60_000) {
      return vkTokenCache.token;
    }
    const res = await fetch('https://api.vkvideo.ru/method/auth.getAnonymToken', {
      method: 'POST',
      headers: {
        'User-Agent': VK_MOBILE_UA,
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://m.vkvideo.ru',
        Referer: 'https://m.vkvideo.ru/'
      },
      body: `client_id=${VK_ANONYM_CLIENT_ID}&v=${VK_API_VERSION}`,
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) throw new Error('No se pudo conectar con VK Video.');
    const json: any = await res.json();
    const token = String(json?.response?.token || '');
    const expiredAtSec = Number(json?.response?.expired_at || 0);
    if (!token) throw new Error('Token anónimo de VK no disponible.');
    vkTokenCache = {
      token,
      expiresAt: expiredAtSec > 0 ? expiredAtSec * 1000 : Date.now() + 12 * 60 * 60 * 1000
    };
    return token;
  }

  function formatVkDuration(seconds: number): string {
    const s = Math.max(0, Math.floor(seconds || 0));
    if (!s) return '';
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) {
      return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${m}:${String(rem).padStart(2, '0')}`;
  }

  function pickVkThumb(images: any[] | undefined): string {
    if (!Array.isArray(images) || images.length === 0) return '';
    // Prefer medium-HD thumbnail (~320-800px wide) for crisp fast mobile loading
    const safe = images.filter((i) => typeof i?.url === 'string' && isSafeHttpsUrl(i.url));
    if (safe.length === 0) return '';
    const ideal = safe.find((i) => (Number(i.width) || 0) >= 480 && (Number(i.width) || 0) <= 900);
    if (ideal) return ideal.url;
    const sorted = [...safe].sort((a, b) => (Number(b.width) || 0) - (Number(a.width) || 0));
    return sorted[0]?.url || '';
  }

  function isSafeVkEmbedUrl(raw: string): boolean {
    if (!isSafeHttpsUrl(raw)) return false;
    try {
      const host = new URL(raw).hostname.toLowerCase();
      return host === 'vkvideo.ru' || host.endsWith('.vkvideo.ru') || host === 'vk.com' || host.endsWith('.vk.com');
    } catch {
      return false;
    }
  }

  function buildVkOwnerNameMap(resp: any): Map<number, string> {
    const map = new Map<number, string>();
    for (const g of resp?.groups || []) {
      if (g?.id && g?.name) map.set(-Math.abs(Number(g.id)), String(g.name));
    }
    for (const p of resp?.profiles || []) {
      if (p?.id) {
        const full = `${p.first_name || ''} ${p.last_name || ''}`.trim();
        if (full) map.set(Number(p.id), full);
      }
    }
    return map;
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

  async function searchVkCatalog(
    query: string,
    onlyLong = true
  ): Promise<{ albums: VkAlbumSummary[]; videos: VkVideoSummary[] }> {
    const token = await getVkAnonymousToken();
    const res = await fetch('https://api.vkvideo.ru/method/catalog.getVideoSearch', {
      method: 'POST',
      headers: {
        'User-Agent': VK_MOBILE_UA,
        Origin: 'https://m.vkvideo.ru',
        Referer: 'https://m.vkvideo.ru/'
      },
      body: new URLSearchParams({
        q: query,
        need_blocks: '1',
        v: VK_API_VERSION,
        lang: 'es',
        access_token: token
      }),
      signal: AbortSignal.timeout(9000)
    });
    if (!res.ok) throw new Error('VK Video no respondió.');
    const json: any = await res.json();
    if (json?.error) {
      if (json.error.error_code === 5) vkTokenCache = null;
      throw new Error('Error temporal consultando VK Video.');
    }

    const resp = json?.response || {};
    const ownerNames = buildVkOwnerNameMap(resp);

    const albums: VkAlbumSummary[] = [];
    const seenAlb = new Set<string>();
    for (const a of resp?.albums || []) {
      const ownerId = Number(a?.owner_id);
      const albumId = Number(a?.id);
      const title = String(a?.title || '').trim();
      const count = Number(a?.count || 0);
      const k = `${ownerId}_${albumId}`;
      if (!Number.isFinite(ownerId) || !Number.isFinite(albumId) || !title || count < 2 || seenAlb.has(k)) {
        continue;
      }
      seenAlb.add(k);
      albums.push({
        ownerId,
        albumId,
        title,
        channel: ownerNames.get(ownerId) || 'Canal en VK Video',
        count,
        thumbnail: pickVkThumb(a?.image)
      });
    }

    const videos: VkVideoSummary[] = [];
    const seenVid = new Set<string>();
    for (const entry of resp?.catalog_videos || []) {
      const v = entry?.video || entry;
      if (!v || v.restriction) continue; // Skip region-blocked or restricted videos automatically!
      const ownerId = Number(v.owner_id);
      const videoId = Number(v.id);
      const title = String(v.title || '').trim();
      const durationSec = Number(v.duration || 0);
      const playerUrl = String(v.player || '').trim();
      const k = `${ownerId}_${videoId}`;
      if (
        !Number.isFinite(ownerId) ||
        !Number.isFinite(videoId) ||
        !title ||
        !isSafeVkEmbedUrl(playerUrl) ||
        seenVid.has(k)
      ) {
        continue;
      }
      if (onlyLong && durationSec < 900) continue; // >= 15 min full chapters
      seenVid.add(k);
      videos.push({
        key: k,
        ownerId,
        videoId,
        title,
        channel: ownerNames.get(ownerId) || 'VK Video',
        durationSec,
        duration: formatVkDuration(durationSec),
        thumbnail: pickVkThumb(v.image || v.first_frame),
        embedUrl: playerUrl,
        date: Number(v.date) || undefined
      });
    }

    return { albums, videos };
  }

  // 8. VK Video Live Home (Mexican + Turkish Novelas — Zero login, Zero YouTube ads)
  app.get('/api/dramas/vk/home', limiter, async (_req: Request, res: Response) => {
    const cacheKey = 'vk:home:v1';
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const [mxRecent, mxClassic, mxMore, trDubbed] = await Promise.all([
        searchVkCatalog('las hijas de la señora garcia capitulo', true),
        searchVkCatalog('la desalmada', true),
        searchVkCatalog('novela mexicana capitulo 1 español', true),
        searchVkCatalog('novela turca español latino capitulo', true)
      ]);

      const mergeAlbums = (lists: VkAlbumSummary[][]) => {
        const seen = new Set<string>();
        const out: VkAlbumSummary[] = [];
        for (const list of lists) {
          for (const a of list) {
            const k = `${a.ownerId}_${a.albumId}`;
            if (!seen.has(k)) {
              seen.add(k);
              out.push(a);
            }
          }
        }
        return out;
      };

      const mergeVideos = (lists: VkVideoSummary[][]) => {
        const seen = new Set<string>();
        const out: VkVideoSummary[] = [];
        for (const list of lists) {
          for (const v of list) {
            if (!seen.has(v.key)) {
              seen.add(v.key);
              out.push(v);
            }
          }
        }
        return out;
      };

      const payload = {
        updatedAt: new Date().toISOString(),
        mexicanAlbums: mergeAlbums([mxRecent.albums, mxClassic.albums, mxMore.albums]).slice(0, 14),
        turkishAlbums: trDubbed.albums.slice(0, 12),
        mexicanEpisodes: mergeVideos([mxRecent.videos, mxMore.videos, mxClassic.videos]).slice(0, 18),
        turkishEpisodes: trDubbed.videos.slice(0, 16)
      };

      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudo cargar el catálogo de VK Video en este momento.' });
    }
  });

  // 9. VK Video Live Search (Playlists + Full Episodes)
  app.get('/api/dramas/vk/search', limiter, async (req: Request, res: Response) => {
    const rawQ = sanitizeQuery(req.query.q);
    if (rawQ.length < 2) {
      res.status(400).json({ error: 'Escribe al menos 2 letras para buscar.' });
      return;
    }
    const onlyLong = req.query.onlyLong !== '0';

    const cacheKey = `vk:search:${onlyLong ? '1' : '0'}:${rawQ.toLowerCase()}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const result = await searchVkCatalog(rawQ, onlyLong);
      const payload = {
        query: rawQ,
        albums: result.albums.slice(0, 16),
        videos: result.videos.slice(0, 24)
      };
      setCached(cacheKey, payload, 10 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudo buscar en VK Video. Intenta de nuevo.' });
    }
  });

  // 10. VK Video Album (Playlist) Chapters Loader — loads ALL pages (up to 400 caps) ordered Cap 1 -> Final
  app.get('/api/dramas/vk/album/:ownerId/:albumId', limiter, async (req: Request, res: Response) => {
    const ownerId = String(req.params.ownerId || '').trim();
    const albumId = String(req.params.albumId || '').trim();

    if (!/^-?\d{1,15}$/.test(ownerId) || !/^\d{1,15}$/.test(albumId)) {
      res.status(400).json({ error: 'Identificador de lista VK inválido.' });
      return;
    }

    const cacheKey = `vk:album:v2:${ownerId}:${albumId}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const fetchVkAlbumPage = async (token: string, offset: number): Promise<any> => {
      const apiRes = await fetch('https://api.vkvideo.ru/method/video.get', {
        method: 'POST',
        headers: {
          'User-Agent': VK_MOBILE_UA,
          Origin: 'https://m.vkvideo.ru',
          Referer: 'https://m.vkvideo.ru/'
        },
        body: new URLSearchParams({
          owner_id: ownerId,
          album_id: albumId,
          count: '100',
          offset: String(offset),
          extended: '1',
          v: VK_API_VERSION,
          lang: 'es',
          access_token: token
        }),
        signal: AbortSignal.timeout(9000)
      });
      if (!apiRes.ok) throw new Error('Error al cargar lista VK');
      return apiRes.json();
    };

    try {
      const token = await getVkAnonymousToken();
      const firstJson = await fetchVkAlbumPage(token, 0);
      if (firstJson?.error) {
        if (firstJson.error.error_code === 5) vkTokenCache = null;
        res.status(404).json({ error: 'Esta lista de VK es privada o no está disponible.' });
        return;
      }

      const firstResp = firstJson?.response || {};
      const reportedCount = Number(firstResp.count || 0);
      const maxToFetch = Math.min(400, reportedCount > 0 ? reportedCount : 100);

      const extraOffsets: number[] = [];
      for (let off = 100; off < maxToFetch; off += 100) {
        extraOffsets.push(off);
      }

      const extraJsons = extraOffsets.length
        ? await Promise.all(
            extraOffsets.map((off) => fetchVkAlbumPage(token, off).catch(() => null))
          )
        : [];

      const allResponses = [firstResp, ...extraJsons.map((j) => j?.response).filter(Boolean)];
      const ownerNames = new Map<number, string>();
      const seenKeys = new Set<string>();
      const episodes: VkVideoSummary[] = [];

      for (const resp of allResponses) {
        const pageOwners = buildVkOwnerNameMap(resp);
        for (const [k, v] of pageOwners.entries()) {
          ownerNames.set(k, v);
        }
      }

      for (const resp of allResponses) {
        const rawItems = Array.isArray(resp.items) ? resp.items : [];
        for (const v of rawItems) {
          if (!v || v.restriction) continue;
          const oid = Number(v.owner_id);
          const vid = Number(v.id);
          const playerUrl = String(v.player || '').trim();
          const title = String(v.title || '').trim();
          if (!Number.isFinite(oid) || !Number.isFinite(vid) || !title || !isSafeVkEmbedUrl(playerUrl)) {
            continue;
          }
          const epKey = `${oid}_${vid}`;
          if (seenKeys.has(epKey)) continue;
          seenKeys.add(epKey);
          episodes.push({
            key: epKey,
            ownerId: oid,
            videoId: vid,
            title,
            channel: ownerNames.get(oid) || 'VK Video',
            durationSec: Number(v.duration || 0),
            duration: formatVkDuration(Number(v.duration || 0)),
            thumbnail: pickVkThumb(v.image || v.first_frame),
            embedUrl: playerUrl,
            date: Number(v.date) || undefined
          });
        }
      }

      // VK playlists return newest chapter first (e.g., Cap 156 -> Cap 1).
      // Detect descending chapter numbers (or upload timestamps) and flip so Chapter 1 is ALWAYS first!
      const extractEpNum = (t: string): number | null => {
        const cleaned = t.replace(/\b(?:19\d\d|20[0-3]\d)\b/g, ' ');
        const mExplicit =
          cleaned.match(/(?:cap[ií]tulo|cap\.?|ep\.?|episodio|#)\s*0*(\d{1,4})/i) ||
          cleaned.match(/\b0*(\d{1,4})\s*(?:cap[ií]tulo|cap\.?|final|fin)\b/i) ||
          cleaned.match(/[a-záéíóúñ]0*(\d{1,3})\b/i) ||
          cleaned.match(/\b0*(\d{1,3})\b/);
        return mExplicit ? Number(mExplicit[1]) : null;
      };

      if (episodes.length >= 2) {
        let firstN: number | null = null;
        for (let i = 0; i < Math.min(5, episodes.length); i++) {
          const n = extractEpNum(episodes[i].title);
          if (n !== null) {
            firstN = n;
            break;
          }
        }
        let lastN: number | null = null;
        for (let i = episodes.length - 1; i >= Math.max(0, episodes.length - 5); i--) {
          const n = extractEpNum(episodes[i].title);
          if (n !== null) {
            lastN = n;
            break;
          }
        }

        if (firstN !== null && lastN !== null) {
          if (firstN > lastN) {
            episodes.reverse();
          }
        } else {
          const firstDate = episodes[0]?.date;
          const lastDate = episodes[episodes.length - 1]?.date;
          if (firstDate && lastDate && firstDate > lastDate) {
            episodes.reverse();
          }
        }
      }

      const payload = {
        ownerId: Number(ownerId),
        albumId: Number(albumId),
        totalCount: Number(reportedCount || episodes.length),
        episodes
      };
      setCached(cacheKey, payload, 20 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudieron cargar los capítulos de esta lista de VK.' });
    }
  });

  // ============================================================================
  // IMDb OFFICIAL NOVELAS CATALOG (MEXICAN, TURKISH & LATIN — ZERO API KEYS)
  // ============================================================================

  const IMDB_GQL_HEADERS: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-imdb-client-name': 'imdb-web-next-localized',
    'x-imdb-user-language': 'es-MX',
    'x-imdb-user-country': 'MX',
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
  };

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

  function resizeImdbPoster(rawUrl: string): string {
    if (!rawUrl || !isSafeHttpsUrl(rawUrl)) return '';
    // Resize full-res Amazon/IMDb posters to crisp 360px portrait for fast mobile/TV grids
    if (/m\.media-amazon\.com\/images\/M\//i.test(rawUrl) && /\._V1_\.(jpg|jpeg|png)$/i.test(rawUrl)) {
      return rawUrl.replace(/\._V1_\.(jpg|jpeg|png)$/i, '._V1_UX360_.$1');
    }
    return rawUrl;
  }

  function mapImdbCountryLabel(code: string): string {
    switch (code.toUpperCase()) {
      case 'MX':
        return 'México';
      case 'TR':
        return 'Turquía';
      case 'CO':
        return 'Colombia';
      case 'AR':
        return 'Argentina';
      case 'BR':
        return 'Brasil';
      case 'ES':
        return 'España';
      case 'VE':
        return 'Venezuela';
      case 'CL':
        return 'Chile';
      case 'PE':
        return 'Perú';
      case 'US':
        return 'EE.UU. / Telemundo';
      default:
        return 'Internacional';
    }
  }

  const IMDB_SEARCH_GQL = `
    query (
      $countries: [String!]
      $keywords: [String!]
      $genres: [String!]
      $excludeGenres: [String!]
      $term: String
      $startDate: Date
      $endDate: Date
      $minVotes: Int
      $sortBy: AdvancedTitleSearchSortBy!
      $sortOrder: SortOrder!
      $first: Int!
    ) {
      advancedTitleSearch(
        first: $first
        constraints: {
          titleTypeConstraint: { anyTitleTypeIds: ["tvSeries", "tvMiniSeries"] }
          originCountryConstraint: { anyCountries: $countries }
          keywordConstraint: { anyKeywords: $keywords }
          genreConstraint: { allGenreIds: $genres, excludeGenreIds: $excludeGenres }
          titleTextConstraint: { searchTerm: $term }
          releaseDateConstraint: { releaseDateRange: { start: $startDate, end: $endDate } }
          userRatingsConstraint: { ratingsCountRange: { min: $minVotes } }
        }
        sort: { sortBy: $sortBy, sortOrder: $sortOrder }
      ) {
        edges {
          node {
            title {
              id
              titleText { text }
              originalTitleText { text }
              releaseYear { year endYear }
              ratingsSummary { aggregateRating voteCount }
              primaryImage { url }
              plot { plotText { plainText } }
              countriesOfOrigin { countries { id text } }
              titleGenres { genres { genre { text } } }
            }
          }
        }
      }
    }
  `;

  async function queryImdbNovelas(params: {
    countries?: string[];
    keywords?: string[];
    genres?: string[];
    excludeGenres?: string[];
    term?: string;
    startDate?: string;
    endDate?: string;
    minVotes?: number;
    sortBy?: 'POPULARITY' | 'USER_RATING' | 'RELEASE_DATE';
    sortOrder?: 'ASC' | 'DESC';
    first?: number;
    fallbackCountry?: string;
  }): Promise<ImdbNovelaItem[]> {
    const variables: Record<string, unknown> = {
      sortBy: params.sortBy || 'POPULARITY',
      sortOrder: params.sortOrder || 'ASC',
      first: params.first || 18
    };
    if (params.countries?.length) variables.countries = params.countries;
    if (params.keywords?.length) variables.keywords = params.keywords;
    if (params.genres?.length) variables.genres = params.genres;
    if (params.excludeGenres?.length) variables.excludeGenres = params.excludeGenres;
    if (params.term) variables.term = params.term;
    if (params.startDate) variables.startDate = params.startDate;
    if (params.endDate) variables.endDate = params.endDate;
    if (typeof params.minVotes === 'number') variables.minVotes = params.minVotes;

    const res = await fetch('https://api.graphql.imdb.com/', {
      method: 'POST',
      headers: IMDB_GQL_HEADERS,
      body: JSON.stringify({ query: IMDB_SEARCH_GQL, variables }),
      signal: AbortSignal.timeout(9000)
    });
    if (!res.ok) return [];
    const json: any = await res.json();
    const edges: any[] = json?.data?.advancedTitleSearch?.edges || [];

    const items: ImdbNovelaItem[] = [];
    const seen = new Set<string>();
    for (const edge of edges) {
      const t = edge?.node?.title;
      const imdbId = String(t?.id || '').trim();
      const title = String(t?.titleText?.text || '').trim();
      const poster = resizeImdbPoster(String(t?.primaryImage?.url || ''));
      if (!/^tt\d{5,10}$/.test(imdbId) || !title || !poster || seen.has(imdbId)) continue;
      seen.add(imdbId);

      const originalTitle = String(t?.originalTitleText?.text || title).trim();
      const yearNum = Number(t?.releaseYear?.year || 0);
      const endYearNum = Number(t?.releaseYear?.endYear || 0);
      const ratingNum = Number(t?.ratingsSummary?.aggregateRating || 0);
      const votes = Number(t?.ratingsSummary?.voteCount || 0);
      const rawCountry = String(t?.countriesOfOrigin?.countries?.[0]?.id || params.fallbackCountry || '').toUpperCase();
      const genres: string[] = (t?.titleGenres?.genres || [])
        .map((g: any) => String(g?.genre?.text || '').trim())
        .filter(Boolean)
        .slice(0, 3);
      const synopsis = String(t?.plot?.plotText?.plainText || '').trim();

      items.push({
        imdbId,
        title,
        originalTitle,
        year: yearNum > 1950 ? String(yearNum) : '',
        endYear: endYearNum > 1950 && endYearNum !== yearNum ? String(endYearNum) : undefined,
        rating: ratingNum > 0 ? ratingNum.toFixed(1) : '',
        votes,
        poster,
        countryCode: rawCountry || 'INT',
        countryLabel: mapImdbCountryLabel(rawCountry),
        genres,
        synopsis
      });
    }
    return items;
  }

  // 11. IMDb Official Novelas Home Catalog (Mexican, Turkish & Latin rows with HD posters)
  app.get('/api/dramas/imdb/home', limiter, async (_req: Request, res: Response) => {
    const cacheKey = 'imdb:novelas:home:v1';
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const [mxRecent, mxClassics, trPopular, trRecent, latamPopular] = await Promise.all([
        queryImdbNovelas({
          countries: ['MX'],
          keywords: ['telenovela'],
          startDate: '2021-01-01',
          endDate: '2026-12-31',
          minVotes: 15,
          sortBy: 'POPULARITY',
          sortOrder: 'ASC',
          first: 18,
          fallbackCountry: 'MX'
        }),
        queryImdbNovelas({
          countries: ['MX'],
          keywords: ['telenovela'],
          startDate: '1985-01-01',
          endDate: '2020-12-31',
          minVotes: 180,
          sortBy: 'POPULARITY',
          sortOrder: 'ASC',
          first: 18,
          fallbackCountry: 'MX'
        }),
        queryImdbNovelas({
          countries: ['TR'],
          genres: ['Drama', 'Romance'],
          excludeGenres: ['Comedy', 'Documentary', 'Animation', 'Reality-TV'],
          startDate: '2010-01-01',
          endDate: '2024-12-31',
          minVotes: 1200,
          sortBy: 'POPULARITY',
          sortOrder: 'ASC',
          first: 18,
          fallbackCountry: 'TR'
        }),
        queryImdbNovelas({
          countries: ['TR'],
          genres: ['Drama', 'Romance'],
          excludeGenres: ['Comedy', 'Documentary', 'Animation', 'Reality-TV'],
          startDate: '2023-01-01',
          endDate: '2026-12-31',
          minVotes: 80,
          sortBy: 'POPULARITY',
          sortOrder: 'ASC',
          first: 18,
          fallbackCountry: 'TR'
        }),
        queryImdbNovelas({
          countries: ['CO', 'AR', 'VE', 'BR'],
          keywords: ['telenovela'],
          minVotes: 120,
          sortBy: 'POPULARITY',
          sortOrder: 'ASC',
          first: 18,
          fallbackCountry: 'CO'
        })
      ]);

      // Deduplicate across Turkish rows so the same novela doesn't repeat in both rows
      const seenTr = new Set(trPopular.map((i) => i.imdbId));
      const trRecentUnique = trRecent.filter((i) => !seenTr.has(i.imdbId));

      const sections = [
        {
          id: 'mx-recent',
          region: 'mx' as const,
          title: 'Novelas Mexicanas Recientes',
          subtitle: 'Estrenos y éxitos recientes de México en IMDb',
          items: mxRecent.slice(0, 16)
        },
        {
          id: 'tr-popular',
          region: 'tr' as const,
          title: 'Novelas Turcas Más Populares',
          subtitle: 'Dramas románticos turcos mejor valorados',
          items: trPopular.slice(0, 16)
        },
        {
          id: 'mx-classics',
          region: 'mx' as const,
          title: 'Clásicos Inolvidables de México',
          subtitle: 'Las grandes telenovelas mexicanas de siempre',
          items: mxClassics.slice(0, 16)
        },
        {
          id: 'tr-recent',
          region: 'tr' as const,
          title: 'Novelas Turcas Recientes',
          subtitle: 'Nuevas producciones dramáticas de Turquía',
          items: trRecentUnique.slice(0, 16)
        },
        {
          id: 'latam-popular',
          region: 'latam' as const,
          title: 'Novelas Colombianas y Latinas',
          subtitle: 'Éxitos de Colombia, Argentina, Brasil y más',
          items: latamPopular.slice(0, 16)
        }
      ].filter((s) => s.items.length > 0);

      const payload = {
        updatedAt: new Date().toISOString(),
        sections
      };
      setCached(cacheKey, payload, 30 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudo cargar el catálogo oficial de novelas de IMDb.' });
    }
  });

  // 12. IMDb Official Novelas Search (Only real TV series / telenovelas with clean metadata)
  app.get('/api/dramas/imdb/search', limiter, async (req: Request, res: Response) => {
    const rawQ = sanitizeQuery(req.query.q);
    if (rawQ.length < 2) {
      res.status(400).json({ error: 'Escribe al menos 2 letras para buscar.' });
      return;
    }

    const cacheKey = `imdb:novelas:search:${rawQ.toLowerCase()}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const novelaCountries = ['MX', 'TR', 'CO', 'AR', 'BR', 'ES', 'VE', 'CL', 'PE', 'US'];
      let items = await queryImdbNovelas({
        term: rawQ,
        countries: novelaCountries,
        excludeGenres: ['Animation', 'Documentary', 'Game-Show', 'Reality-TV', 'Talk-Show'],
        sortBy: 'POPULARITY',
        sortOrder: 'ASC',
        first: 20
      });

      // Fallback without country constraint if user searches a specific Spanish title mapped globally
      if (items.length === 0) {
        items = await queryImdbNovelas({
          term: rawQ,
          excludeGenres: ['Animation', 'Documentary', 'Game-Show', 'Reality-TV', 'Talk-Show'],
          sortBy: 'POPULARITY',
          sortOrder: 'ASC',
          first: 12
        });
      }

      const payload = { query: rawQ, items };
      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudo buscar en el catálogo de IMDb.' });
    }
  });

  // 13. Smart Spanish VK Matcher for a specific IMDb Novela
  // Searches VK Video with strict relevance + Spanish language filtering.
  // If nothing truly matches in Spanish, returns available: false ("No disponible por ahora").
  const SPANISH_STOPWORDS = new Set([
    'la', 'el', 'los', 'las', 'de', 'del', 'en', 'y', 'e', 'o', 'a', 'al', 'un', 'una', 'unos', 'unas',
    'no', 'se', 'su', 'sus', 'por', 'para', 'con', 'sin', 'mi', 'tu', 'te', 'me', 'le', 'lo', 'que', 'es'
  ]);

  function normalizeTextForMatch(raw: string): string {
    return raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractCoreTokens(raw: string): string[] {
    const norm = normalizeTextForMatch(raw);
    const words = norm.split(' ').filter((w) => w.length >= 2);
    const filtered = words.filter((w) => !SPANISH_STOPWORDS.has(w));
    return filtered.length > 0 ? filtered : words;
  }

  function hasNonLatinScript(text: string): boolean {
    // Reject Cyrillic (Russian), Arabic, CJK, Korean, Thai, Greek — keeps Spanish/Latin results clean
    return /[\u0400-\u04FF\u0600-\u06FF\u4E00-\u9FFF\uAC00-\uD7AF\u0E00-\u0E7F\u0370-\u03FF]/.test(text);
  }

  function isForeignDubOrRawClip(title: string, channel: string): boolean {
    const combined = `${title} ${channel}`;
    // Reject Portuguese dubs/subs, Russian TV dubs (RTVi / озвучка / дубляж), and raw untitled Turkish clips
    if (
      /\b(dublad[ao]s?|pt[\s-]?br|portugu[eê]s|legendad[ao]s?|estreia|novela\s+mexicana\s+dublada|novela\s+turca\s+dublada|capitulo\s+\d+\s+dublad|rtvi|озвучк|дубляж|на\s+русском|sahneler|fragman|b[oö]l[uü]m)\b/i.test(
        combined
      )
    ) {
      return true;
    }
    // Reject Turkish fan channels when no Spanish indicator is present
    const hasTurkishChannelHint = /\b(dizi|t[uü]rk[cç]e|benim\s+d[uü]nyam|resmi|kanal)\b/i.test(channel);
    const hasSpanishHint = /\b(español|espanol|latino|capitulo|cap[ií]tulo|doblada\s+al\s+esp|castellano)\b/i.test(
      combined
    );
    if (hasTurkishChannelHint && !hasSpanishHint) return true;
    return false;
  }

  function detectMayHaveForeignSubs(title: string, channel: string): boolean {
    // Foreign uploaders (Russian Cyrillic channels, Romanian "Seriale Mexicane", Polish/Hungarian/French fansubbers)
    // often keep the original Spanish audio but burn subtitles in their language onto the video.
    if (hasNonLatinScript(channel)) return true;
    const combined = `${title} ${channel}`;
    if (
      /\b(seriale\s+mexicane|subtitrat|romana|român[aă]|napisy|lektor|felirat|vostfr|sub\s*rus|rus\s*sub|subs?\s*en\s*ruso|\(complet\))\b/i.test(
        combined
      )
    ) {
      return true;
    }
    return false;
  }

  function scoreVkMatch(
    candidateTitle: string,
    candidateChannel: string,
    targetTitle: string,
    targetOriginalTitle: string
  ): { score: number; mayHaveForeignSubs: boolean } {
    if (!candidateTitle) return { score: -1, mayHaveForeignSubs: false };
    // Hard reject non-Latin scripts in title and explicit foreign dubs / raw clips
    if (hasNonLatinScript(candidateTitle)) return { score: -1, mayHaveForeignSubs: false };
    if (isForeignDubOrRawClip(candidateTitle, candidateChannel)) {
      return { score: -1, mayHaveForeignSubs: false };
    }

    const mayHaveForeignSubs = detectMayHaveForeignSubs(candidateTitle, candidateChannel);

    const candNorm = normalizeTextForMatch(candidateTitle);
    const targetNorm = normalizeTextForMatch(targetTitle);
    const origNorm = normalizeTextForMatch(targetOriginalTitle);

    const candWords = new Set(candNorm.split(' ').filter(Boolean));
    const coreTarget = extractCoreTokens(targetTitle);
    const coreOrig = origNorm && origNorm !== targetNorm ? extractCoreTokens(targetOriginalTitle) : [];

    const calcOverlap = (tokens: string[]): { ratio: number; matched: number } => {
      if (tokens.length === 0) return { ratio: 0, matched: 0 };
      let matched = 0;
      for (const tok of tokens) {
        if (candWords.has(tok) || (tok.length >= 4 && candNorm.includes(tok))) {
          matched++;
        }
      }
      return { ratio: matched / tokens.length, matched };
    };

    const targetOv = calcOverlap(coreTarget);
    const origOv = calcOverlap(coreOrig);

    let score = 0;
    const exactTargetPhrase = targetNorm.length >= 4 && candNorm.includes(targetNorm);
    const exactOrigPhrase = origNorm.length >= 4 && origNorm !== targetNorm && candNorm.includes(origNorm);

    const candStripped = candNorm
      .replace(/\b(19\d\d|20[0-3]\d|hd|full|completa|espanol|latino|novela|telenovela|capitulos|serie)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (exactTargetPhrase) {
      score += 100;
      // Strong bonus when the playlist title is an exact match (e.g. "RUBI" beats "Rubí rebelde 1989")
      if (candNorm === targetNorm || candStripped === targetNorm) {
        score += 32;
      }
    } else if (coreTarget.length === 1) {
      if (!candWords.has(coreTarget[0])) return { score: -1, mayHaveForeignSubs };
      score += 65;
    } else if (targetOv.ratio >= 0.75) {
      score += 80 * targetOv.ratio;
    } else if (targetOv.matched >= 2 && targetOv.ratio >= 0.55) {
      score += 60 * targetOv.ratio;
    } else if (exactOrigPhrase) {
      const hasSpanishSignal = /\b(espanol|español|latino|capitulo|cap\.?|sub\s*esp|doblada\s+al\s+esp|completa|novela)\b/i.test(
        `${candidateTitle} ${candidateChannel}`
      );
      if (!hasSpanishSignal) return { score: -1, mayHaveForeignSubs };
      score += 75;
    } else if (coreOrig.length >= 2 && origOv.ratio >= 0.75) {
      const hasSpanishSignal = /\b(espanol|español|latino|capitulo|cap\.?|sub\s*esp|completa)\b/i.test(
        `${candidateTitle} ${candidateChannel}`
      );
      if (!hasSpanishSignal) return { score: -1, mayHaveForeignSubs };
      score += 55;
    } else {
      return { score: -1, mayHaveForeignSubs };
    }

    // Bonus for explicit Spanish / chapter / novela markers (kept modest so completeness always wins)
    if (/\b(español|espanol|latino|castellano)\b/i.test(`${candidateTitle} ${candidateChannel}`)) {
      score += 8;
    }
    if (/\b(cap[ií]tulo|cap\.?|ep\.?|episodio|novela|telenovela|completa|full\s*hd)\b/i.test(candidateTitle)) {
      score += 10;
    }

    // Penalize foreign-sub channels so clean Spanish sources always rank first
    if (mayHaveForeignSubs) {
      score -= 25;
    }

    // Slight penalty for Portuguese leading article mismatch (e.g., "A Desalmada" vs "La Desalmada")
    if (targetNorm.startsWith('la ') && candNorm.startsWith('a ')) {
      score -= 25;
    }

    // Reject trailers / clips / music / news snippets
    if (
      /\b(trailer|tr[aá]iler|avance|promo|teaser|resumen|entrevista|behind|soundtrack|cancion|canci[oó]n|musica|m[uú]sica|intro|opening)\b/i.test(
        candidateTitle
      )
    ) {
      score -= 55;
    }

    return { score, mayHaveForeignSubs };
  }

  app.get('/api/dramas/vk/match', limiter, async (req: Request, res: Response) => {
    const title = sanitizeQuery(req.query.title);
    const originalTitle = sanitizeQuery(req.query.originalTitle);
    const country = sanitizeQuery(req.query.country).toUpperCase();

    if (title.length < 2) {
      res.status(400).json({ error: 'Título de novela inválido.' });
      return;
    }

    const bypassCache = req.query.fresh === '1';
    const cacheKey = `vk:match:v4:${title.toLowerCase()}|${originalTitle.toLowerCase()}|${country}`;
    if (!bypassCache) {
      const cached = getCached<any>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    try {
      const isTurkish = country === 'TR';
      const plainTitle = normalizeTextForMatch(title);
      const primaryQuery = title;
      const secondaryQuery = isTurkish
        ? `${plainTitle} espanol capitulo`
        : `${plainTitle} capitulo`;

      const queries = [searchVkCatalog(primaryQuery, true).catch(() => ({ albums: [], videos: [] }))];
      if (secondaryQuery !== primaryQuery.toLowerCase()) {
        queries.push(searchVkCatalog(secondaryQuery, true).catch(() => ({ albums: [], videos: [] })));
      }
      if (plainTitle && plainTitle !== title.toLowerCase()) {
        queries.push(searchVkCatalog(plainTitle, true).catch(() => ({ albums: [], videos: [] })));
      }

      const results = await Promise.all(queries);

      // Focus exclusively on real complete playlists (at least 8 chapters) — never scattered single episodes.
      // Rank clean Spanish channels first, then exact complete playlists with highest chapter coverage.
      const seenAlb = new Set<string>();
      const scoredAlbums: Array<{ item: VkAlbumSummary; score: number; foreignSubs: boolean }> = [];
      for (const r of results) {
        for (const a of r.albums) {
          if (a.count < 8) continue;
          const k = `${a.ownerId}_${a.albumId}`;
          if (seenAlb.has(k)) continue;
          seenAlb.add(k);
          const { score, mayHaveForeignSubs } = scoreVkMatch(a.title, a.channel, title, originalTitle);
          if (score >= 40) {
            const sizeBoost =
              Math.min(55, Math.round(Math.log2(Math.max(2, a.count)) * 8)) + (a.count >= 30 ? 20 : 0);
            scoredAlbums.push({
              item: { ...a, mayHaveForeignSubs },
              score: score + sizeBoost,
              foreignSubs: mayHaveForeignSubs
            });
          }
        }
      }
      scoredAlbums.sort((a, b) => {
        if (a.foreignSubs !== b.foreignSubs) return a.foreignSubs ? 1 : -1;
        return b.score - a.score || b.item.count - a.item.count;
      });

      const albums = scoredAlbums.slice(0, 10).map((x) => x.item);

      const payload = {
        queryTitle: title,
        available: albums.length > 0,
        albums,
        videos: [] as VkVideoSummary[]
      };

      setCached(cacheKey, payload, 15 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'No se pudo consultar disponibilidad en VK Video.' });
    }
  });
}


