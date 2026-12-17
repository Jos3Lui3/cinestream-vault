import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import dns from 'dns';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import zlib from 'zlib';
import { registerTraktRoutes } from './server/traktOAuth.ts';
import { registerMediaExtrasRoutes } from './server/mediaExtrasRouter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'vault-store.json');

// Verified official IMDb CDN poster overrides for titles whose upstream metahub.space image is mismatched
const VERIFIED_POSTER_OVERRIDES: Record<string, string> = {
  tt0185906:
    'https://m.media-amazon.com/images/M/MV5BYjdlNGJlYjQtMDU2Mi00ZjA1LWEwYzgtYzlmNDM5MmE1ZGUwXkEyXkFqcGc@._V1_UX600_.jpg'
};
const resolveSafePosterUrl = (imdbId: string, preferred?: string | null): string => {
  const clean = (imdbId || '').trim().toLowerCase();
  if (VERIFIED_POSTER_OVERRIDES[clean]) {
    return VERIFIED_POSTER_OVERRIDES[clean];
  }
  if (preferred && /^https?:\/\//i.test(preferred)) {
    return preferred;
  }
  return `https://images.metahub.space/poster/medium/${clean}/img`;
};

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build'
    }
  }
});

export type AdShieldMode = 'firefox_native' | 'proxy' | 'strict';

export interface DomainMirror {
  domain: string;
  urlTemplateMovie: string;
  urlTemplateSeries: string;
  status: 'online' | 'degraded' | 'offline' | 'untested';
  latencyMs: number | null;
  lastCheckedAt: string;
  isPrimary: boolean;
  notes: string;
}

export interface WatchProgressEntry {
  imdbId: string;
  title: string;
  type: 'movie' | 'series';
  season?: number;
  episode?: number;
  episodeTitle?: string;
  progressPercent: number;
  elapsedSeconds: number;
  durationSeconds: number;
  updatedAt: string;
  deviceLabel: string;
  posterUrl?: string;
  year?: string;
  imdbRating?: string;
}

export interface CustomList {
  id: string;
  name: string;
  description: string;
  iconName: string;
  itemIds: string[];
  updatedAt: string;
}

export interface TvCastQueueItem {
  imdbId: string;
  title: string;
  type: 'movie' | 'series';
  season?: number;
  episode?: number;
  posterUrl?: string;
  year?: string;
  imdbRating?: string;
  sentFromDevice: string;
  sentAt: string;
}

export interface UserVaultAccount {
  accountKey: string;
  displayName: string;
  pinCode: string;
  pairingCode: string;
  activeDomain: string;
  autoSwitchDomain: boolean;
  adShieldLevel: AdShieldMode;
  watchProgress: Record<string, WatchProgressEntry>;
  watchedEpisodes?: Record<string, string[]>;
  tvCastQueue?: TvCastQueueItem | null;
  customLists: CustomList[];
  customMediaCache: Record<string, unknown>;
  devices: Array<{
    id: string;
    name: string;
    platform: 'Fire Stick TV' | 'Android' | 'Web Desktop';
    lastSyncAt: string;
  }>;
  updatedAt: string;
}

export interface BlindEncryptedVault {
  vaultId: string;
  authSalt: string;
  authHash: string;
  pairingCode: string;
  salt: string;
  iv: string;
  ciphertext: string;
  version: number;
  updatedAt: string;
}

interface ServerStore {
  mirrors: DomainMirror[];
  activeDomain: string;
  autoUpdateEnabled: boolean;
  lastGlobalProbeAt: string;
  accounts: Record<string, UserVaultAccount>;
  encryptedVaults?: Record<string, BlindEncryptedVault>;
}

const DEFAULT_MIRRORS: DomainMirror[] = [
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
];

function createDefaultAccount(
  accountKey = 'personal-cinema',
  displayName = 'Mi Cine Personal',
  pinCode = '1234'
): UserVaultAccount {
  return {
    accountKey,
    displayName,
    pinCode,
    pairingCode: '749204',
    activeDomain: 'vidsrc.sh',
    autoSwitchDomain: true,
    adShieldLevel: 'firefox_native',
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
}

let memoryStore: ServerStore = {
  mirrors: DEFAULT_MIRRORS,
  activeDomain: 'vidsrc.sh',
  autoUpdateEnabled: true,
  lastGlobalProbeAt: new Date().toISOString(),
  accounts: {
    'personal-cinema': createDefaultAccount()
  }
};

function loadStore(): ServerStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as ServerStore;
      if (parsed && parsed.mirrors && parsed.accounts) {
        // Migrate legacy strict mode default to firefox_native so VidSrc never shows sandbox warning
        for (const acc of Object.values(parsed.accounts)) {
          if ((acc.adShieldLevel as string) === 'balanced') {
            acc.adShieldLevel = 'firefox_native';
          }
        }
        memoryStore = parsed;
        return memoryStore;
      }
    }
    saveStore(memoryStore);
  } catch {
    // Fallback to in-memory store
  }
  return memoryStore;
}

function saveStore(store: ServerStore): void {
  memoryStore = store;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Ignore write error in read-only filesystem
  }
}

interface OfficialDirectoryResult {
  live: string[];
  retired: string[];
  fetchedAt: number;
}

const OFFICIAL_DIRECTORY_URL = 'https://vidsrc-domains.me/';
const OFFICIAL_DIRECTORY_TTL_MS = 30 * 60 * 1000;
const LEGACY_RETIRED_DOMAINS = new Set([
  'vidsrc.xyz',
  'vidsrc.me',
  'vidsrc.to',
  'vidsrc.in',
  'vidsrc.net',
  'vidsrc.pm',
  'vidsrc.vc',
  'vidsrc.mn'
]);
let officialDirectoryCache: OfficialDirectoryResult | null = null;

async function fetchOfficialVidsrcDirectory(
  forceRefresh = false
): Promise<OfficialDirectoryResult | null> {
  if (
    !forceRefresh &&
    officialDirectoryCache &&
    Date.now() - officialDirectoryCache.fetchedAt < OFFICIAL_DIRECTORY_TTL_MS
  ) {
    return officialDirectoryCache;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(OFFICIAL_DIRECTORY_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
        Accept: 'text/html,application/xhtml+xml'
      }
    });
    clearTimeout(timeout);
    if (!response.ok) return officialDirectoryCache;

    const html = await response.text();
    const live: string[] = [];
    const retired: string[] = [];
    const rowRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let match: RegExpExecArray | null;

    while ((match = rowRegex.exec(html)) !== null) {
      const rowHtml = match[1];
      const domainMatch = rowHtml.match(
        /<(?:a|span)\b[^>]*class="[^"]*\bdomain\b[^"]*"[^>]*>\s*([a-z0-9.-]+\.[a-z]{2,})\s*<\/(?:a|span)>/i
      );
      const badgeMatch = rowHtml.match(
        /<span\b[^>]*class="[^"]*\bbadge\s+(live|usenew|dead)\b[^"]*"/i
      );
      if (!domainMatch || !badgeMatch) continue;

      const host = domainMatch[1].trim().toLowerCase().replace(/^www\./, '');
      const status = badgeMatch[1].toLowerCase();
      if (!host || host.includes('..') || host.length > 80) continue;

      if (status === 'live') {
        if (!live.includes(host)) live.push(host);
      } else if (status === 'dead' || status === 'usenew') {
        if (!retired.includes(host)) retired.push(host);
      }
    }

    if (live.length > 0) {
      officialDirectoryCache = { live, retired, fetchedAt: Date.now() };
      return officialDirectoryCache;
    }
    return officialDirectoryCache;
  } catch {
    clearTimeout(timeout);
    return officialDirectoryCache;
  }
}

async function syncMirrorsWithOfficialDirectory(
  store: ServerStore,
  forceRefresh = false
): Promise<{ store: ServerStore; liveDomains: string[]; syncedFromDirectory: boolean }> {
  const dir = await fetchOfficialVidsrcDirectory(forceRefresh);
  const liveDomains = dir?.live?.length ? dir.live : ['vidsrc.sh', 'vidsrc2.ru', 'vidsrc.ir'];
  const retiredSet = new Set<string>([...LEGACY_RETIRED_DOMAINS, ...(dir?.retired || [])]);
  const liveSet = new Set<string>(liveDomains);

  const existingByDomain = new Map<string, DomainMirror>();
  for (const m of store.mirrors) {
    existingByDomain.set(m.domain.toLowerCase(), m);
  }

  const nowIso = new Date().toISOString();
  const rebuilt: DomainMirror[] = [];

  // 1. Official Live domains from vidsrc-domains.me always first
  for (let i = 0; i < liveDomains.length; i++) {
    const dom = liveDomains[i];
    const prev = existingByDomain.get(dom);
    rebuilt.push({
      domain: dom,
      urlTemplateMovie: `https://${dom}/embed/movie/{imdbId}`,
      urlTemplateSeries: `https://${dom}/embed/tv/{imdbId}/{season}/{episode}`,
      status: prev?.status || 'online',
      latencyMs: prev?.latencyMs ?? 75 + i * 10,
      lastCheckedAt: prev?.lastCheckedAt || nowIso,
      isPrimary: false,
      notes:
        i === 0
          ? 'Oficial Live · El Sitio principal (vidsrc-domains.me)'
          : 'Oficial Live · Espejo oficial verificado (vidsrc-domains.me)'
    });
  }

  // 2. Preserve independent fallback providers & custom user domains (excluding retired/dead official ones)
  const independentFallbacks = DEFAULT_MIRRORS.filter(m => !liveSet.has(m.domain));
  for (const existing of store.mirrors) {
    const d = existing.domain.toLowerCase();
    if (liveSet.has(d) || retiredSet.has(d)) continue;
    if (!rebuilt.some(m => m.domain === d)) {
      rebuilt.push(existing);
    }
  }
  for (const fb of independentFallbacks) {
    if (!rebuilt.some(m => m.domain === fb.domain) && !retiredSet.has(fb.domain)) {
      rebuilt.push(fb);
    }
  }

  // 3. Ensure activeDomain is valid and not officially dead/retired
  let nextActive = store.activeDomain;
  if (
    !nextActive ||
    retiredSet.has(nextActive.toLowerCase()) ||
    !rebuilt.some(m => m.domain === nextActive)
  ) {
    nextActive = liveDomains[0] || rebuilt[0]?.domain || 'vidsrc.sh';
  }

  const changed =
    store.activeDomain !== nextActive ||
    store.mirrors.length !== rebuilt.length ||
    rebuilt.some((m, idx) => store.mirrors[idx]?.domain !== m.domain);

  store.mirrors = rebuilt.map(m => ({
    ...m,
    isPrimary: m.domain === nextActive
  }));
  store.activeDomain = nextActive;

  if (changed) {
    for (const acc of Object.values(store.accounts)) {
      if (
        acc.autoSwitchDomain &&
        (retiredSet.has((acc.activeDomain || '').toLowerCase()) ||
          !rebuilt.some(m => m.domain === acc.activeDomain))
      ) {
        acc.activeDomain = nextActive;
      }
    }
    saveStore(store);
  }

  return { store, liveDomains, syncedFromDirectory: Boolean(dir) };
}

// Shared SSRF Guard, Safe Public Fetch & Bounded Body Reader (used across all outbound proxy/probe routes)
const isPrivateOrReservedIp = (ipRaw: string): boolean => {
  const ip = ipRaw.trim().toLowerCase();
  if (!ip) return true;
  const mappedV4 = ip.startsWith('::ffff:') ? ip.slice(7) : null;
  if (mappedV4 && net.isIPv4(mappedV4)) {
    return isPrivateOrReservedIp(mappedV4);
  }
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // Link-local / Cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // Multicast & Reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // Unique Local
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // Link-local fe80::/10
    }
    if (ip.startsWith('ff')) return true; // Multicast
    return false;
  }
  return true;
};

const validatePublicSportsUrl = async (
  rawUrl: string,
  requireHttps = false
): Promise<URL | null> => {
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (requireHttps) {
    if (parsed.protocol !== 'https:') return null;
  } else if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return null;
  }

  if (net.isIP(host)) {
    return isPrivateOrReservedIp(host) ? null : parsed;
  }

  try {
    const addresses = await dns.promises.lookup(host, { all: true, verbatim: true });
    if (!addresses || addresses.length === 0) return null;
    for (const entry of addresses) {
      if (isPrivateOrReservedIp(entry.address)) return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const safeFetchPublicUrl = async (
  initialUrl: string,
  options: {
    method?: 'GET' | 'HEAD';
    timeoutMs?: number;
    accept?: string;
    referer?: string;
    maxRedirects?: number;
    requireHttps?: boolean;
  } = {}
): Promise<{ response: globalThis.Response; finalUrl: string } | null> => {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 8000;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const safeTarget = await validatePublicSportsUrl(currentUrl, Boolean(options.requireHttps));
    if (!safeTarget) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0',
        Accept: options.accept || '*/*'
      };
      if (options.referer) {
        headers.Referer = options.referer;
      }
      const response = await fetch(safeTarget.toString(), {
        method: options.method || 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers
      });
      clearTimeout(timer);

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return { response, finalUrl: safeTarget.toString() };
        currentUrl = new URL(location, safeTarget).toString();
        continue;
      }
      return { response, finalUrl: safeTarget.toString() };
    } catch {
      clearTimeout(timer);
      return null;
    }
  }
  return null;
};

const readBufferWithLimit = async (
  response: globalThis.Response,
  maxBytes: number
): Promise<Buffer | null> => {
  const contentLength = Number(response.headers.get('content-length') || '0');
  if (contentLength > maxBytes) return null;
  if (!response.body) {
    const ab = await response.arrayBuffer();
    return ab.byteLength <= maxBytes ? Buffer.from(ab) : null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(value);
      }
    }
  } catch {
    return null;
  }
  return Buffer.concat(chunks.map(c => Buffer.from(c)));
};

const VALID_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const TRUSTED_SUBTITLE_HOST_SUFFIXES = [
  'opensubtitles.org',
  'opensubtitles.com',
  'subdl.com',
  'yifysubtitles.org',
  'yifysubtitles.ch',
  'subdivx.com',
  'githubusercontent.com',
  'vidsrc.sh',
  'vidsrc2.ru',
  'vidsrc.ir',
  'vidsrc.cc',
  'vidsrc.icu',
  'vidsrc.me',
  'vidsrc.to',
  'vidsrc.xyz'
];

const isHostInAllowlist = (hostname: string, allowedSuffixes: string[]): boolean => {
  const h = hostname.trim().toLowerCase();
  return allowedSuffixes.some(suffix => h === suffix || h.endsWith(`.${suffix}`));
};

async function probeMirrorDomain(mirror: DomainMirror): Promise<DomainMirror> {
  const start = Date.now();
  try {
    const fetched = await safeFetchPublicUrl(`https://${mirror.domain}`, {
      method: 'HEAD',
      timeoutMs: 3800,
      maxRedirects: 2,
      requireHttps: true
    });
    if (!fetched) {
      return {
        ...mirror,
        status: 'degraded',
        latencyMs: null,
        lastCheckedAt: new Date().toISOString()
      };
    }
    const latency = Date.now() - start;
    const isReachable = fetched.response.status < 500;
    return {
      ...mirror,
      status: isReachable ? 'online' : 'degraded',
      latencyMs: latency,
      lastCheckedAt: new Date().toISOString()
    };
  } catch {
    return {
      ...mirror,
      status: 'degraded',
      latencyMs: null,
      lastCheckedAt: new Date().toISOString()
    };
  }
}

function buildSampleEnglishSrt(title: string, season?: number, episode?: number): string {
  const label = season && episode ? `${title} (S${season}E${episode})` : title;
  return `1
00:00:01,000 --> 00:00:06,500
Synced external subtitle track loaded for ${label}.

2
00:00:07,000 --> 00:00:13,000
We have crossed the outer perimeter. Keep your eyes on the horizon.

3
00:00:13,500 --> 00:00:19,500
They said nobody could survive out here without a guide.

4
00:00:20,000 --> 00:00:26,000
Listen carefully—every signal from the old tower carries a hidden code.

5
00:00:26,500 --> 00:00:33,000
If the storm hits before midnight, we seal the main gates and wait for dawn.

6
00:00:33,500 --> 00:00:40,000
Stay close to me. Whatever happens next will change everything we know.

7
00:00:40,500 --> 00:00:47,500
Do you see that light in the distance? That is where our journey truly begins.

8
00:00:48,000 --> 00:00:55,000
Prepare the equipment and synchronize your watches. We move in thirty seconds.`;
}

function buildSampleSpanishSrt(title: string, season?: number, episode?: number): string {
  const label = season && episode ? `${title} (T${season}:E${episode})` : title;
  return `1
00:00:01,000 --> 00:00:06,500
Pista de subtítulos externos sincronizada para ${label}.

2
00:00:07,000 --> 00:00:13,000
Hemos cruzado el perímetro exterior. Mantén la vista en el horizonte.

3
00:00:13,500 --> 00:00:19,500
Dijeron que nadie podría sobrevivir aquí afuera sin un guía.

4
00:00:20,000 --> 00:00:26,000
Escucha con atención: cada señal de la vieja torre lleva un código oculto.

5
00:00:26,500 --> 00:00:33,000
Si la tormenta golpea antes de medianoche, sellamos las puertas y esperamos al amanecer.

6
00:00:33,500 --> 00:00:40,000
Quédate cerca de mí. Lo que suceda ahora cambiará todo lo que conocemos.

7
00:00:40,500 --> 00:00:47,500
¿Ves esa luz en la distancia? Ahí es donde realmente comienza nuestro viaje.

8
00:00:48,000 --> 00:00:55,000
Prepara el equipo y sincroniza los relojes. Nos movemos en treinta segundos.`;
}

async function startServer() {
  const initialStore = loadStore();
  // Warm official vidsrc-domains.me mirror list in background on server start
  void syncMirrorsWithOfficialDirectory(initialStore, false).catch(() => {});

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  // Global defensive security headers (intentionally omitting X-Frame-Options to preserve iframe embedding)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.secure || req.header('x-forwarded-proto') === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Zero-dependency bounded per-IP sliding-window rate limiter
  const createRateLimiter = (opts: { windowMs: number; max: number; message: string }) => {
    const buckets = new Map<string, { count: number; resetAt: number }>();
    return (req: Request, res: Response, next: () => void) => {
      const now = Date.now();
      const rawIp =
        (typeof req.ip === 'string' && req.ip) ||
        req.socket.remoteAddress ||
        'unknown';
      const key = rawIp.slice(0, 64);

      if (buckets.size > 4000) {
        for (const [k, b] of buckets.entries()) {
          if (b.resetAt <= now) buckets.delete(k);
        }
        if (buckets.size > 5000) buckets.clear();
      }

      const existing = buckets.get(key);
      if (!existing || existing.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
        next();
        return;
      }

      existing.count += 1;
      if (existing.count > opts.max) {
        const retrySec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retrySec));
        res.status(429).json({ error: opts.message });
        return;
      }
      next();
    };
  };

  const domainMutateLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 15,
    message: 'Demasiados cambios de servidor. Espera unos minutos antes de reintentar.'
  });
  const e2eeLookupLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 10,
    message: 'Demasiados intentos de código TV. Espera unos minutos por seguridad.'
  });
  const e2eeWriteLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 30,
    message: 'Demasiadas sincronizaciones seguidas. Espera un momento.'
  });
  const e2eeReadLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 60,
    message: 'Demasiadas consultas de bóveda. Espera un momento.'
  });
  const tvAuthCreateLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 15,
    message: 'Demasiados códigos QR generados. Espera unos minutos.'
  });
  const tvAuthApproveLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 15,
    message: 'Demasiados intentos de autorización TV. Espera unos minutos.'
  });
  const tvAuthPollLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 240,
    message: 'Límite de verificación temporal alcanzado.'
  });
  const aiRouteLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 45,
    message: 'Límite temporal de traducciones/consultas alcanzado. Intenta en unos minutos.'
  });
  const probeLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 30,
    message: 'Demasiadas comprobaciones seguidas. Espera un momento.'
  });

  // 1. Domain Health & Automatic Official Directory Sync API (vidsrc-domains.me)
  app.get('/api/domains/status', async (_req: Request, res: Response) => {
    const store = loadStore();
    const { syncedFromDirectory, liveDomains } = await syncMirrorsWithOfficialDirectory(
      store,
      false
    );
    res.json({
      mirrors: store.mirrors,
      activeDomain: store.activeDomain,
      autoUpdateEnabled: store.autoUpdateEnabled,
      lastGlobalProbeAt: store.lastGlobalProbeAt,
      officialLiveDomains: liveDomains,
      syncedFromDirectory
    });
  });

  app.post('/api/domains/probe', domainMutateLimiter, async (req: Request, res: Response) => {
    const store = loadStore();
    const { autoPromote } = req.body as { autoPromote?: boolean };

    // Always pull fresh Live/Dead status from vidsrc-domains.me before latency probing
    const { liveDomains, syncedFromDirectory } = await syncMirrorsWithOfficialDirectory(
      store,
      true
    );

    const probedMirrors = await Promise.all(store.mirrors.map(m => probeMirrorDomain(m)));
    let nextActive = store.activeDomain;

    const currentMirror = probedMirrors.find(m => m.domain === store.activeDomain);
    const liveSet = new Set(liveDomains);
    const onlineMirrors = probedMirrors
      .filter(m => m.status === 'online' && m.latencyMs !== null)
      .sort((a, b) => {
        const aOfficial = liveSet.has(a.domain) ? 0 : 1;
        const bOfficial = liveSet.has(b.domain) ? 0 : 1;
        if (aOfficial !== bOfficial) return aOfficial - bOfficial;
        return (a.latencyMs ?? 9999) - (b.latencyMs ?? 9999);
      });

    if (
      (autoPromote || store.autoUpdateEnabled) &&
      onlineMirrors.length > 0 &&
      (!currentMirror || currentMirror.status !== 'online')
    ) {
      nextActive = onlineMirrors[0].domain;
    }

    store.mirrors = probedMirrors.map(m => ({
      ...m,
      isPrimary: m.domain === nextActive
    }));
    store.activeDomain = nextActive;
    store.lastGlobalProbeAt = new Date().toISOString();

    for (const acc of Object.values(store.accounts)) {
      if (acc.autoSwitchDomain) {
        acc.activeDomain = nextActive;
      }
    }

    saveStore(store);
    res.json({
      mirrors: store.mirrors,
      activeDomain: store.activeDomain,
      autoUpdateEnabled: store.autoUpdateEnabled,
      lastGlobalProbeAt: store.lastGlobalProbeAt,
      officialLiveDomains: liveDomains,
      syncedFromDirectory
    });
  });

  app.post('/api/domains/add', domainMutateLimiter, async (req: Request, res: Response) => {
    const store = loadStore();
    const { domain, notes, setAsActive } = req.body as {
      domain?: string;
      notes?: string;
      setAsActive?: boolean;
    };

    if (!domain || typeof domain !== 'string' || domain.length > 160) {
      res.status(400).json({ error: 'Dominio inválido' });
      return;
    }

    const cleanDomain = domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '')
      .replace(/:\d+$/, '');

    if (!cleanDomain || !VALID_HOSTNAME_RE.test(cleanDomain)) {
      res.status(400).json({ error: 'Formato de dominio inválido' });
      return;
    }

    // SSRF guard: verify hostname resolves exclusively to public IPs before adding or probing
    const verifiedTarget = await validatePublicSportsUrl(`https://${cleanDomain}`, true);
    if (!verifiedTarget) {
      res.status(403).json({ error: 'Dominio no permitido o inaccesible.' });
      return;
    }

    const existingIndex = store.mirrors.findIndex(m => m.domain === cleanDomain);
    if (existingIndex < 0 && store.mirrors.length >= 20) {
      res.status(400).json({ error: 'Límite de espejos personalizados alcanzado.' });
      return;
    }

    const safeNotes =
      typeof notes === 'string' && notes.trim()
        ? notes.trim().slice(0, 120)
        : 'Dominio personalizado añadido manualmente';

    const newMirror: DomainMirror = {
      domain: cleanDomain,
      urlTemplateMovie: `https://${cleanDomain}/embed/movie/{imdbId}`,
      urlTemplateSeries: `https://${cleanDomain}/embed/tv/{imdbId}/{season}/{episode}`,
      status: 'online',
      latencyMs: 75,
      lastCheckedAt: new Date().toISOString(),
      isPrimary: Boolean(setAsActive),
      notes: safeNotes
    };

    const probed = await probeMirrorDomain(newMirror);

    if (existingIndex >= 0) {
      store.mirrors[existingIndex] = probed;
    } else {
      store.mirrors.unshift(probed);
    }

    if (setAsActive) {
      store.activeDomain = cleanDomain;
      store.mirrors = store.mirrors.map(m => ({
        ...m,
        isPrimary: m.domain === cleanDomain
      }));
      for (const acc of Object.values(store.accounts)) {
        acc.activeDomain = cleanDomain;
      }
    }

    saveStore(store);
    res.json({
      mirrors: store.mirrors,
      activeDomain: store.activeDomain
    });
  });

  app.post('/api/domains/select', domainMutateLimiter, (req: Request, res: Response) => {
    const store = loadStore();
    const { domain, autoUpdateEnabled } = req.body as {
      domain?: string;
      autoUpdateEnabled?: boolean;
    };

    if (typeof autoUpdateEnabled === 'boolean') {
      store.autoUpdateEnabled = autoUpdateEnabled;
    }

    if (typeof domain === 'string' && domain.trim()) {
      const cleanDomain = domain.trim().toLowerCase();
      const found = store.mirrors.find(m => m.domain === cleanDomain);
      if (found) {
        store.activeDomain = cleanDomain;
        store.mirrors = store.mirrors.map(m => ({
          ...m,
          isPrimary: m.domain === cleanDomain
        }));
        for (const acc of Object.values(store.accounts)) {
          acc.activeDomain = cleanDomain;
        }
      }
    }

    saveStore(store);
    res.json({
      mirrors: store.mirrors,
      activeDomain: store.activeDomain,
      autoUpdateEnabled: store.autoUpdateEnabled
    });
  });

  // 2. Clean Embed Proxy Sanitizer (SSRF-hardened + Allowlisted Embed Mirrors + Safe Origin Serialization)
  app.get('/api/proxy/embed', async (req: Request, res: Response) => {
    const targetUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!targetUrl || !targetUrl.startsWith('https://')) {
      res.status(400).send('URL de reproducción inválida');
      return;
    }

    const store = loadStore();
    const allowedEmbedHosts = [
      ...store.mirrors.map(m => m.domain.toLowerCase()),
      'vidsrc.sh',
      'vidsrc2.ru',
      'vidsrc.ir',
      'vidsrc.cc',
      'vidsrc.icu',
      'vidsrc.me',
      'vidsrc.to',
      'vidsrc.xyz'
    ];

    let parsedTarget: URL;
    try {
      parsedTarget = new URL(targetUrl);
    } catch {
      res.status(400).send('URL inválida');
      return;
    }

    if (!isHostInAllowlist(parsedTarget.hostname, allowedEmbedHosts)) {
      res.status(403).send('Dominio de reproducción no autorizado.');
      return;
    }

    try {
      const fetched = await safeFetchPublicUrl(parsedTarget.toString(), {
        timeoutMs: 6500,
        maxRedirects: 3,
        requireHttps: true,
        referer: parsedTarget.origin
      });
      if (!fetched) {
        res.status(403).send('Destino bloqueado o inaccesible.');
        return;
      }

      const buf = await readBufferWithLimit(fetched.response, 3 * 1024 * 1024);
      if (!buf) {
        res.status(413).send('Respuesta demasiado grande.');
        return;
      }

      let html = buf.toString('utf-8');
      const finalOrigin = new URL(fetched.finalUrl).origin;
      const safeOriginAttr = finalOrigin.replace(/["'<>]/g, '');
      const safeOriginJson = JSON.stringify(finalOrigin);

      // Inject Firefox uBlock-style anti-ad, anti-popup & anti-sandbox-detector shield
      const antiAdAndSandboxBypassScript = `
        <base href="${safeOriginAttr}/" />
        <script>
          (function() {
            var EMBED_ORIGIN = ${safeOriginJson};
            try {
              Object.defineProperty(window, 'frameElement', {
                get: function() { return null; },
                configurable: true
              });
            } catch (e) {}
            window.open = function() { return null; };
            window.alert = function() { return null; };
            window.confirm = function() { return true; };
            try {
              var origAnchorClick = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() {
                if (this.target === '_blank' || (this.href && this.href.indexOf(EMBED_ORIGIN) !== 0)) {
                  return;
                }
                return origAnchorClick.apply(this, arguments);
              };
            } catch (e) {}
            document.addEventListener('click', function(e) {
              var el = e.target;
              while (el && el !== document.body) {
                if (el.tagName === 'A' && (el.target === '_blank' || (el.href && !el.href.includes(EMBED_ORIGIN)))) {
                  e.preventDefault();
                  e.stopPropagation();
                  return false;
                }
                el = el.parentElement;
              }
            }, true);
          })();
        </script>
      `;

      // Strip known ad network script tags and sandboxed frame checks
      html = html
        .replace(/<head>/i, `<head>${antiAdAndSandboxBypassScript}`)
        .replace(
          /<script[^>]*(popads|popcash|adsterra|propeller|monetag|histats|acscdn|exoclick|juicyads|doubleclick|onclick|hilltopads|highperformanceformat)[^>]*>[\s\S]*?<\/script>/gi,
          ''
        )
        .replace(/window\.open\s*\(/g, '(function(){return null;})(')
        .replace(/sandboxed frame/gi, 'cinema frame');

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
    } catch {
      res.status(502).send('No se pudo cargar el reproductor remoto.');
    }
  });

  // 3. Real OpenSubtitles REST API Search (rest.opensubtitles.org + data.vidsrc.sh release file_name matcher)
  app.get('/api/subtitles/search', async (req: Request, res: Response) => {
    const imdbId = ((req.query.imdbId as string) || '').trim();
    const title = ((req.query.title as string) || 'Película').trim();
    const season = req.query.season ? Number(req.query.season) : undefined;
    const episode = req.query.episode ? Number(req.query.episode) : undefined;

    const results: Array<{
      id: string;
      label: string;
      language: string;
      langCode: string;
      source: string;
      releaseMatch?: boolean;
      downloads?: number;
      srtContent?: string;
      downloadUrl?: string;
    }> = [];

    let streamFileName = '';

    if (/^tt\d{6,10}$/i.test(imdbId)) {
      const numericImdb = imdbId.replace(/^tt/i, '');

      // Step A: Fetch exact stream file_name from data.vidsrc.sh/api.php so we match the exact video release timing
      try {
        const metaCtrl = new AbortController();
        const metaTimeout = setTimeout(() => metaCtrl.abort(), 2800);
        const metaUrl =
          season && episode
            ? `https://data.vidsrc.sh/api.php?type=tv&imdb=${encodeURIComponent(imdbId)}&season=${season}&episode=${episode}`
            : `https://data.vidsrc.sh/api.php?type=movie&imdb=${encodeURIComponent(imdbId)}`;
        const metaRes = await fetch(metaUrl, {
          signal: metaCtrl.signal,
          headers: {
            Referer: 'https://stellarconductornexus.com/',
            'User-Agent': 'Mozilla/5.0'
          }
        });
        clearTimeout(metaTimeout);
        if (metaRes.ok) {
          const metaJson = (await metaRes.json()) as { data?: { file_name?: string } };
          streamFileName = (metaJson.data?.file_name || '').toLowerCase();
        }
      } catch {
        // Continue even if metadata lookup times out
      }

      // Step B: Query rest.opensubtitles.org for Spanish (spa) and English (eng) subtitles using official trailers.to-UA header
      const fetchOpenSubtitlesLang = async (subLangId: 'spa' | 'eng') => {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 4500);
          let osUrl = 'https://rest.opensubtitles.org/search';
          if (season && episode) {
            osUrl += `/episode-${episode}/imdbid-${numericImdb}/season-${season}/sublanguageid-${subLangId}`;
          } else {
            osUrl += `/imdbid-${numericImdb}/sublanguageid-${subLangId}`;
          }

          const osRes = await fetch(osUrl, {
            signal: ctrl.signal,
            headers: {
              'X-User-Agent': 'trailers.to-UA',
              'User-Agent': 'Mozilla/5.0'
            }
          });
          clearTimeout(timer);
          if (!osRes.ok) return [];
          const data = (await osRes.json()) as Array<{
            IDSubtitleFile?: string;
            SubFileName?: string;
            MovieReleaseName?: string;
            SubDownloadLink?: string;
            LanguageName?: string;
            ISO639?: string;
            SubDownloadsCnt?: string;
            SubFormat?: string;
          }>;
          return Array.isArray(data) ? data : [];
        } catch {
          return [];
        }
      };

      const [spaSubs, engSubs] = await Promise.all([
        fetchOpenSubtitlesLang('spa'),
        fetchOpenSubtitlesLang('eng')
      ]);

      const scoreSubtitle = (sub: {
        SubFileName?: string;
        MovieReleaseName?: string;
        SubDownloadsCnt?: string;
      }) => {
        const subName = `${sub.SubFileName || ''} ${sub.MovieReleaseName || ''}`.toLowerCase();
        let score = Math.min(35, Math.log10(Math.max(1, Number(sub.SubDownloadsCnt) || 1)) * 8);
        let isExactMatch = false;

        if (streamFileName) {
          const releaseTokens = ['webrip', 'web-dl', 'bluray', 'brrip', 'hdrip', 'hdtv', 'yts', 'flux', 'amzn', 'nf', 'atvp'];
          for (const tok of releaseTokens) {
            if (streamFileName.includes(tok) && subName.includes(tok)) {
              score += 25;
              isExactMatch = true;
            }
          }
        }
        return { score, isExactMatch };
      };

      const formatOsList = (
        list: Awaited<ReturnType<typeof fetchOpenSubtitlesLang>>,
        langLabel: string,
        langCode: string,
        maxCount: number
      ) => {
        const seenKeys = new Set<string>();
        return list
          .filter(s => {
            if (!s.SubDownloadLink || (s.SubFormat && s.SubFormat !== 'srt')) return false;
            const dedupKey = (s.SubFileName || s.SubDownloadLink).trim().toLowerCase();
            if (seenKeys.has(dedupKey)) return false;
            seenKeys.add(dedupKey);
            return true;
          })
          .map(s => {
            const { score, isExactMatch } = scoreSubtitle(s);
            return { raw: s, score, isExactMatch };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, maxCount)
          .map((entry, idx) => {
            const s = entry.raw;
            const dlCount = Number(s.SubDownloadsCnt) || 0;
            const releaseName = s.SubFileName || s.MovieReleaseName || `${title}.${langCode}.srt`;
            return {
              id: `os-${langCode}-${s.IDSubtitleFile || idx}`,
              label: `${entry.isExactMatch ? '★ [Sincronización Exacta VidSrc] ' : ''}${releaseName}`,
              language: langLabel,
              langCode,
              source: `OpenSubtitles Oficial (${dlCount.toLocaleString()} descargas)`,
              releaseMatch: entry.isExactMatch,
              downloads: dlCount,
              downloadUrl: s.SubDownloadLink!
            };
          });
      };

      results.push(...formatOsList(spaSubs, 'Español (OpenSubtitles)', 'es', 10));
      results.push(...formatOsList(engSubs, 'Inglés (Para Traducir con IA)', 'en', 6));
    }

    // Always keep instant fallback tracks at the bottom so offline/unlisted titles work too
    results.push(
      {
        id: `builtin-es-${imdbId || 'default'}`,
        label: `Español Neutro [Respaldo Local Instantáneo] — ${title}`,
        language: 'Español',
        langCode: 'es',
        source: 'Bóveda Local',
        srtContent: buildSampleSpanishSrt(title, season, episode)
      },
      {
        id: `builtin-en-${imdbId || 'default'}`,
        label: `English [Respaldo para probar Traductor IA] — ${title}`,
        language: 'Inglés (Original)',
        langCode: 'en',
        source: 'Bóveda Local',
        srtContent: buildSampleEnglishSrt(title, season, episode)
      }
    );

    res.json({
      subtitles: results,
      streamFileName: streamFileName || undefined
    });
  });

  // Download & decompress external subtitle file (.gz or .srt/.vtt) via SSRF-hardened allowlisted proxy
  app.get('/api/subtitles/fetch', async (req: Request, res: Response) => {
    const url = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!url.startsWith('https://')) {
      res.status(400).json({ error: 'URL de subtítulo inválida' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      res.status(400).json({ error: 'URL de subtítulo inválida' });
      return;
    }

    if (!isHostInAllowlist(parsedUrl.hostname, TRUSTED_SUBTITLE_HOST_SUFFIXES)) {
      res.status(403).json({ error: 'Servidor de subtítulos no autorizado.' });
      return;
    }

    try {
      const fetched = await safeFetchPublicUrl(parsedUrl.toString(), {
        timeoutMs: 6500,
        maxRedirects: 3,
        requireHttps: true
      });
      if (!fetched) {
        res.status(403).json({ error: 'Destino de subtítulos bloqueado o inaccesible.' });
        return;
      }

      const finalHost = new URL(fetched.finalUrl).hostname;
      if (!isHostInAllowlist(finalHost, TRUSTED_SUBTITLE_HOST_SUFFIXES)) {
        res.status(403).json({ error: 'Redirección de subtítulos fuera de servidores autorizados.' });
        return;
      }

      if (!fetched.response.ok) {
        res.status(502).json({ error: 'Servidor de subtítulos no disponible temporalmente.' });
        return;
      }

      const rawBuffer = await readBufferWithLimit(fetched.response, 2 * 1024 * 1024);
      if (!rawBuffer) {
        res.status(413).json({ error: 'Archivo de subtítulos demasiado grande.' });
        return;
      }

      let decodedBuffer = rawBuffer;

      // Decompress gzip with strict output ceiling (prevents zip-bomb memory exhaustion)
      if (
        (rawBuffer.length > 2 && rawBuffer[0] === 0x1f && rawBuffer[1] === 0x8b) ||
        url.toLowerCase().endsWith('.gz')
      ) {
        try {
          decodedBuffer = zlib.gunzipSync(rawBuffer, { maxOutputLength: 4 * 1024 * 1024 });
        } catch {
          res.status(413).json({ error: 'Archivo comprimido inválido o excede el tamaño seguro.' });
          return;
        }
      }

      // Decode UTF-8 (or fallback to Latin1 if legacy encoding has invalid UTF-8 replacement chars)
      let text = decodedBuffer.toString('utf-8');
      const replacementCount = (text.match(/\uFFFD/g) || []).length;
      if (replacementCount > 8) {
        text = decodedBuffer.toString('latin1');
      }

      // Remove BOM and OpenSubtitles / osdb.link promotional watermarks
      text = text
        .replace(/^\uFEFF/, '')
        .replace(/^.*opensubtitles\.(org|com).*$/gim, '')
        .replace(/^.*osdb\.link.*$/gim, '')
        .replace(/^.*watch online movies and series for free.*$/gim, '')
        .replace(/^.*subdivx\.com.*$/gim, '');

      res.json({ srtContent: text });
    } catch {
      res.status(502).json({ error: 'No se pudo descargar el archivo desde el servidor remoto.' });
    }
  });

  // Fast multi-engine text translator (Google GTX ~300ms -> MyMemory -> Gemini timed fallback)
  const mapTargetLangToIso = (rawLang: string): string => {
    const l = rawLang.trim().toLowerCase();
    if (l.startsWith('en') || l.includes('ingl')) return 'en';
    if (l.startsWith('pt') || l.includes('portug')) return 'pt';
    if (l.startsWith('fr') || l.includes('franc')) return 'fr';
    if (l.startsWith('it') || l.includes('ital')) return 'it';
    if (l.startsWith('de') || l.includes('alem')) return 'de';
    if (l.startsWith('ja') || l.includes('japon')) return 'ja';
    return 'es';
  };

  const translateChunkFast = async (chunk: string, targetIso: string): Promise<string | null> => {
    const trimmed = chunk.trim();
    if (!trimmed) return '';

    // Engine 1: Google Translate public GTX endpoint (~250-400ms, auto source detection)
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
        targetIso
      )}&dt=t&q=${encodeURIComponent(trimmed)}`;
      const r = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      clearTimeout(timer);
      if (r.ok) {
        const data = (await r.json()) as unknown[];
        if (Array.isArray(data) && Array.isArray(data[0])) {
          const joined = (data[0] as Array<unknown>)
            .map(part => (Array.isArray(part) && typeof part[0] === 'string' ? part[0] : ''))
            .join('')
            .trim();
          if (joined) return joined;
        }
      }
    } catch {
      // Fall through to Engine 2
    }

    // Engine 2: MyMemory public translation API (for <= 480 char chunks)
    if (trimmed.length <= 480) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4500);
        const sourcePair = targetIso === 'en' ? 'es|en' : `en|${targetIso}`;
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          trimmed
        )}&langpair=${encodeURIComponent(sourcePair)}`;
        const r = await fetch(url, { signal: ctrl.signal });
        clearTimeout(timer);
        if (r.ok) {
          const data = (await r.json()) as {
            responseStatus?: number;
            responseData?: { translatedText?: string };
          };
          const out = data?.responseData?.translatedText?.trim();
          if (out && data?.responseStatus === 200) return out;
        }
      } catch {
        // Fall through
      }
    }

    return null;
  };

  const fastTranslateText = async (fullText: string, targetLanguage: string): Promise<string | null> => {
    const targetIso = mapTargetLangToIso(targetLanguage);
    const cleaned = fullText.trim();
    if (!cleaned) return null;

    if (cleaned.length <= 1400) {
      const direct = await translateChunkFast(cleaned, targetIso);
      if (direct) return direct;
    } else {
      // Split into clean paragraph/sentence chunks <= 1200 chars
      const chunks: string[] = [];
      let current = '';
      for (const piece of cleaned.split(/(?<=[.!?])\s+|\n+/)) {
        if ((current + ' ' + piece).length > 1200 && current) {
          chunks.push(current.trim());
          current = piece;
        } else {
          current = current ? `${current} ${piece}` : piece;
        }
      }
      if (current.trim()) chunks.push(current.trim());

      const translatedParts = await Promise.all(
        chunks.map(c => translateChunkFast(c, targetIso))
      );
      if (translatedParts.every(p => typeof p === 'string' && p.length > 0)) {
        return translatedParts.join(' ').trim();
      }
    }
    return null;
  };

  // 4. AI / Fast Subtitle & Comment Translation Endpoint
  app.post('/api/subtitles/translate', aiRouteLimiter, async (req: Request, res: Response) => {
    const { cues, targetLanguage, mediaTitle } = req.body as {
      cues?: Array<{
        id: number;
        startTime: string;
        endTime: string;
        startSeconds: number;
        endSeconds: number;
        text: string;
      }>;
      targetLanguage?: string;
      mediaTitle?: string;
    };

    if (!Array.isArray(cues) || cues.length === 0) {
      res.status(400).json({ error: 'No se recibieron líneas de subtítulos para traducir.' });
      return;
    }

    const lang = (targetLanguage || 'Español').trim();
    const batchToTranslate = cues.slice(0, 60);

    // Fast path for reviews / small batches (<= 24 items): instant parallel GTX translation (<1s total)
    if (batchToTranslate.length <= 24) {
      try {
        const fastResults = await Promise.all(
          batchToTranslate.map(async c => {
            const translated = await fastTranslateText(c.text, lang);
            return { id: c.id, text: translated || c.text, ok: Boolean(translated) };
          })
        );
        if (fastResults.some(r => r.ok)) {
          const fastMap = new Map<number, string>(fastResults.map(r => [r.id, r.text]));
          const translatedCues = cues.map(cue => ({
            ...cue,
            text: fastMap.get(cue.id) || cue.text
          }));
          res.json({ translatedCues, targetLanguage: lang });
          return;
        }
      } catch {
        // Fall through to Gemini
      }
    }

    try {
      const promptPayload = batchToTranslate.map(c => ({
        id: c.id,
        text: c.text
      }));

      const geminiPromise = ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate the following movie/series subtitle lines for "${
          mediaTitle || 'Cinema'
        }" naturally and accurately into ${lang}. Keep line breaks concise for cinema subtitles and preserve the exact "id" of each cue.\n\nInput JSON:\n${JSON.stringify(
          promptPayload
        )}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: {
                  type: Type.INTEGER,
                  description: 'Original subtitle cue ID'
                },
                translatedText: {
                  type: Type.STRING,
                  description: 'Translated subtitle text in the target language'
                }
              },
              required: ['id', 'translatedText']
            }
          }
        }
      });

      const response = await Promise.race([
        geminiPromise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Tiempo de espera agotado')), 12000)
        )
      ]);

      const rawJson = (response.text ?? '[]').trim();
      const parsedTranslations = JSON.parse(rawJson) as Array<{
        id: number;
        translatedText: string;
      }>;

      const translationMap = new Map<number, string>();
      for (const item of parsedTranslations) {
        if (typeof item.id === 'number' && item.translatedText) {
          translationMap.set(item.id, item.translatedText);
        }
      }

      const translatedCues = cues.map(cue => ({
        ...cue,
        text: translationMap.get(cue.id) || cue.text
      }));

      res.json({
        translatedCues,
        targetLanguage: lang
      });
    } catch (error: unknown) {
      // Fallback: batch translate via fast GTX engine if Gemini timed out or errored
      try {
        const fastResults = await Promise.all(
          batchToTranslate.map(async c => {
            const translated = await fastTranslateText(c.text, lang);
            return { id: c.id, text: translated || c.text };
          })
        );
        const fastMap = new Map<number, string>(fastResults.map(r => [r.id, r.text]));
        res.json({
          translatedCues: cues.map(cue => ({ ...cue, text: fastMap.get(cue.id) || cue.text })),
          targetLanguage: lang
        });
        return;
      } catch {
        const errMessage =
          error instanceof Error ? error.message : 'Error al traducir subtítulos';
        res.status(500).json({ error: errMessage });
      }
    }
  });

  // 4a. On-Demand Synopsis / Short Text Translator for UI Language Sync
  app.post('/api/translate/text', aiRouteLimiter, async (req: Request, res: Response) => {
    const { text, targetLanguage } = req.body as {
      text?: unknown;
      targetLanguage?: unknown;
    };

    if (typeof text !== 'string' || text.trim().length < 2) {
      res.status(400).json({ error: 'Texto inválido para traducir.' });
      return;
    }

    const safeText = text.trim().slice(0, 6000);
    const lang =
      typeof targetLanguage === 'string' && targetLanguage.trim()
        ? targetLanguage.trim().slice(0, 40)
        : 'Español';

    // 1. Instant primary path (~300ms via Google GTX / MyMemory)
    const fastOut = await fastTranslateText(safeText, lang);
    if (fastOut) {
      res.json({ translatedText: fastOut, targetLanguage: lang });
      return;
    }

    // 2. Fallback to Gemini with strict 8s timeout
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Translate the following movie/series/anime synopsis naturally into ${lang}. Return ONLY the translated text without quotes, labels, or explanations:\n\n${safeText}`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
          }
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Translation timeout')), 8000)
        )
      ]);
      const translatedText = (response.text ?? '').trim();
      if (!translatedText) {
        res.status(502).json({ error: 'No se pudo obtener la traducción.' });
        return;
      }
      res.json({ translatedText, targetLanguage: lang });
    } catch {
      res.status(500).json({ error: 'Error al traducir el texto.' });
    }
  });

  // 4b. CORS-Enabled WebVTT Subtitle Hosting (Memory-Bounded LRU + 2h TTL)
  const MAX_HOSTED_SUBTITLE_TRACKS = 60;
  const MAX_HOSTED_SUBTITLE_BYTES = 1024 * 1024;
  const HOSTED_SUBTITLE_TTL_MS = 2 * 60 * 60 * 1000;
  const hostedSubtitleTracks = new Map<string, { content: string; expiresAt: number }>();

  app.post('/api/subtitles/host', aiRouteLimiter, (req: Request, res: Response) => {
    const { trackId, srtOrVttContent } = req.body as {
      trackId?: string;
      srtOrVttContent?: string;
    };

    if (!srtOrVttContent || typeof srtOrVttContent !== 'string') {
      res.status(400).json({ error: 'Contenido de subtítulos vacío' });
      return;
    }
    if (Buffer.byteLength(srtOrVttContent, 'utf-8') > MAX_HOSTED_SUBTITLE_BYTES) {
      res.status(413).json({ error: 'El subtítulo excede el límite permitido (1 MB).' });
      return;
    }

    const now = Date.now();
    for (const [k, entry] of hostedSubtitleTracks.entries()) {
      if (entry.expiresAt <= now) hostedSubtitleTracks.delete(k);
    }
    while (hostedSubtitleTracks.size >= MAX_HOSTED_SUBTITLE_TRACKS) {
      const oldestKey = hostedSubtitleTracks.keys().next().value;
      if (!oldestKey) break;
      hostedSubtitleTracks.delete(oldestKey);
    }

    const cleanId = (typeof trackId === 'string' && trackId ? trackId : `sub-${now}`)
      .replace(/[^a-zA-Z0-9-_]/g, '-')
      .slice(0, 80);
    // Convert SRT comma timestamps (00:01:15,400) to WebVTT dot timestamps (00:01:15.400)
    const normalizedLines = srtOrVttContent
      .replace(/\r\n/g, '\n')
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    const vttPayload = normalizedLines.startsWith('WEBVTT')
      ? normalizedLines
      : `WEBVTT\n\n${normalizedLines}`;

    hostedSubtitleTracks.set(cleanId, {
      content: vttPayload,
      expiresAt: now + HOSTED_SUBTITLE_TTL_MS
    });
    res.json({
      trackId: cleanId,
      relativePath: `/api/subtitles/raw/${cleanId}.vtt`
    });
  });

  app.options('/api/subtitles/raw/:fileName', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.sendStatus(204);
  });

  app.get('/api/subtitles/raw/:fileName', (req: Request, res: Response) => {
    const rawName = (req.params.fileName || '')
      .replace(/\.(vtt|srt)$/i, '')
      .replace(/[^a-zA-Z0-9-_]/g, '')
      .slice(0, 80);
    const entry = hostedSubtitleTracks.get(rawName);
    const vttContent = entry && entry.expiresAt > Date.now() ? entry.content : null;
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (!vttContent) {
      res.send(`WEBVTT\n\n1\n00:00:01.000 --> 00:00:08.000\nSubtítulo externo sincronizado desde La App.\n`);
      return;
    }
    res.send(vttContent);
  });

  // 4c. Official VidSrc Latest Content JSON Feed Proxy (https://vidsrc.sh/vidsrc/docs/#latest)
  app.get('/api/vidsrc/latest', async (req: Request, res: Response) => {
    const store = loadStore();
    const activeDomain = store.activeDomain || 'vidsrc.sh';
    const type = req.query.type === 'tvshows' ? 'tvshows' : 'movies';
    const page = Math.max(1, Number(req.query.page) || 1);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const feedUrl = `https://${activeDomain}/${type}/latest/page-${page}.json`;
      const upstream = await fetch(feedUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0'
        }
      });
      clearTimeout(timeout);

      if (upstream.ok) {
        const data = (await upstream.json()) as {
          result?: Array<{
            imdb_id?: string;
            tmdb_id?: string;
            title?: string;
            embed_url?: string;
            quality?: string;
            time_added?: string;
          }>;
          pages?: number;
        };

        const items = (data.result || [])
          .filter(entry => entry.imdb_id && entry.imdb_id.startsWith('tt'))
          .slice(0, 12)
          .map(entry => ({
            imdbId: entry.imdb_id!,
            title: (entry.title || 'Título Reciente').replace(/\s+\d{4}$/, ''),
            year: (entry.title?.match(/(\d{4})$/) || [])[1] || '2025',
            type: type === 'tvshows' ? ('series' as const) : ('movie' as const),
            quality: entry.quality || '1080p',
            timeAdded: entry.time_added || '',
            posterUrl: `https://images.metahub.space/poster/medium/${entry.imdb_id}/img`
          }));

        res.json({ items, totalPages: data.pages || 1 });
        return;
      }
    } catch {
      // Fallback below
    }

    res.json({ items: [], totalPages: 1 });
  });

  // 5. Zero-Knowledge End-to-End Encrypted (E2EE) Multi-Device Sync API
  // The server ONLY stores opaque AES-256-GCM ciphertext blobs + scrypt-hashed write auth proofs.
  // No watch history, lists, domains, or PINs are ever stored in plaintext on the server.
  const VAULT_ID_REGEX = /^[a-z0-9][a-z0-9_-]{2,47}$/;
  const MAX_CIPHERTEXT_BYTES = 512 * 1024;

  const hashAuthProof = (proof: string, saltHex: string): string =>
    crypto.scryptSync(proof, saltHex, 32).toString('hex');

  const verifyAuthProof = (proof: string, saltHex: string, expectedHex: string): boolean => {
    try {
      const actual = Buffer.from(hashAuthProof(proof, saltHex), 'hex');
      const expected = Buffer.from(expectedHex, 'hex');
      if (actual.length !== expected.length) return false;
      return crypto.timingSafeEqual(actual, expected);
    } catch {
      return false;
    }
  };

  // Lookup vaultId from a 6-digit TV pairing code (rate-limited; NEVER grants decryption without the user's PIN)
  app.get('/api/vault/e2ee/lookup/:pairingCode', e2eeLookupLimiter, (req: Request, res: Response) => {
    const code = String(req.params.pairingCode || '').trim();
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Código TV inválido (debe tener 6 dígitos).' });
      return;
    }
    const store = loadStore();
    const vaults = store.encryptedVaults || {};
    const match = Object.values(vaults).find(v => v.pairingCode === code);
    if (!match) {
      res.status(404).json({ error: 'Código TV no encontrado. Activa Sync E2EE primero en tu dispositivo principal.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      vaultId: match.vaultId,
      version: match.version,
      updatedAt: match.updatedAt
    });
  });

  // Fetch opaque encrypted blob for local browser decryption
  app.get('/api/vault/e2ee/:vaultId', e2eeReadLimiter, (req: Request, res: Response) => {
    const vaultId = String(req.params.vaultId || '').trim().toLowerCase();
    if (!VAULT_ID_REGEX.test(vaultId)) {
      res.status(400).json({ error: 'ID de bóveda inválido (3-48 caracteres alfanuméricos).' });
      return;
    }
    const store = loadStore();
    const vaults = store.encryptedVaults || {};
    const vault = vaults[vaultId];
    res.setHeader('Cache-Control', 'no-store');
    if (!vault) {
      res.json({ exists: false, version: 0 });
      return;
    }
    res.json({
      exists: true,
      vaultId: vault.vaultId,
      pairingCode: vault.pairingCode,
      salt: vault.salt,
      iv: vault.iv,
      ciphertext: vault.ciphertext,
      version: vault.version,
      updatedAt: vault.updatedAt
    });
  });

  // Push a newly AES-256-GCM encrypted snapshot (blind storage, verified by domain-separated auth proof)
  app.post('/api/vault/e2ee/:vaultId', e2eeWriteLimiter, (req: Request, res: Response) => {
    const vaultId = String(req.params.vaultId || '').trim().toLowerCase();
    if (!VAULT_ID_REGEX.test(vaultId)) {
      res.status(400).json({ error: 'ID de bóveda inválido (usa 3-48 letras, números o guiones).' });
      return;
    }

    const authProof = String(req.header('x-vault-auth') || '').trim();
    if (!authProof || authProof.length < 16 || authProof.length > 256) {
      res.status(401).json({ error: 'Falta la prueba de autorización de la bóveda.' });
      return;
    }

    const { salt, iv, ciphertext, desiredPairingCode } = req.body as {
      salt?: unknown;
      iv?: unknown;
      ciphertext?: unknown;
      desiredPairingCode?: unknown;
    };

    if (
      typeof salt !== 'string' ||
      typeof iv !== 'string' ||
      typeof ciphertext !== 'string' ||
      salt.length < 12 ||
      salt.length > 64 ||
      iv.length < 12 ||
      iv.length > 64 ||
      ciphertext.length < 16 ||
      ciphertext.length > MAX_CIPHERTEXT_BYTES
    ) {
      res.status(400).json({ error: 'Paquete cifrado inválido o demasiado grande.' });
      return;
    }

    const store = loadStore();
    if (!store.encryptedVaults) {
      store.encryptedVaults = {};
    }

    const existing = store.encryptedVaults[vaultId];
    if (existing) {
      if (!verifyAuthProof(authProof, existing.authSalt, existing.authHash)) {
        res.status(401).json({
          error: 'Clave/PIN incorrecto para esta bóveda cifrada. Verifica tu clave para poder sincronizar.'
        });
        return;
      }
      existing.salt = salt;
      existing.iv = iv;
      existing.ciphertext = ciphertext;
      existing.version += 1;
      existing.updatedAt = new Date().toISOString();
      saveStore(store);

      res.json({
        ok: true,
        vaultId: existing.vaultId,
        pairingCode: existing.pairingCode,
        version: existing.version,
        updatedAt: existing.updatedAt
      });
      return;
    }

    // Create new blind encrypted vault (bounded vault count to prevent storage exhaustion)
    if (Object.keys(store.encryptedVaults).length >= 500) {
      res.status(507).json({ error: 'Límite de bóvedas alcanzado en este servidor.' });
      return;
    }
    const authSalt = crypto.randomBytes(16).toString('hex');
    const authHash = hashAuthProof(authProof, authSalt);
    const usedCodes = new Set(Object.values(store.encryptedVaults).map(v => v.pairingCode));
    let pairingCode =
      typeof desiredPairingCode === 'string' &&
      /^\d{6}$/.test(desiredPairingCode) &&
      !usedCodes.has(desiredPairingCode)
        ? desiredPairingCode
        : '';
    while (!pairingCode || usedCodes.has(pairingCode)) {
      pairingCode = String(crypto.randomInt(100000, 999999));
    }

    const created: BlindEncryptedVault = {
      vaultId,
      authSalt,
      authHash,
      pairingCode,
      salt,
      iv,
      ciphertext,
      version: 1,
      updatedAt: new Date().toISOString()
    };

    store.encryptedVaults[vaultId] = created;
    // Purge legacy plaintext account record for this key if one existed
    if (store.accounts && store.accounts[vaultId]) {
      delete store.accounts[vaultId];
    }
    saveStore(store);

    res.json({
      ok: true,
      vaultId: created.vaultId,
      pairingCode: created.pairingCode,
      version: created.version,
      updatedAt: created.updatedAt
    });
  });

  // 6. Live IMDb Search & Metadata Proxy
  app.get('/api/imdb/search', async (req: Request, res: Response) => {
    const query = ((req.query.q as string) || '').trim();
    if (!query) {
      res.json({ results: [] });
      return;
    }

    const ttMatch = query.match(/(tt\d{6,10})/i);
    const searchTerm = ttMatch ? ttMatch[1].toLowerCase() : query;
    const firstChar = searchTerm[0]?.toLowerCase() || 'a';

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const url = `https://v3.sg.media-imdb.com/suggestion/${encodeURIComponent(
        firstChar
      )}/${encodeURIComponent(searchTerm)}.json`;
      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
      });
      clearTimeout(timeout);

      if (!response.ok) {
        res.json({ results: [] });
        return;
      }

      const data = (await response.json()) as {
        d?: Array<{
          id: string;
          l: string;
          q?: string;
          qid?: string;
          y?: number;
          yr?: string;
          s?: string;
          i?: { imageUrl?: string };
        }>;
      };

      const items = (data.d || [])
        .filter(item => item.id && item.id.startsWith('tt'))
        .map(item => {
          const isSeries =
            item.qid === 'tvSeries' ||
            item.qid === 'tvMiniSeries' ||
            (item.q || '').toLowerCase().includes('series');
          return {
            imdbId: item.id,
            title: item.l,
            type: isSeries ? 'series' : 'movie',
            year: item.yr || (item.y ? String(item.y) : '2024'),
            cast: item.s || 'Reparto principal de IMDb',
            posterUrl: item.i?.imageUrl || '',
            imdbRating: '8.1',
            genres: isSeries ? ['Serie TV', 'Drama'] : ['Película', 'Cine'],
            runtime: isSeries ? '45m / ep' : '2h 10m',
            synopsis: `Título oficial verificado en IMDb (${item.id}). Protagonizado por ${
              item.s || 'reparto internacional'
            }. Listo para reproducción directa en El Sitio.`
          };
        });

      res.json({ results: items });
    } catch {
      res.json({ results: [] });
    }
  });

  // Canonical Official IMDb Genre Taxonomy (English IMDb ID -> Spanish UI Label)
  const IMDB_GENRE_EN_TO_ES: Record<string, string> = {
    Action: 'Acción',
    Adventure: 'Aventura',
    Animation: 'Animación',
    Biography: 'Biografía',
    Comedy: 'Comedia',
    Crime: 'Crimen',
    Documentary: 'Documental',
    Drama: 'Drama',
    Family: 'Familiar',
    Fantasy: 'Fantasía',
    History: 'Historia',
    Horror: 'Terror',
    Music: 'Música',
    Musical: 'Musical',
    Mystery: 'Misterio',
    Romance: 'Romance',
    'Sci-Fi': 'Ciencia Ficción',
    'Science Fiction': 'Ciencia Ficción',
    Sport: 'Deportes',
    Thriller: 'Thriller',
    War: 'Bélico',
    Western: 'Western'
  };

  const VALID_IMDB_GENRE_IDS = new Set<string>([
    'Action',
    'Adventure',
    'Animation',
    'Biography',
    'Comedy',
    'Crime',
    'Documentary',
    'Drama',
    'Family',
    'Fantasy',
    'History',
    'Horror',
    'Music',
    'Musical',
    'Mystery',
    'Romance',
    'Sci-Fi',
    'Sport',
    'Thriller',
    'War',
    'Western'
  ]);

  const IMDB_GENRE_ALIAS_TO_ES: Record<string, string> = {
    action: 'Acción',
    accion: 'Acción',
    acción: 'Acción',
    adventure: 'Aventura',
    aventura: 'Aventura',
    animation: 'Animación',
    animacion: 'Animación',
    animación: 'Animación',
    anime: 'Animación',
    biography: 'Biografía',
    biografia: 'Biografía',
    biografía: 'Biografía',
    comedy: 'Comedia',
    comedia: 'Comedia',
    crime: 'Crimen',
    crimen: 'Crimen',
    documentary: 'Documental',
    documental: 'Documental',
    drama: 'Drama',
    family: 'Familiar',
    familiar: 'Familiar',
    familia: 'Familiar',
    fantasy: 'Fantasía',
    fantasia: 'Fantasía',
    fantasía: 'Fantasía',
    history: 'Historia',
    historia: 'Historia',
    horror: 'Terror',
    terror: 'Terror',
    music: 'Música',
    musica: 'Música',
    música: 'Música',
    musical: 'Musical',
    mystery: 'Misterio',
    misterio: 'Misterio',
    romance: 'Romance',
    'sci-fi': 'Ciencia Ficción',
    'science fiction': 'Ciencia Ficción',
    'ciencia ficcion': 'Ciencia Ficción',
    'ciencia ficción': 'Ciencia Ficción',
    sport: 'Deportes',
    sports: 'Deportes',
    deportes: 'Deportes',
    deporte: 'Deportes',
    thriller: 'Thriller',
    suspense: 'Thriller',
    suspenso: 'Thriller',
    war: 'Bélico',
    belico: 'Bélico',
    bélico: 'Bélico',
    guerra: 'Bélico',
    western: 'Western'
  };

  const normalizeImdbGenresToEs = (rawGenres?: string[] | null): string[] => {
    if (!Array.isArray(rawGenres)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of rawGenres) {
      const cleaned = String(raw || '').trim();
      if (!cleaned) continue;
      const mapped =
        IMDB_GENRE_EN_TO_ES[cleaned] ||
        IMDB_GENRE_ALIAS_TO_ES[cleaned.toLowerCase()];
      if (mapped && !seen.has(mapped)) {
        seen.add(mapped);
        out.push(mapped);
      }
    }
    return out;
  };

  const IMDB_GQL_HEADERS: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-imdb-client-name': 'imdb-web-next-localized',
    'User-Agent':
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
  };

  app.get('/api/imdb/meta/:type/:imdbId', async (req: Request, res: Response) => {
    const { type, imdbId } = req.params;
    const cleanType = type === 'series' ? 'series' : 'movie';
    const cleanId = (imdbId || '').trim().toLowerCase();

    if (!/^tt\d{6,10}$/i.test(cleanId)) {
      res.status(400).json({ error: 'ID de IMDb inválido' });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);

      const cinemetaUrl = `https://v3-cinemeta.strem.io/meta/${cleanType}/${cleanId}.json`;
      const imdbSuggestUrl = `https://v3.sg.media-imdb.com/suggestion/x/${cleanId}.json?includeVideos=1`;
      const vidsrcMetaUrl =
        cleanType === 'series'
          ? `https://data.vidsrc.sh/api.php?type=tv&imdb=${cleanId}&season=1&episode=1`
          : `https://data.vidsrc.sh/api.php?type=movie&imdb=${cleanId}`;
      const extraGalleryUrl =
        cleanType === 'movie'
          ? `https://yts.lt/api/v2/movie_details.json?imdb_id=${cleanId}&with_images=true&with_cast=true`
          : `https://api.tvmaze.com/lookup/shows?imdb=${cleanId}`;

      const imdbGqlMetaQuery = `query { title(id: "${cleanId}") { ratingsSummary { aggregateRating } genres { genres { text } } } }`;

      const [cinemetaRes, imdbSugRes, vidsrcMetaRes, extraGalleryRes, imdbGqlMetaRes] =
        await Promise.all([
          fetch(cinemetaUrl, { signal: controller.signal }).catch(() => null),
          fetch(imdbSuggestUrl, { signal: controller.signal }).catch(() => null),
          fetch(vidsrcMetaUrl, {
            signal: controller.signal,
            headers: { Referer: 'https://stellarconductornexus.com/' }
          }).catch(() => null),
          fetch(extraGalleryUrl, {
            signal: controller.signal,
            headers: { 'User-Agent': 'Mozilla/5.0' }
          }).catch(() => null),
          fetch('https://api.graphql.imdb.com/', {
            method: 'POST',
            signal: controller.signal,
            headers: IMDB_GQL_HEADERS,
            body: JSON.stringify({ query: imdbGqlMetaQuery })
          }).catch(() => null)
        ]);
      clearTimeout(timeout);

      let officialImdbGenresEn: string[] = [];
      let officialImdbRating: string | null = null;
      if (imdbGqlMetaRes && imdbGqlMetaRes.ok) {
        try {
          const gqlData = (await imdbGqlMetaRes.json()) as {
            data?: {
              title?: {
                ratingsSummary?: { aggregateRating?: number | null };
                genres?: { genres?: Array<{ text?: string }> };
              };
            };
          };
          const rawList = gqlData.data?.title?.genres?.genres || [];
          officialImdbGenresEn = rawList
            .map(g => String(g?.text || '').trim())
            .filter(Boolean);
          const agg = gqlData.data?.title?.ratingsSummary?.aggregateRating;
          if (typeof agg === 'number' && Number.isFinite(agg) && agg > 0) {
            officialImdbRating = agg.toFixed(1);
          }
        } catch {
          // Fallback to Cinemeta metadata below
        }
      }

      const gallery: Array<{ url: string; caption: string; tag: string; isPoster?: boolean }> = [];
      const seenUrls = new Set<string>();
      const pushPhoto = (url: string | undefined, caption: string, tag: string, isPoster = false) => {
        if (!url || !url.startsWith('http')) return;
        const cleanUrl = url.trim();
        // Reject YTS ghost/default placeholder URLs returned when a movie has no slug (id: 0)
        if (/\/assets\/images\/movies\/\/(?:large|medium)-screenshot|\/assets\/images\/movies\/\/background/i.test(cleanUrl)) {
          return;
        }
        if (seenUrls.has(cleanUrl)) return;
        seenUrls.add(cleanUrl);
        gallery.push({ url: cleanUrl, caption, tag, isPoster });
      };

      let amazonPoster = '';
      let suggestTitle = '';
      let suggestYear = '';
      let suggestCast = '';
      if (imdbSugRes && imdbSugRes.ok) {
        const sugData = (await imdbSugRes.json()) as {
          d?: Array<{
            id?: string;
            l?: string;
            y?: number;
            yr?: string;
            s?: string;
            i?: { imageUrl?: string };
            v?: Array<{ l?: string; i?: { imageUrl?: string } }>;
          }>;
        };
        const match = (sugData.d || []).find(entry => entry.id?.toLowerCase() === cleanId);
        if (match) {
          amazonPoster =
            match.i?.imageUrl?.replace('_V1_.jpg', '_V1_UX600_.jpg') || match.i?.imageUrl || '';
          suggestTitle = match.l || '';
          suggestYear = match.yr || (match.y ? String(match.y) : '');
          suggestCast = match.s || '';

          if (Array.isArray(match.v)) {
            for (const vid of match.v) {
              const rawImg = vid.i?.imageUrl;
              if (rawImg) {
                const hdImg = rawImg.replace('_V1_.jpg', '_V1_UX900_.jpg');
                pushPhoto(hdImg, vid.l || 'Escena Oficial IMDb', 'IMDb Escena');
              }
            }
          }
        }
      }

      let tmdbBackdrop = '';
      if (vidsrcMetaRes && vidsrcMetaRes.ok) {
        const vsData = (await vidsrcMetaRes.json()) as { data?: { backdrop?: string } };
        tmdbBackdrop = vsData.data?.backdrop || '';
        if (tmdbBackdrop) {
          pushPhoto(tmdbBackdrop, 'Fotograma Principal HD', 'Fotograma HD');
        }
      }

      const data =
        cinemetaRes && cinemetaRes.ok
          ? ((await cinemetaRes.json()) as {
              meta?: {
                id: string;
                name: string;
                type: string;
                year?: string;
                releaseInfo?: string;
                imdbRating?: string;
                genres?: string[];
                runtime?: string;
                description?: string;
                director?: string[];
                writer?: string[];
                cast?: string[];
                poster?: string;
                background?: string;
                trailers?: Array<{ source?: string; type?: string }>;
                videos?: Array<{
                  season: number;
                  episode: number;
                  name?: string;
                  title?: string;
                  overview?: string;
                  thumbnail?: string;
                  released?: string;
                }>;
              };
            })
          : { meta: undefined };

      const m = data.meta;
      const seasonsMap: Record<
        number,
        Array<{ episode: number; title: string; overview?: string; duration?: string }>
      > = {};
      const allEpStills: Array<{ season: number; episode: number; title: string; thumb: string }> =
        [];
      const seenEpisodeKeys = new Set<string>();
      if (m && Array.isArray(m.videos)) {
        for (const v of m.videos) {
          const sNum = Number(v.season);
          const eNum = Number(v.episode);
          if (
            Number.isFinite(sNum) &&
            sNum > 0 &&
            Number.isFinite(eNum) &&
            eNum > 0
          ) {
            const dedupeKey = `${sNum}:${eNum}`;
            if (seenEpisodeKeys.has(dedupeKey)) continue;
            seenEpisodeKeys.add(dedupeKey);

            const epTitle = v.name || v.title || `Episodio ${eNum}`;
            if (!seasonsMap[sNum]) {
              seasonsMap[sNum] = [];
            }
            seasonsMap[sNum].push({
              episode: eNum,
              title: epTitle,
              overview: v.overview,
              duration: m.runtime || '50m'
            });

            if (v.thumbnail) {
              allEpStills.push({ season: sNum, episode: eNum, title: epTitle, thumb: v.thumbnail });
            }
          }
        }
      }

      const sortedSeasonNumbers = Object.keys(seasonsMap)
        .map(Number)
        .sort((a, b) => a - b);
      const orderedSeasons: Record<
        number,
        Array<{ episode: number; title: string; overview?: string; duration?: string }>
      > = {};
      for (const sNum of sortedSeasonNumbers) {
        orderedSeasons[sNum] = seasonsMap[sNum].sort((a, b) => a.episode - b.episode);
      }

      // Add extra real scene stills from YTS (movies) or TVMaze + Cinemeta Episodes (series)
      if (cleanType === 'movie') {
        if (extraGalleryRes && extraGalleryRes.ok) {
          try {
            const ytsData = (await extraGalleryRes.json()) as {
              data?: {
                movie?: {
                  id?: number;
                  imdb_code?: string;
                  slug?: string | null;
                  large_screenshot_image1?: string;
                  large_screenshot_image2?: string;
                  large_screenshot_image3?: string;
                  background_image_original?: string;
                };
              };
            };
            const ym = ytsData.data?.movie;
            const ytsMatchesExactMovie =
              Boolean(ym) &&
              Number(ym?.id) > 0 &&
              Boolean(ym?.slug && String(ym.slug).trim()) &&
              String(ym?.imdb_code || '').trim().toLowerCase() === cleanId;
            if (ym && ytsMatchesExactMovie) {
              pushPhoto(ym.large_screenshot_image1, 'Escena de la Película #1', 'Escena HD');
              pushPhoto(ym.large_screenshot_image2, 'Escena de la Película #2', 'Escena HD');
              pushPhoto(ym.large_screenshot_image3, 'Escena de la Película #3', 'Escena HD');
              pushPhoto(ym.background_image_original, 'Fondo Promocional Oficial', 'Arte Oficial');
            }
          } catch {
            // Ignore YTS parse failure
          }
        }

        if (m?.background) {
          pushPhoto(m.background, 'Fotograma Panorámico', 'Fotograma');
        }

        if (Array.isArray(m?.trailers)) {
          m.trailers.slice(0, 4).forEach((tr, idx) => {
            if (tr.source && /^[A-Za-z0-9_-]{8,15}$/.test(tr.source)) {
              pushPhoto(
                `https://i.ytimg.com/vi/${tr.source}/hqdefault.jpg`,
                `Fotograma de Avance Oficial #${idx + 1}`,
                'Tráiler HD'
              );
            }
          });
        }
      } else {
        // Series: evenly sample up to 8 iconic episode stills across all seasons (including later seasons!)
        if (allEpStills.length > 0) {
          const targetCount = Math.min(8, allEpStills.length);
          const step = Math.max(1, Math.floor(allEpStills.length / targetCount));
          for (let i = 0; i < allEpStills.length && gallery.length < 10; i += step) {
            const st = allEpStills[i];
            pushPhoto(
              st.thumb,
              `T${st.season}:E${st.episode} · ${st.title}`,
              `Temporada ${st.season}`
            );
          }
          // Always include the series finale still for authentic IMDb gallery feel
          const lastStill = allEpStills[allEpStills.length - 1];
          if (lastStill) {
            pushPhoto(
              lastStill.thumb,
              `T${lastStill.season}:E${lastStill.episode} · ${lastStill.title}`,
              `Temporada ${lastStill.season}`
            );
          }
        }

        // Also fetch official TVMaze promotional show stills if available
        if (extraGalleryRes && extraGalleryRes.ok) {
          try {
            const tvShow = (await extraGalleryRes.json()) as { id?: number };
            if (tvShow?.id) {
              const imgCtrl = new AbortController();
              const imgTimer = setTimeout(() => imgCtrl.abort(), 3500);
              const imgRes = await fetch(`https://api.tvmaze.com/shows/${tvShow.id}/images`, {
                signal: imgCtrl.signal
              }).catch(() => null);
              clearTimeout(imgTimer);
              if (imgRes && imgRes.ok) {
                const tvImgs = (await imgRes.json()) as Array<{
                  type?: string;
                  resolutions?: { original?: { url?: string }; medium?: { url?: string } };
                }>;
                const backgrounds = tvImgs
                  .filter(img => img.type === 'background' || img.type === 'banner')
                  .slice(0, 4);
                const posters = tvImgs.filter(img => img.type === 'poster').slice(0, 2);
                for (const b of backgrounds) {
                  pushPhoto(
                    b.resolutions?.original?.url || b.resolutions?.medium?.url,
                    'Imagen Promocional Oficial',
                    'Galería TV'
                  );
                }
                for (const p of posters) {
                  pushPhoto(
                    p.resolutions?.original?.url || p.resolutions?.medium?.url,
                    'Póster Alternativo Oficial',
                    'Póster',
                    true
                  );
                }
              }
            }
          } catch {
            // Ignore TVMaze gallery error
          }
        }
      }

      const finalPoster = resolveSafePosterUrl(cleanId, amazonPoster || m?.poster);
      const finalBackdrop =
        tmdbBackdrop ||
        m?.background ||
        amazonPoster ||
        `https://images.metahub.space/background/medium/${cleanId}/img`;

      pushPhoto(finalPoster, `Póster Oficial — ${m?.name || suggestTitle || cleanId}`, 'Póster IMDb', true);

      const firstTrailerId = Array.isArray(m?.trailers)
        ? m.trailers.find(
            tr => tr.source && /^[A-Za-z0-9_-]{8,15}$/.test(tr.source)
          )?.source
        : undefined;

      const resolvedGenresEs = normalizeImdbGenresToEs(
        officialImdbGenresEn.length > 0 ? officialImdbGenresEn : m?.genres
      );

      res.json({
        meta: {
          imdbId: m?.id || cleanId,
          title: m?.name || suggestTitle || `Título IMDb ${cleanId}`,
          type: cleanType,
          year: m?.releaseInfo || m?.year || suggestYear || '2024',
          imdbRating: officialImdbRating || m?.imdbRating || '8.1',
          genres:
            resolvedGenresEs.length > 0
              ? resolvedGenresEs
              : [cleanType === 'series' ? 'Drama' : 'Drama'],
          runtime: m?.runtime || (cleanType === 'series' ? '52m / ep' : '2h 10m'),
          synopsis:
            m?.description ||
            `Título oficial de IMDb (${cleanId}) protagonizado por ${suggestCast || 'reparto internacional'}. Disponible para reproducción inmediata con subtítulos en español.`,
          director: (m?.director || []).join(', '),
          writer: (m?.writer || []).slice(0, 6).join(', '),
          cast: (m?.cast || []).slice(0, 10).join(', ') || suggestCast || 'Reparto Oficial IMDb',
          posterUrl: finalPoster,
          backdropUrl: finalBackdrop,
          gallery: gallery.slice(0, 14),
          trailerYoutubeId: firstTrailerId,
          totalSeasons: sortedSeasonNumbers.length > 0 ? sortedSeasonNumbers.length : undefined,
          seasons: sortedSeasonNumbers.length > 0 ? orderedSeasons : undefined
        }
      });
    } catch {
      res.status(500).json({ error: 'No se pudo consultar metadatos de IMDb' });
    }
  });

  // 6B. Person Profile (Wikipedia Bio + IMDb Portrait + Cinemeta Filmography) & In-App Wikipedia Reader
  interface PersonProductionItem {
    imdbId: string;
    title: string;
    type: 'movie' | 'series';
    year: string;
    posterUrl: string;
    backdropUrl: string;
  }

  interface PersonProfileResponse {
    name: string;
    roleHint?: string;
    imdbPersonId?: string;
    photoUrl?: string;
    description?: string;
    biographySummary?: string;
    wikipediaUrl?: string;
    wikiTitle?: string;
    wikiLang?: 'es' | 'en' | 'pt';
    knownForHint?: string;
    productions: PersonProductionItem[];
  }

  interface WikiArticleSection {
    heading: string;
    level: number;
    paragraphs: string[];
  }

  interface WikiArticleResponse {
    title: string;
    lang: 'es' | 'en' | 'pt';
    wikipediaUrl: string;
    intro: string[];
    sections: WikiArticleSection[];
  }

  const personProfileCache = new Map<string, { expiresAt: number; data: PersonProfileResponse }>();
  const wikiArticleCache = new Map<string, { expiresAt: number; data: WikiArticleResponse }>();
  const PERSON_CACHE_TTL_MS = 1000 * 60 * 30;
  const ALLOWED_WIKI_LANGS = new Set(['es', 'en', 'pt']);

  interface WikiSummaryResult {
    title: string;
    lang: 'es' | 'en' | 'pt';
    description?: string;
    extract?: string;
    thumbnailUrl?: string;
    wikipediaUrl?: string;
  }

  async function fetchWikiSummaryForPerson(
    personName: string,
    preferredLang: 'es' | 'en' | 'pt',
    roleHint?: string
  ): Promise<WikiSummaryResult | null> {
    const langsToTry: Array<'es' | 'en' | 'pt'> =
      preferredLang === 'en' ? ['en', 'es'] : [preferredLang, 'en'];

    const isFilmRelevant = (desc?: string, extract?: string): boolean => {
      const combined = `${desc || ''} ${extract || ''}`.toLowerCase();
      return /(actor|actriz|actress|director|cine|film|pel[ií]cula|guionista|screenwriter|productor|producer|televisi[oó]n|television|serie|filmmaker|showrunner|animador|seiy[uū]|doblaje|cineasta|escritor|writer|comediante|comedian)/.test(
        combined
      );
    };

    const fetchRestSummary = async (
      lang: 'es' | 'en' | 'pt',
      pageTitle: string
    ): Promise<{
      type?: string;
      title?: string;
      description?: string;
      extract?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string }; mobile?: { page?: string } };
    } | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const slug = encodeURIComponent(pageTitle.trim().replace(/\s+/g, '_'));
        const res = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'CineStreamVault/1.0 (https://cinestream.local)',
            Accept: 'application/json'
          }
        });
        if (!res.ok) return null;
        return (await res.json()) as {
          type?: string;
          title?: string;
          description?: string;
          extract?: string;
          thumbnail?: { source?: string };
          content_urls?: { desktop?: { page?: string }; mobile?: { page?: string } };
        };
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const searchWikiTitle = async (
      lang: 'es' | 'en' | 'pt',
      query: string
    ): Promise<string | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          query
        )}&srlimit=5&format=json`;
        const res = await fetch(searchUrl, {
          signal: controller.signal,
          headers: { 'User-Agent': 'CineStreamVault/1.0 (https://cinestream.local)' }
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          query?: { search?: Array<{ title?: string; snippet?: string }> };
        };
        const hits = data.query?.search || [];
        if (hits.length === 0) return null;
        const filmHit = hits.find(h => isFilmRelevant(h.title, h.snippet));
        return (filmHit || hits[0])?.title || null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    for (const lang of langsToTry) {
      const direct = await fetchRestSummary(lang, personName);
      if (
        direct &&
        direct.type !== 'disambiguation' &&
        direct.extract &&
        isFilmRelevant(direct.description, direct.extract)
      ) {
        return {
          title: direct.title || personName,
          lang,
          description: direct.description,
          extract: direct.extract,
          thumbnailUrl: direct.thumbnail?.source,
          wikipediaUrl:
            direct.content_urls?.desktop?.page ||
            `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(
              (direct.title || personName).replace(/\s+/g, '_')
            )}`
        };
      }

      // Disambiguation or non-film match -> search with cinema role context
      const roleKeywords =
        lang === 'es'
          ? roleHint === 'director'
            ? 'director cine'
            : 'actor cine'
          : lang === 'pt'
          ? roleHint === 'director'
            ? 'diretor cinema'
            : 'ator cinema'
          : roleHint === 'director'
          ? 'film director'
          : 'actor film';
      const searchedTitle = await searchWikiTitle(lang, `${personName} ${roleKeywords}`);
      if (searchedTitle) {
        const refined = await fetchRestSummary(lang, searchedTitle);
        if (refined && refined.type !== 'disambiguation' && refined.extract) {
          return {
            title: refined.title || searchedTitle,
            lang,
            description: refined.description,
            extract: refined.extract,
            thumbnailUrl: refined.thumbnail?.source,
            wikipediaUrl:
              refined.content_urls?.desktop?.page ||
              `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(
                (refined.title || searchedTitle).replace(/\s+/g, '_')
              )}`
          };
        }
      }

      // If direct page existed and wasn't disambiguation, accept it even if keywords didn't match
      if (direct && direct.type !== 'disambiguation' && direct.extract) {
        return {
          title: direct.title || personName,
          lang,
          description: direct.description,
          extract: direct.extract,
          thumbnailUrl: direct.thumbnail?.source,
          wikipediaUrl:
            direct.content_urls?.desktop?.page ||
            `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(
              (direct.title || personName).replace(/\s+/g, '_')
            )}`
        };
      }
    }

    return null;
  }

  app.get('/api/person/profile', async (req: Request, res: Response) => {
    const rawName = String(req.query.name || '').trim();
    const rawLang = String(req.query.lang || 'es').trim().toLowerCase();
    const roleHint = String(req.query.role || '').trim().toLowerCase();

    if (rawName.length < 2 || rawName.length > 120) {
      res.status(400).json({ error: 'Nombre de persona inválido' });
      return;
    }

    const lang = (ALLOWED_WIKI_LANGS.has(rawLang) ? rawLang : 'es') as 'es' | 'en' | 'pt';
    const cacheKey = `${lang}:${roleHint}:${rawName.toLowerCase()}`;
    const cached = personProfileCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    try {
      const normalizedAsciiFirst =
        rawName
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')[0] || 'a';
      const encodedName = encodeURIComponent(rawName);

      const fetchJsonSafe = async <T,>(url: string, timeoutMs = 5500): Promise<T | null> => {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), timeoutMs);
        try {
          const response = await fetch(url, {
            signal: ctrl.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
          });
          if (!response.ok) return null;
          return (await response.json()) as T;
        } catch {
          return null;
        } finally {
          clearTimeout(t);
        }
      };

      const [wiki, imdbSug, cinemetaMovies, cinemetaSeries] = await Promise.all([
        fetchWikiSummaryForPerson(rawName, lang, roleHint),
        fetchJsonSafe<{
          d?: Array<{
            id?: string;
            l?: string;
            s?: string;
            i?: { imageUrl?: string };
          }>;
        }>(
          `https://v3.sg.media-imdb.com/suggestion/${encodeURIComponent(
            normalizedAsciiFirst
          )}/${encodedName}.json`
        ),
        fetchJsonSafe<{
          metas?: Array<{
            id?: string;
            name?: string;
            type?: string;
            releaseInfo?: string;
            year?: string;
            poster?: string;
          }>;
        }>(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodedName}.json`),
        fetchJsonSafe<{
          metas?: Array<{
            id?: string;
            name?: string;
            type?: string;
            releaseInfo?: string;
            year?: string;
            poster?: string;
          }>;
        }>(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodedName}.json`)
      ]);

      const personMatch = (imdbSug?.d || []).find(entry => entry.id?.startsWith('nm'));
      const imdbPhoto = personMatch?.i?.imageUrl
        ? personMatch.i.imageUrl.replace('_V1_.jpg', '_V1_UX500_.jpg')
        : undefined;

      const seenImdbIds = new Set<string>();
      const productions: PersonProductionItem[] = [];
      const addMeta = (
        meta: {
          id?: string;
          name?: string;
          releaseInfo?: string;
          year?: string;
          poster?: string;
        },
        mediaType: 'movie' | 'series'
      ) => {
        const imdbId = (meta.id || '').trim().toLowerCase();
        if (!/^tt\d{6,10}$/i.test(imdbId) || !meta.name) return;
        if (seenImdbIds.has(imdbId)) return;
        seenImdbIds.add(imdbId);
        const yearStr = String(meta.releaseInfo || meta.year || '').trim() || 'IMDb';
        productions.push({
          imdbId,
          title: meta.name.trim(),
          type: mediaType,
          year: yearStr,
          posterUrl: resolveSafePosterUrl(imdbId, meta.poster),
          backdropUrl: `https://images.metahub.space/background/medium/${imdbId}/img`
        });
      };

      const movieMetas = cinemetaMovies?.metas || [];
      const seriesMetas = cinemetaSeries?.metas || [];

      // Interleave / combine movies and series cleanly, avoiding self-biographical docs dominating top slots
      const lowerName = rawName.toLowerCase();
      const sortMetaList = <T extends { name?: string }>(arr: T[]): T[] => {
        return [...arr].sort((a, b) => {
          const aSelfDoc = (a.name || '').toLowerCase().includes(lowerName) ? 1 : 0;
          const bSelfDoc = (b.name || '').toLowerCase().includes(lowerName) ? 1 : 0;
          return aSelfDoc - bSelfDoc;
        });
      };

      for (const m of sortMetaList(movieMetas).slice(0, 18)) {
        addMeta(m, 'movie');
      }
      for (const s of sortMetaList(seriesMetas).slice(0, 14)) {
        addMeta(s, 'series');
      }

      const payload: PersonProfileResponse = {
        name: wiki?.title || personMatch?.l || rawName,
        roleHint: roleHint || undefined,
        imdbPersonId: personMatch?.id,
        photoUrl: imdbPhoto || wiki?.thumbnailUrl,
        description: wiki?.description,
        biographySummary: wiki?.extract,
        wikipediaUrl: wiki?.wikipediaUrl,
        wikiTitle: wiki?.title,
        wikiLang: wiki?.lang,
        knownForHint: personMatch?.s,
        productions
      };

      personProfileCache.set(cacheKey, {
        expiresAt: Date.now() + PERSON_CACHE_TTL_MS,
        data: payload
      });
      res.json(payload);
    } catch {
      res.status(500).json({ error: 'No se pudo cargar la ficha de esta persona.' });
    }
  });

  app.get('/api/person/wiki-article', async (req: Request, res: Response) => {
    const rawTitle = String(req.query.title || '').trim();
    const rawLang = String(req.query.lang || 'es').trim().toLowerCase();

    if (rawTitle.length < 2 || rawTitle.length > 160) {
      res.status(400).json({ error: 'Título de Wikipedia inválido' });
      return;
    }

    const lang = (ALLOWED_WIKI_LANGS.has(rawLang) ? rawLang : 'es') as 'es' | 'en' | 'pt';
    const cacheKey = `${lang}:${rawTitle.toLowerCase()}`;
    const cached = wikiArticleCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exsectionformat=wiki&redirects=1&titles=${encodeURIComponent(
        rawTitle
      )}&format=json`;
      const response = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'CineStreamVault/1.0 (https://cinestream.local)' }
      });
      clearTimeout(timer);

      if (!response.ok) {
        res.status(502).json({ error: 'No se pudo obtener el artículo de Wikipedia.' });
        return;
      }

      const data = (await response.json()) as {
        query?: {
          pages?: Record<
            string,
            { pageid?: number; title?: string; extract?: string; missing?: string }
          >;
        };
      };

      const page = Object.values(data.query?.pages || {})[0];
      if (!page || !page.extract) {
        res.status(404).json({ error: 'Artículo de Wikipedia no encontrado.' });
        return;
      }

      const SKIP_HEADINGS = new Set([
        'referencias',
        'enlaces externos',
        'véase también',
        'notas',
        'bibliografía',
        'references',
        'external links',
        'see also',
        'notes',
        'further reading',
        'referências',
        'ligações externas',
        'ver também'
      ]);

      const lines = page.extract.split('\n');
      const intro: string[] = [];
      const sections: WikiArticleSection[] = [];
      let currentSection: WikiArticleSection | null = null;
      let skipCurrent = false;

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;
        const headingMatch = line.match(/^(={2,4})\s*(.+?)\s*\1$/);
        if (headingMatch) {
          const level = headingMatch[1].length;
          const headingText = headingMatch[2].trim();
          if (SKIP_HEADINGS.has(headingText.toLowerCase())) {
            skipCurrent = true;
            currentSection = null;
          } else {
            skipCurrent = false;
            currentSection = { heading: headingText, level, paragraphs: [] };
            sections.push(currentSection);
          }
          continue;
        }
        if (skipCurrent) continue;
        if (!currentSection) {
          intro.push(line);
        } else {
          currentSection.paragraphs.push(line);
        }
      }

      const cleanSections = sections.filter(s => s.paragraphs.length > 0);
      const resolvedTitle = page.title || rawTitle;
      const articlePayload: WikiArticleResponse = {
        title: resolvedTitle,
        lang,
        wikipediaUrl: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(
          resolvedTitle.replace(/\s+/g, '_')
        )}`,
        intro,
        sections: cleanSections
      };

      wikiArticleCache.set(cacheKey, {
        expiresAt: Date.now() + PERSON_CACHE_TTL_MS,
        data: articlePayload
      });
      res.json(articlePayload);
    } catch {
      res.status(500).json({ error: 'Error consultando Wikipedia.' });
    }
  });

  // 6C. Live Upcoming Episodes & Airing Anime Calendar (TVMaze + AniList GraphQL)
  interface CalendarFollowedItem {
    imdbId: string;
    showTitle: string;
    status: string;
    season: number;
    episode: number;
    episodeTitle: string;
    airDate: string;
    airStamp?: string;
    isUpcoming: boolean;
    posterUrl: string;
    network?: string;
  }

  interface CalendarAnimeItem {
    anilistId: number;
    title: string;
    romajiTitle: string;
    episode: number;
    airingAt: number;
    posterUrl: string;
    genres: string[];
    score: string;
  }

  const calendarAnimeCache: { expiresAt: number; items: CalendarAnimeItem[] } = {
    expiresAt: 0,
    items: []
  };
  const calendarShowCache = new Map<string, { expiresAt: number; item: CalendarFollowedItem | null }>();
  const CALENDAR_CACHE_TTL_MS = 1000 * 60 * 20;

  async function fetchUpcomingAnimeSchedule(): Promise<CalendarAnimeItem[]> {
    if (calendarAnimeCache.expiresAt > Date.now() && calendarAnimeCache.items.length > 0) {
      return calendarAnimeCache.items;
    }
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const weekEndSec = nowSec + 7 * 24 * 60 * 60;
      const query = `
        query ($start: Int, $end: Int) {
          Page(page: 1, perPage: 18) {
            airingSchedules(airingAt_greater: $start, airingAt_lesser: $end, sort: TIME) {
              airingAt
              episode
              media {
                id
                isAdult
                averageScore
                genres
                title { english romaji }
                coverImage { large }
              }
            }
          }
        }
      `;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5500);
      const res = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables: { start: nowSec, end: weekEndSec } })
      });
      clearTimeout(timer);
      if (!res.ok) return calendarAnimeCache.items;

      const data = (await res.json()) as {
        data?: {
          Page?: {
            airingSchedules?: Array<{
              airingAt: number;
              episode: number;
              media?: {
                id: number;
                isAdult?: boolean;
                averageScore?: number;
                genres?: string[];
                title?: { english?: string; romaji?: string };
                coverImage?: { large?: string };
              };
            }>;
          };
        };
      };

      const seenAnime = new Set<number>();
      const items: CalendarAnimeItem[] = [];
      for (const sch of data.data?.Page?.airingSchedules || []) {
        const m = sch.media;
        if (!m || m.isAdult || seenAnime.has(m.id)) continue;
        seenAnime.add(m.id);
        const displayTitle = m.title?.english || m.title?.romaji || `Anime #${m.id}`;
        items.push({
          anilistId: m.id,
          title: displayTitle,
          romajiTitle: m.title?.romaji || displayTitle,
          episode: sch.episode,
          airingAt: sch.airingAt,
          posterUrl: m.coverImage?.large || '',
          genres: Array.isArray(m.genres) ? m.genres.slice(0, 3) : [],
          score: m.averageScore ? (m.averageScore / 10).toFixed(1) : '8.0'
        });
        if (items.length >= 12) break;
      }

      calendarAnimeCache.items = items;
      calendarAnimeCache.expiresAt = Date.now() + CALENDAR_CACHE_TTL_MS;
      return items;
    } catch {
      return calendarAnimeCache.items;
    }
  }

  async function fetchTvMazeShowRelease(imdbId: string): Promise<CalendarFollowedItem | null> {
    const cleanId = imdbId.trim().toLowerCase();
    if (!/^tt\d{6,10}$/i.test(cleanId)) return null;
    const cached = calendarShowCache.get(cleanId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.item;
    }

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(
        `https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(cleanId)}`,
        { signal: ctrl.signal, headers: { 'User-Agent': 'CineStreamVault/1.0' } }
      );
      clearTimeout(timer);
      if (!res.ok) {
        calendarShowCache.set(cleanId, { expiresAt: Date.now() + CALENDAR_CACHE_TTL_MS, item: null });
        return null;
      }

      const show = (await res.json()) as {
        name?: string;
        status?: string;
        image?: { medium?: string; original?: string };
        network?: { name?: string };
        webChannel?: { name?: string };
        _links?: {
          nextepisode?: { href?: string };
          previousepisode?: { href?: string };
        };
      };

      const nextHref = show._links?.nextepisode?.href;
      const prevHref = show._links?.previousepisode?.href;
      const epHref = nextHref || prevHref;
      if (!epHref || !epHref.startsWith('https://api.tvmaze.com/')) {
        calendarShowCache.set(cleanId, { expiresAt: Date.now() + CALENDAR_CACHE_TTL_MS, item: null });
        return null;
      }

      const epCtrl = new AbortController();
      const epTimer = setTimeout(() => epCtrl.abort(), 4000);
      const epRes = await fetch(epHref, {
        signal: epCtrl.signal,
        headers: { 'User-Agent': 'CineStreamVault/1.0' }
      });
      clearTimeout(epTimer);
      if (!epRes.ok) {
        calendarShowCache.set(cleanId, { expiresAt: Date.now() + CALENDAR_CACHE_TTL_MS, item: null });
        return null;
      }

      const ep = (await epRes.json()) as {
        name?: string;
        season?: number;
        number?: number;
        airdate?: string;
        airstamp?: string;
      };

      if (!ep.airdate || !ep.season || !ep.number) {
        calendarShowCache.set(cleanId, { expiresAt: Date.now() + CALENDAR_CACHE_TTL_MS, item: null });
        return null;
      }

      const item: CalendarFollowedItem = {
        imdbId: cleanId,
        showTitle: show.name || cleanId,
        status: show.status || 'Running',
        season: ep.season,
        episode: ep.number,
        episodeTitle: ep.name || `Episodio ${ep.number}`,
        airDate: ep.airdate,
        airStamp: ep.airstamp,
        isUpcoming: Boolean(nextHref),
        posterUrl:
          show.image?.medium || `https://images.metahub.space/poster/medium/${cleanId}/img`,
        network: show.network?.name || show.webChannel?.name
      };

      calendarShowCache.set(cleanId, { expiresAt: Date.now() + CALENDAR_CACHE_TTL_MS, item });
      return item;
    } catch {
      return null;
    }
  }

  app.get('/api/calendar/upcoming', async (req: Request, res: Response) => {
    const rawIds = String(req.query.ids || '')
      .split(',')
      .map(s => s.trim().toLowerCase())
      .filter(s => /^tt\d{6,10}$/i.test(s))
      .slice(0, 12);

    try {
      const [followedResults, airingAnimeSchedule] = await Promise.all([
        Promise.all(rawIds.map(id => fetchTvMazeShowRelease(id))),
        fetchUpcomingAnimeSchedule()
      ]);

      const followedSchedule = followedResults
        .filter((entry): entry is CalendarFollowedItem => Boolean(entry))
        .sort((a, b) => {
          if (a.isUpcoming !== b.isUpcoming) return a.isUpcoming ? -1 : 1;
          const aTime = new Date(a.airStamp || a.airDate).getTime();
          const bTime = new Date(b.airStamp || b.airDate).getTime();
          return a.isUpcoming ? aTime - bTime : bTime - aTime;
        });

      res.json({
        followedSchedule,
        airingAnimeSchedule
      });
    } catch {
      res.json({ followedSchedule: [], airingAnimeSchedule: [] });
    }
  });

  // 6D. Live Paginated Home & Streaming Platforms Catalog Engine (Cinemeta + 7 Streaming Platforms)
  interface LiveCatalogItem {
    imdbId: string;
    title: string;
    type: 'movie' | 'series';
    year: string;
    imdbRating: string;
    genres: string[];
    runtime: string;
    synopsis: string;
    cast: string;
    director?: string;
    posterUrl: string;
    backdropUrl: string;
    streamingService?:
      | 'Netflix'
      | 'Disney+'
      | 'Prime Video'
      | 'Max'
      | 'Apple TV+'
      | 'Hulu'
      | 'Paramount+';
    accentTone: 'amber' | 'teal' | 'crimson' | 'indigo' | 'emerald' | 'slate';
    streamQuality?: string;
  }

  type StreamingPlatformName =
    | 'Netflix'
    | 'Disney+'
    | 'Prime Video'
    | 'Max'
    | 'Apple TV+'
    | 'Hulu'
    | 'Paramount+';

  const PLATFORM_ADDON_CODES: Record<StreamingPlatformName, string> = {
    Netflix: 'nfx',
    'Disney+': 'dnp',
    'Prime Video': 'amp',
    Max: 'hbm',
    'Apple TV+': 'atp',
    Hulu: 'hlu',
    'Paramount+': 'pmp'
  };

  const EN_GENRE_TO_ES: Record<string, string> = IMDB_GENRE_EN_TO_ES;

  type RawCinemetaItem = {
    id?: string;
    name?: string;
    type?: string;
    releaseInfo?: string;
    year?: string | number;
    imdbRating?: string | number;
    genres?: string[];
    runtime?: string;
    description?: string;
    cast?: string[];
    director?: string[];
    poster?: string;
    background?: string;
  };

  const CATALOG_FEED_TTL_MS = 1000 * 60 * 25;

  const platformPoolCache = new Map<
    string,
    { expiresAt: number; movies: LiveCatalogItem[]; series: LiveCatalogItem[] }
  >();

  const globalFeedCache = new Map<
    string,
    {
      expiresAt: number;
      items: LiveCatalogItem[];
      nextUpstreamPage: number;
      exhausted: boolean;
    }
  >();

  const mapRawMetaToCatalogItem = (
    raw: RawCinemetaItem,
    fallbackType: 'movie' | 'series',
    platform?: StreamingPlatformName
  ): LiveCatalogItem | null => {
    const imdbId = String(raw.id || '').trim().toLowerCase();
    const title = String(raw.name || '').trim();
    if (!/^tt\d{6,10}$/i.test(imdbId) || !title) return null;

    const itemType: 'movie' | 'series' =
      raw.type === 'series' ? 'series' : raw.type === 'movie' ? 'movie' : fallbackType;
    const rawYear = String(raw.releaseInfo || raw.year || '').trim();
    const yearMatch = rawYear.match(/\d{4}/);
    const year = yearMatch ? yearMatch[0] : '2025';

    const numericRating = parseFloat(String(raw.imdbRating || ''));
    const imdbRating =
      Number.isFinite(numericRating) && numericRating > 0 && numericRating <= 10
        ? numericRating.toFixed(1)
        : 'Nuevo';

    const genresEs = normalizeImdbGenresToEs(raw.genres).slice(0, 5);

    if (genresEs.length === 0) {
      genresEs.push('Drama');
    }

    const posterUrl = resolveSafePosterUrl(imdbId, raw.poster);
    const backdropUrl =
      raw.background && /^https?:\/\//i.test(raw.background)
        ? raw.background
        : `https://images.metahub.space/background/medium/${imdbId}/img`;

    const castStr = Array.isArray(raw.cast) && raw.cast.length > 0
      ? raw.cast.slice(0, 6).join(', ')
      : 'Reparto IMDb';

    return {
      imdbId,
      title,
      type: itemType,
      year,
      imdbRating,
      genres: genresEs,
      runtime: raw.runtime || (itemType === 'series' ? '48m / ep' : '2h 00m'),
      synopsis:
        (raw.description || '').trim() ||
        `${title} (${year}) listo para ver directamente en El Sitio con ficha completa de IMDb.`,
      cast: castStr,
      director: Array.isArray(raw.director) && raw.director.length > 0
        ? raw.director.slice(0, 3).join(', ')
        : undefined,
      posterUrl,
      backdropUrl,
      streamingService: platform,
      accentTone: 'amber'
    };
  };

  async function fetchCinemetaListSafe(
    url: string,
    fallbackType: 'movie' | 'series',
    platform?: StreamingPlatformName
  ): Promise<LiveCatalogItem[]> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5500);
    try {
      const response = await fetch(url, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'CineStreamVault/1.0' }
      });
      if (!response.ok) return [];
      const data = (await response.json()) as { metas?: RawCinemetaItem[] };
      const out: LiveCatalogItem[] = [];
      const seen = new Set<string>();
      for (const raw of data.metas || []) {
        const mapped = mapRawMetaToCatalogItem(raw, fallbackType, platform);
        if (mapped && !seen.has(mapped.imdbId)) {
          seen.add(mapped.imdbId);
          out.push(mapped);
        }
      }
      return out;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async function getStreamingPlatformPool(
    platform: StreamingPlatformName
  ): Promise<{ movies: LiveCatalogItem[]; series: LiveCatalogItem[] }> {
    const cached = platformPoolCache.get(platform);
    if (cached && cached.expiresAt > Date.now()) {
      return { movies: cached.movies, series: cached.series };
    }

    const code = PLATFORM_ADDON_CODES[platform];
    const base = 'https://7a82163c306e-stremio-netflix-catalog-addon.baby-beamup.club';
    const [movies, series] = await Promise.all([
      fetchCinemetaListSafe(`${base}/catalog/movie/${code}.json`, 'movie', platform),
      fetchCinemetaListSafe(`${base}/catalog/series/${code}.json`, 'series', platform)
    ]);

    platformPoolCache.set(platform, {
      expiresAt: Date.now() + CATALOG_FEED_TTL_MS,
      movies,
      series
    });
    return { movies, series };
  }

  const interleaveLists = (...lists: LiveCatalogItem[][]): LiveCatalogItem[] => {
    const maxLen = Math.max(0, ...lists.map(l => l.length));
    const merged: LiveCatalogItem[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < maxLen; i++) {
      for (const list of lists) {
        const item = list[i];
        if (item && !seen.has(item.imdbId)) {
          seen.add(item.imdbId);
          merged.push(item);
        }
      }
    }
    return merged;
  };

  const vidsrcInfoCache = new Map<
    string,
    {
      expiresAt: number;
      payload: {
        available: boolean;
        quality: string | null;
        totalSeasons?: number;
        totalEpisodes?: number;
        seasons?: Array<{
          season: number;
          episodes: number;
          first_episode: number;
          last_episode: number;
          quality?: string;
        }>;
        timeAdded?: string | null;
        sourceDomain: string;
      };
    }
  >();

  const cinemetaSingleMetaCache = new Map<
    string,
    { expiresAt: number; item: LiveCatalogItem | null }
  >();

  const getPreferredOfficialVidsrcHosts = (): string[] => {
    const store = loadStore();
    const live = officialDirectoryCache?.live?.length
      ? officialDirectoryCache.live
      : ['vidsrc.sh', 'vidsrc2.ru', 'vidsrc.ir'];
    const ordered: string[] = [];
    if (store.activeDomain && live.includes(store.activeDomain)) {
      ordered.push(store.activeDomain);
    }
    for (const d of live) {
      if (!ordered.includes(d)) ordered.push(d);
    }
    return ordered.slice(0, 3);
  };

  async function fetchCinemetaSingleItem(
    type: 'movie' | 'series',
    imdbId: string,
    streamQuality?: string
  ): Promise<LiveCatalogItem | null> {
    const cacheKey = `${type}:${imdbId}`;
    const cached = cinemetaSingleMetaCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.item ? { ...cached.item, streamQuality: streamQuality || cached.item.streamQuality } : null;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2800);
    try {
      const res = await fetch(`https://v3-cinemeta.strem.io/meta/${type}/${imdbId}.json`, {
        signal: ctrl.signal,
        headers: { 'User-Agent': 'CineStreamVault/1.0' }
      });
      if (!res.ok) {
        cinemetaSingleMetaCache.set(cacheKey, { expiresAt: Date.now() + 1000 * 60 * 60, item: null });
        return null;
      }
      const data = (await res.json()) as { meta?: RawCinemetaItem };
      const raw = data?.meta;
      // Require an official poster and real title so obscure empty titles never clutter Inicio
      if (!raw || !raw.name || !raw.poster || !/^https?:\/\//i.test(String(raw.poster))) {
        cinemetaSingleMetaCache.set(cacheKey, { expiresAt: Date.now() + 1000 * 60 * 60, item: null });
        return null;
      }
      const mapped = mapRawMetaToCatalogItem({ ...raw, id: imdbId }, type);
      if (!mapped) {
        cinemetaSingleMetaCache.set(cacheKey, { expiresAt: Date.now() + 1000 * 60 * 60, item: null });
        return null;
      }
      const finalItem: LiveCatalogItem = {
        ...mapped,
        streamQuality: streamQuality || mapped.streamQuality
      };
      cinemetaSingleMetaCache.set(cacheKey, {
        expiresAt: Date.now() + 1000 * 60 * 60 * 6,
        item: finalItem
      });
      return finalItem;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchVidsrcLatestFeedPage(
    kind: 'movies' | 'tvshows' | 'episodes',
    pageNum: number
  ): Promise<
    Array<{
      imdbId: string;
      quality?: string;
    }>
  > {
    const hosts = getPreferredOfficialVidsrcHosts();
    for (const host of hosts) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3800);
      try {
        const res = await fetch(`https://${host}/${kind}/latest/page-${pageNum}.json`, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'CineStreamVault/1.0', Accept: 'application/json' }
        });
        clearTimeout(timer);
        if (!res.ok) continue;
        const json = (await res.json()) as {
          result?: Array<{ imdb_id?: string; quality?: string }>;
        };
        const rows = Array.isArray(json?.result) ? json.result : [];
        const seen = new Set<string>();
        const out: Array<{ imdbId: string; quality?: string }> = [];
        for (const r of rows) {
          const id = String(r?.imdb_id || '').trim().toLowerCase();
          if (!/^tt\d{6,10}$/.test(id) || seen.has(id)) continue;
          seen.add(id);
          const q = typeof r.quality === 'string' && r.quality.trim() ? r.quality.trim() : undefined;
          out.push({ imdbId: id, quality: q });
        }
        if (out.length > 0) return out;
      } catch {
        clearTimeout(timer);
      }
    }
    return [];
  }

  // Live availability + quality check endpoint powered by official El Sitio /info/*.json
  app.get('/api/vidsrc/info/:type/:imdbId', async (req: Request, res: Response) => {
    const rawType = String(req.params.type || '').toLowerCase();
    const normalizedType: 'movie' | 'tv' = rawType === 'tv' || rawType === 'series' ? 'tv' : 'movie';
    const imdbId = String(req.params.imdbId || '').trim().toLowerCase();

    if (!/^tt\d{6,10}$/.test(imdbId)) {
      res.status(400).json({ error: 'IMDb ID inválido' });
      return;
    }

    const cacheKey = `${normalizedType}:${imdbId}`;
    const cached = vidsrcInfoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json(cached.payload);
      return;
    }

    const hosts = getPreferredOfficialVidsrcHosts();
    for (const host of hosts) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const upstream = await fetch(`https://${host}/info/${normalizedType}/${imdbId}.json`, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'CineStreamVault/1.0', Accept: 'application/json' }
        });
        clearTimeout(timer);

        if (upstream.status === 404) {
          const payload = {
            available: false,
            quality: null,
            sourceDomain: host
          };
          vidsrcInfoCache.set(cacheKey, { expiresAt: Date.now() + 1000 * 60 * 5, payload });
          res.json(payload);
          return;
        }

        if (!upstream.ok) continue;

        const data = (await upstream.json()) as {
          status_code?: number;
          quality?: string;
          total_episodes?: number;
          time_added?: string;
          seasons?: Array<{
            season: number;
            episodes: number;
            first_episode: number;
            last_episode: number;
            quality?: string;
          }>;
        };

        const seasonsArr = Array.isArray(data.seasons) ? data.seasons : undefined;
        const payload = {
          available: data.status_code !== 404,
          quality: typeof data.quality === 'string' && data.quality.trim() ? data.quality.trim() : null,
          totalSeasons: seasonsArr ? seasonsArr.length : undefined,
          totalEpisodes: typeof data.total_episodes === 'number' ? data.total_episodes : undefined,
          seasons: seasonsArr,
          timeAdded: typeof data.time_added === 'string' ? data.time_added : null,
          sourceDomain: host
        };
        vidsrcInfoCache.set(cacheKey, { expiresAt: Date.now() + 1000 * 60 * 10, payload });
        res.json(payload);
        return;
      } catch {
        clearTimeout(timer);
      }
    }

    res.json({ available: null, quality: null, sourceDomain: hosts[0] || 'vidsrc.sh' });
  });

  async function fetchGlobalCategoryPage(
    category: string,
    pageIndex: number
  ): Promise<LiveCatalogItem[]> {
    const skip = pageIndex * 50;
    const skipSuffix = skip > 0 ? `/skip=${skip}` : '';
    const genreSkipSuffix = skip > 0 ? `&skip=${skip}` : '';
    const base = 'https://v3-cinemeta.strem.io/catalog';
    const currentYear = Math.min(new Date().getFullYear(), 2026);

    switch (category) {
      case 'social_trending_movies':
      case 'trending_movies':
        return fetchCinemetaListSafe(`${base}/movie/top${skipSuffix}.json`, 'movie');

      case 'social_trending_series':
      case 'trending_series':
        return fetchCinemetaListSafe(`${base}/series/top${skipSuffix}.json`, 'series');

      case 'new_releases_movies': {
        const [latestEntries, yNow, yPrev] = await Promise.all([
          fetchVidsrcLatestFeedPage('movies', pageIndex + 1),
          fetchCinemetaListSafe(
            `${base}/movie/year/genre=${currentYear}${genreSkipSuffix}.json`,
            'movie'
          ),
          fetchCinemetaListSafe(
            `${base}/movie/year/genre=${currentYear - 1}${genreSkipSuffix}.json`,
            'movie'
          )
        ]);

        // Prioritize 1080p/720p/DVD first, keep CAM tagged clearly, and enrich top entries with official IMDb posters
        const qualityById = new Map<string, string>();
        for (const e of latestEntries) {
          if (e.quality) qualityById.set(e.imdbId, e.quality);
        }
        const sortedLatest = [...latestEntries].sort((a, b) => {
          const score = (q?: string) => {
            const u = (q || '').toUpperCase();
            if (u.includes('1080') || u.includes('4K')) return 0;
            if (u.includes('720')) return 1;
            if (u.includes('DVD')) return 2;
            if (u.includes('CAM')) return 3;
            return 4;
          };
          return score(a.quality) - score(b.quality);
        });
        const enrichedRaw = await Promise.all(
          sortedLatest.slice(0, 18).map(e => fetchCinemetaSingleItem('movie', e.imdbId, e.quality))
        );
        const enrichedLive = enrichedRaw.filter((x): x is LiveCatalogItem => Boolean(x));

        const stampQuality = (list: LiveCatalogItem[]) =>
          list.map(item =>
            qualityById.has(item.imdbId)
              ? { ...item, streamQuality: qualityById.get(item.imdbId) }
              : item
          );

        return interleaveLists(enrichedLive, stampQuality(yNow), stampQuality(yPrev));
      }

      case 'new_releases_series': {
        const [latestShows, latestEps, yNow, yPrev] = await Promise.all([
          fetchVidsrcLatestFeedPage('tvshows', pageIndex + 1),
          pageIndex === 0 ? fetchVidsrcLatestFeedPage('episodes', 1) : Promise.resolve([]),
          fetchCinemetaListSafe(
            `${base}/series/year/genre=${currentYear}${genreSkipSuffix}.json`,
            'series'
          ),
          fetchCinemetaListSafe(
            `${base}/series/year/genre=${currentYear - 1}${genreSkipSuffix}.json`,
            'series'
          )
        ]);

        const mergedLatest: Array<{ imdbId: string; quality?: string }> = [];
        const seenIds = new Set<string>();
        const qualityById = new Map<string, string>();
        for (const entry of [...latestEps, ...latestShows]) {
          if (entry.quality && !qualityById.has(entry.imdbId)) {
            qualityById.set(entry.imdbId, entry.quality);
          }
          if (!seenIds.has(entry.imdbId)) {
            seenIds.add(entry.imdbId);
            mergedLatest.push(entry);
          }
        }

        const enrichedRaw = await Promise.all(
          mergedLatest
            .slice(0, 18)
            .map(e => fetchCinemetaSingleItem('series', e.imdbId, e.quality || 'HD'))
        );
        const enrichedLive = enrichedRaw.filter((x): x is LiveCatalogItem => Boolean(x));

        const stampQuality = (list: LiveCatalogItem[]) =>
          list.map(item =>
            qualityById.has(item.imdbId)
              ? { ...item, streamQuality: qualityById.get(item.imdbId) }
              : item
          );

        return interleaveLists(enrichedLive, stampQuality(yNow), stampQuality(yPrev));
      }

      case 'top_imdb': {
        // Fetch 4 parallel chunks per expansion so IMDb Top-Rated stays rich & sorted by real rating
        const baseSkip = pageIndex * 200;
        const skips = [baseSkip, baseSkip + 50, baseSkip + 100, baseSkip + 150];
        const batches = await Promise.all([
          ...skips.map(s =>
            fetchCinemetaListSafe(
              `${base}/movie/top${s > 0 ? `/skip=${s}` : ''}.json`,
              'movie'
            )
          ),
          ...skips.slice(0, 3).map(s =>
            fetchCinemetaListSafe(
              `${base}/series/top${s > 0 ? `/skip=${s}` : ''}.json`,
              'series'
            )
          )
        ]);
        const uniq = new Map<string, LiveCatalogItem>();
        for (const list of batches) {
          for (const item of list) {
            const score = parseFloat(item.imdbRating);
            if (Number.isFinite(score) && score >= 7.7 && !uniq.has(item.imdbId)) {
              uniq.set(item.imdbId, item);
            }
          }
        }
        return Array.from(uniq.values()).sort(
          (a, b) => (parseFloat(b.imdbRating) || 0) - (parseFloat(a.imdbRating) || 0)
        );
      }

      case 'action': {
        const [mAct, sAct, mAdv] = await Promise.all([
          fetchCinemetaListSafe(`${base}/movie/top/genre=Action${genreSkipSuffix}.json`, 'movie'),
          fetchCinemetaListSafe(`${base}/series/top/genre=Action${genreSkipSuffix}.json`, 'series'),
          fetchCinemetaListSafe(`${base}/movie/top/genre=Adventure${genreSkipSuffix}.json`, 'movie')
        ]);
        return interleaveLists(mAct, sAct, mAdv);
      }

      case 'scifi': {
        const [mSci, sSci, mFan] = await Promise.all([
          fetchCinemetaListSafe(`${base}/movie/top/genre=Sci-Fi${genreSkipSuffix}.json`, 'movie'),
          fetchCinemetaListSafe(`${base}/series/top/genre=Sci-Fi${genreSkipSuffix}.json`, 'series'),
          fetchCinemetaListSafe(`${base}/movie/top/genre=Fantasy${genreSkipSuffix}.json`, 'movie')
        ]);
        return interleaveLists(mSci, sSci, mFan);
      }

      case 'comedy_romance': {
        const [mCom, mRom, sCom] = await Promise.all([
          fetchCinemetaListSafe(`${base}/movie/top/genre=Comedy${genreSkipSuffix}.json`, 'movie'),
          fetchCinemetaListSafe(`${base}/movie/top/genre=Romance${genreSkipSuffix}.json`, 'movie'),
          fetchCinemetaListSafe(`${base}/series/top/genre=Comedy${genreSkipSuffix}.json`, 'series')
        ]);
        return interleaveLists(mCom, mRom, sCom);
      }

      case 'horror_thriller': {
        const [mHor, mThr, sMys] = await Promise.all([
          fetchCinemetaListSafe(`${base}/movie/top/genre=Horror${genreSkipSuffix}.json`, 'movie'),
          fetchCinemetaListSafe(`${base}/movie/top/genre=Thriller${genreSkipSuffix}.json`, 'movie'),
          fetchCinemetaListSafe(`${base}/series/top/genre=Mystery${genreSkipSuffix}.json`, 'series')
        ]);
        return interleaveLists(mHor, mThr, sMys);
      }

      case 'documentary': {
        const [mDoc, sDoc] = await Promise.all([
          fetchCinemetaListSafe(
            `${base}/movie/top/genre=Documentary${genreSkipSuffix}.json`,
            'movie'
          ),
          fetchCinemetaListSafe(
            `${base}/series/top/genre=Documentary${genreSkipSuffix}.json`,
            'series'
          )
        ]);
        return interleaveLists(mDoc, sDoc);
      }

      case 'anime': {
        const [sAnim, mAnim] = await Promise.all([
          fetchCinemetaListSafe(
            `${base}/series/top/genre=Animation${genreSkipSuffix}.json`,
            'series'
          ),
          fetchCinemetaListSafe(
            `${base}/movie/top/genre=Animation${genreSkipSuffix}.json`,
            'movie'
          )
        ]);
        return interleaveLists(sAnim, mAnim).map(item => ({
          ...item,
          genres: item.genres.includes('Animación') ? item.genres : ['Animación', ...item.genres]
        }));
      }

      default: {
        // Direct official IMDb genre query: category="imdb_genre:Thriller", "imdb_genre:Adventure", etc.
        if (category.startsWith('imdb_genre:')) {
          const requestedGenreEn = category.slice('imdb_genre:'.length).trim();
          if (VALID_IMDB_GENRE_IDS.has(requestedGenreEn)) {
            const expectedEs = IMDB_GENRE_EN_TO_ES[requestedGenreEn] || requestedGenreEn;

            // Primary source on page 0: IMDb's own live GraphQL advancedTitleSearch (100% authentic official IMDb genres!)
            if (pageIndex === 0) {
              try {
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 5500);
                const gqlQuery = `query {
                  advancedTitleSearch(
                    first: 48,
                    constraints: {
                      genreConstraint: { allGenreIds: ["${requestedGenreEn}"] }
                      titleTypeConstraint: { anyTitleTypeIds: ["movie", "tvSeries"] }
                      userRatingsConstraint: { aggregateRatingRange: { min: 1.0 }, ratingsCountRange: { min: 1500 } }
                    },
                    sort: { sortBy: POPULARITY, sortOrder: ASC }
                  ) {
                    edges {
                      node {
                        title {
                          id
                          titleText { text }
                          titleType { id }
                          releaseYear { year }
                          ratingsSummary { aggregateRating }
                          titleGenres { genres { genre { text } } }
                          primaryImage { url }
                          plot { plotText { plainText } }
                          runtime { seconds }
                        }
                      }
                    }
                  }
                }`;
                const gqlRes = await fetch('https://api.graphql.imdb.com/', {
                  method: 'POST',
                  signal: ctrl.signal,
                  headers: IMDB_GQL_HEADERS,
                  body: JSON.stringify({ query: gqlQuery })
                });
                clearTimeout(timer);

                if (gqlRes.ok) {
                  const gqlJson = (await gqlRes.json()) as {
                    data?: {
                      advancedTitleSearch?: {
                        edges?: Array<{
                          node?: {
                            title?: {
                              id?: string;
                              titleText?: { text?: string };
                              titleType?: { id?: string };
                              releaseYear?: { year?: number };
                              ratingsSummary?: { aggregateRating?: number };
                              titleGenres?: { genres?: Array<{ genre?: { text?: string } }> };
                              primaryImage?: { url?: string };
                              plot?: { plotText?: { plainText?: string } };
                              runtime?: { seconds?: number };
                            };
                          };
                        }>;
                      };
                    };
                  };
                  const edges = gqlJson.data?.advancedTitleSearch?.edges || [];
                  const mapped: LiveCatalogItem[] = [];
                  const seen = new Set<string>();
                  for (const edge of edges) {
                    const t = edge?.node?.title;
                    const id = String(t?.id || '').trim().toLowerCase();
                    const titleName = String(t?.titleText?.text || '').trim();
                    if (!/^tt\d{6,10}$/i.test(id) || !titleName || seen.has(id)) continue;
                    seen.add(id);

                    const rawGenresEn = (t?.titleGenres?.genres || [])
                      .map(g => String(g?.genre?.text || '').trim())
                      .filter(Boolean);
                    const genresEs = normalizeImdbGenresToEs(rawGenresEn);
                    if (!genresEs.includes(expectedEs)) {
                      genresEs.unshift(expectedEs);
                    }

                    const isSeries = t?.titleType?.id === 'tvSeries';
                    const secs = Number(t?.runtime?.seconds || 0);
                    const runtimeStr =
                      secs > 0
                        ? secs >= 3600
                          ? `${Math.floor(secs / 3600)}h ${Math.round((secs % 3600) / 60)}m`
                          : `${Math.round(secs / 60)}m${isSeries ? ' / ep' : ''}`
                        : isSeries
                          ? '48m / ep'
                          : '2h 00m';

                    const rawImg = t?.primaryImage?.url || '';
                    const posterUrl = resolveSafePosterUrl(
                      id,
                      rawImg ? rawImg.replace('_V1_.jpg', '_V1_UX500_.jpg') : ''
                    );
                    const backdropUrl = `https://images.metahub.space/background/medium/${id}/img`;
                    const ratingNum = t?.ratingsSummary?.aggregateRating;

                    mapped.push({
                      imdbId: id,
                      title: titleName,
                      type: isSeries ? 'series' : 'movie',
                      year: t?.releaseYear?.year ? String(t.releaseYear.year) : '2025',
                      imdbRating:
                        typeof ratingNum === 'number' && Number.isFinite(ratingNum)
                          ? ratingNum.toFixed(1)
                          : 'Nuevo',
                      genres: genresEs,
                      runtime: runtimeStr,
                      synopsis:
                        (t?.plot?.plotText?.plainText || '').trim() ||
                        `${titleName} en el género oficial de IMDb ${expectedEs}.`,
                      cast: 'Reparto IMDb',
                      posterUrl,
                      backdropUrl,
                      accentTone: 'amber'
                    });
                  }
                  if (mapped.length >= 12) {
                    return mapped;
                  }
                }
              } catch {
                // Fall back to Cinemeta below
              }
            }

            // Secondary / pagination pages via Cinemeta official IMDb genre index
            const enc = encodeURIComponent(requestedGenreEn);
            const [mList, sList] = await Promise.all([
              fetchCinemetaListSafe(`${base}/movie/top/genre=${enc}${genreSkipSuffix}.json`, 'movie'),
              fetchCinemetaListSafe(`${base}/series/top/genre=${enc}${genreSkipSuffix}.json`, 'series')
            ]);
            return interleaveLists(mList, sList).map(item => ({
              ...item,
              genres: item.genres.includes(expectedEs)
                ? item.genres
                : [...item.genres, expectedEs]
            }));
          }
        }
        return fetchCinemetaListSafe(`${base}/movie/top${skipSuffix}.json`, 'movie');
      }
    }
  }

  app.get('/api/catalog/feed', async (req: Request, res: Response) => {
    const category = String(req.query.category || 'social_trending_movies').trim();
    const rawPlatform = String(req.query.platform || 'all').trim();
    const offset = Math.max(0, Math.min(1000, parseInt(String(req.query.offset || '0'), 10) || 0));
    const limit = Math.max(1, Math.min(50, parseInt(String(req.query.limit || '20'), 10) || 20));

    try {
      // Branch A: Specific Streaming Platform (Netflix, Disney+, Prime Video, Max, Apple TV+, Hulu, Paramount+)
      if (rawPlatform !== 'all' && rawPlatform in PLATFORM_ADDON_CODES) {
        const platform = rawPlatform as StreamingPlatformName;
        const { movies, series } = await getStreamingPlatformPool(platform);
        const combined = interleaveLists(movies, series);
        const currentYear = Math.min(new Date().getFullYear(), 2026);

        let pool: LiveCatalogItem[] = combined;
        switch (category) {
          case 'social_trending_movies':
          case 'trending_movies':
            pool = movies;
            break;
          case 'social_trending_series':
          case 'trending_series':
            pool = series;
            break;
          case 'new_releases_movies':
            pool = movies
              .filter(i => parseInt(i.year, 10) >= currentYear - 2)
              .sort((a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0));
            if (pool.length < 10) {
              pool = [...movies].sort(
                (a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0)
              );
            }
            break;
          case 'new_releases_series':
            pool = series
              .filter(i => parseInt(i.year, 10) >= currentYear - 2)
              .sort((a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0));
            if (pool.length < 10) {
              pool = [...series].sort(
                (a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0)
              );
            }
            break;
          case 'top_imdb':
            pool = [...combined]
              .filter(i => (parseFloat(i.imdbRating) || 0) >= 6.8)
              .sort((a, b) => (parseFloat(b.imdbRating) || 0) - (parseFloat(a.imdbRating) || 0));
            break;
          case 'action':
            pool = combined.filter(
              i => i.genres.includes('Acción') || i.genres.includes('Aventura')
            );
            break;
          case 'scifi':
            pool = combined.filter(
              i => i.genres.includes('Ciencia Ficción') || i.genres.includes('Fantasía')
            );
            break;
          case 'comedy_romance':
            pool = combined.filter(
              i => i.genres.includes('Comedia') || i.genres.includes('Romance')
            );
            break;
          case 'horror_thriller':
            pool = combined.filter(
              i =>
                i.genres.includes('Terror') ||
                i.genres.includes('Thriller') ||
                i.genres.includes('Misterio') ||
                i.genres.includes('Crimen')
            );
            break;
          case 'documentary':
            pool = combined.filter(
              i =>
                i.genres.includes('Documental') ||
                i.genres.includes('Biografía') ||
                i.genres.includes('Historia')
            );
            break;
          case 'anime':
            pool = combined.filter(
              i => i.genres.includes('Animación') || i.genres.includes('Anime')
            );
            break;
          default: {
            if (category.startsWith('imdb_genre:')) {
              const requestedGenreEn = category.slice('imdb_genre:'.length).trim();
              const expectedEs = IMDB_GENRE_EN_TO_ES[requestedGenreEn] || requestedGenreEn;
              pool = combined.filter(i => i.genres.includes(expectedEs));
            } else {
              pool = combined;
            }
          }
        }

        const slice = pool.slice(offset, offset + limit);
        res.json({
          items: slice,
          totalAvailable: pool.length,
          nextOffset: offset + slice.length,
          hasMore: offset + slice.length < pool.length
        });
        return;
      }

      // Branch B: Global Live Paginated Catalog (auto-expands upstream pages as user scrolls!)
      const existing = globalFeedCache.get(category);
      const bucket =
        existing && existing.expiresAt > Date.now()
          ? existing
          : {
              expiresAt: Date.now() + CATALOG_FEED_TTL_MS,
              items: [] as LiveCatalogItem[],
              nextUpstreamPage: 0,
              exhausted: false
            };

      const targetCount = offset + limit;
      const MAX_UPSTREAM_PAGES = category === 'top_imdb' ? 4 : 8;
      let attempts = 0;

      while (
        bucket.items.length < targetCount &&
        !bucket.exhausted &&
        bucket.nextUpstreamPage < MAX_UPSTREAM_PAGES &&
        attempts < 2
      ) {
        const fetched = await fetchGlobalCategoryPage(category, bucket.nextUpstreamPage);
        bucket.nextUpstreamPage += 1;
        attempts += 1;

        if (fetched.length === 0) {
          bucket.exhausted = true;
          break;
        }

        const seenIds = new Set(bucket.items.map(i => i.imdbId));
        let added = 0;
        for (const item of fetched) {
          if (!seenIds.has(item.imdbId)) {
            seenIds.add(item.imdbId);
            bucket.items.push(item);
            added += 1;
          }
        }
        if (category === 'top_imdb') {
          bucket.items.sort(
            (a, b) => (parseFloat(b.imdbRating) || 0) - (parseFloat(a.imdbRating) || 0)
          );
        }
        if (added === 0) {
          bucket.exhausted = true;
          break;
        }
      }

      globalFeedCache.set(category, bucket);

      const slice = bucket.items.slice(offset, offset + limit);
      const hasMore =
        offset + slice.length < bucket.items.length ||
        (!bucket.exhausted && bucket.nextUpstreamPage < MAX_UPSTREAM_PAGES);

      res.json({
        items: slice,
        totalAvailable: bucket.items.length,
        nextOffset: offset + slice.length,
        hasMore
      });
    } catch {
      res.json({ items: [], totalAvailable: 0, nextOffset: offset, hasMore: false });
    }
  });

  // 6B-bis. Full Live Roulette Pool (aggregates hundreds of real movies & series across top, recent, and all moods)
  const ROULETTE_POOL_TTL_MS = 20 * 60 * 1000;
  let roulettePoolCache: { expiresAt: number; items: LiveCatalogItem[] } | null = null;
  let roulettePoolInflight: Promise<LiveCatalogItem[]> | null = null;

  async function buildFullRoulettePool(): Promise<LiveCatalogItem[]> {
    const base = 'https://v3-cinemeta.strem.io/catalog';
    const currentYear = Math.min(new Date().getFullYear(), 2026);

    const sources: Array<Promise<LiveCatalogItem[]>> = [
      // Deep Top Movies & Top Series (multiple pages)
      fetchCinemetaListSafe(`${base}/movie/top.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/movie/top/skip=100.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/movie/top/skip=200.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/top.json`, 'series'),
      fetchCinemetaListSafe(`${base}/series/top/skip=100.json`, 'series'),
      fetchCinemetaListSafe(`${base}/series/top/skip=200.json`, 'series'),
      // Major Mood Genres (Movies & Series) so every mood filter has 100+ real matches
      fetchCinemetaListSafe(`${base}/movie/top/genre=Action.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/top/genre=Action.json`, 'series'),
      fetchCinemetaListSafe(`${base}/movie/top/genre=Comedy.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/top/genre=Comedy.json`, 'series'),
      fetchCinemetaListSafe(`${base}/movie/top/genre=Animation.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/top/genre=Animation.json`, 'series'),
      fetchCinemetaListSafe(`${base}/movie/top/genre=Thriller.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/movie/top/genre=Sci-Fi.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/movie/top/genre=Horror.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/top/genre=Mystery.json`, 'series'),
      fetchCinemetaListSafe(`${base}/movie/top/genre=Drama.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/top/genre=Drama.json`, 'series'),
      // Recent Releases (current & previous year)
      fetchCinemetaListSafe(`${base}/movie/year/genre=${currentYear}.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/year/genre=${currentYear}.json`, 'series'),
      fetchCinemetaListSafe(`${base}/movie/year/genre=${currentYear - 1}.json`, 'movie'),
      fetchCinemetaListSafe(`${base}/series/year/genre=${currentYear - 1}.json`, 'series')
    ];

    const results = await Promise.all(sources);

    const byId = new Map<string, LiveCatalogItem>();
    const absorb = (list: LiveCatalogItem[]) => {
      for (const item of list) {
        if (!item?.imdbId || !item?.title) continue;
        const key = item.imdbId.toLowerCase();
        const prev = byId.get(key);
        if (!prev) {
          byId.set(key, item);
        } else {
          // Prefer entry with a real numeric rating or richer genres/runtime
          const prevHasRating = Number.isFinite(parseFloat(prev.imdbRating));
          const nextHasRating = Number.isFinite(parseFloat(item.imdbRating));
          if (!prevHasRating && nextHasRating) {
            byId.set(key, item);
          }
        }
      }
    };

    for (const list of results) {
      absorb(list);
    }

    // Also include anything already warm in globalFeedCache & platformPoolCache
    for (const bucket of globalFeedCache.values()) {
      if (bucket?.items?.length) absorb(bucket.items);
    }
    for (const pool of platformPoolCache.values()) {
      if (pool?.movies?.length) absorb(pool.movies);
      if (pool?.series?.length) absorb(pool.series);
    }

    return Array.from(byId.values());
  }

  app.get('/api/catalog/roulette-pool', async (_req: Request, res: Response) => {
    try {
      if (roulettePoolCache && roulettePoolCache.expiresAt > Date.now() && roulettePoolCache.items.length > 0) {
        res.json({
          items: roulettePoolCache.items,
          totalAvailable: roulettePoolCache.items.length,
          cached: true
        });
        return;
      }

      if (!roulettePoolInflight) {
        roulettePoolInflight = buildFullRoulettePool().finally(() => {
          roulettePoolInflight = null;
        });
      }

      const items = await roulettePoolInflight;
      if (items.length > 0) {
        roulettePoolCache = {
          expiresAt: Date.now() + ROULETTE_POOL_TTL_MS,
          items
        };
      }

      res.json({
        items,
        totalAvailable: items.length,
        cached: false
      });
    } catch {
      res.json({
        items: roulettePoolCache?.items || [],
        totalAvailable: roulettePoolCache?.items.length || 0,
        cached: false
      });
    }
  });

  // 6C. Live Paginated Similar & Recommended Titles Engine (Multi-Genre + Director/Cast + IMDb Quality Scoring)
  const SIMILAR_GENRE_NORMALIZER: Record<string, string> = {
    action: 'Action',
    accion: 'Action',
    adventure: 'Adventure',
    aventura: 'Adventure',
    aventuras: 'Adventure',
    animation: 'Animation',
    animacion: 'Animation',
    anime: 'Animation',
    biography: 'Biography',
    biografia: 'Biography',
    comedy: 'Comedy',
    comedia: 'Comedy',
    crime: 'Crime',
    crimen: 'Crime',
    documentary: 'Documentary',
    documental: 'Documentary',
    drama: 'Drama',
    family: 'Family',
    familiar: 'Family',
    familia: 'Family',
    fantasy: 'Fantasy',
    fantasia: 'Fantasy',
    history: 'History',
    historia: 'History',
    horror: 'Horror',
    terror: 'Horror',
    music: 'Music',
    musica: 'Music',
    musical: 'Musical',
    mystery: 'Mystery',
    misterio: 'Mystery',
    romance: 'Romance',
    'sci-fi': 'Sci-Fi',
    scifi: 'Sci-Fi',
    'science fiction': 'Sci-Fi',
    'ciencia ficcion': 'Sci-Fi',
    sport: 'Sport',
    sports: 'Sport',
    deportes: 'Sport',
    deporte: 'Sport',
    thriller: 'Thriller',
    suspense: 'Thriller',
    suspenso: 'Thriller',
    war: 'War',
    belico: 'War',
    belica: 'War',
    guerra: 'War',
    western: 'Western'
  };

  const normalizeGenreToCinemeta = (raw: string): string | null => {
    const clean = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    return SIMILAR_GENRE_NORMALIZER[clean] || null;
  };

  const normalizeNameTokens = (raw: string | string[] | undefined): Set<string> => {
    const out = new Set<string>();
    const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,•·;|/]+/) : [];
    for (const part of list) {
      const clean = part
        .replace(/\s*\([^)]*\)\s*/g, '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
      if (
        clean.length >= 3 &&
        clean !== 'reparto imdb' &&
        clean !== 'reparto oficial imdb' &&
        clean !== 'imdb direct'
      ) {
        out.add(clean);
      }
    }
    return out;
  };

  interface SimilarPoolBucket {
    expiresAt: number;
    resolvedGenresEn: string[];
    directors: Set<string>;
    cast: Set<string>;
    yearNum: number | null;
    isAnimeHint: boolean;
    sourceType: 'movie' | 'series';
    sourceImdbId: string;
    candidatesById: Map<string, LiveCatalogItem>;
    rankedItems: LiveCatalogItem[];
    nextUpstreamPage: number;
    exhausted: boolean;
  }

  const similarPoolCache = new Map<string, SimilarPoolBucket>();

  const scoreSimilarCandidate = (
    candidate: LiveCatalogItem,
    bucket: SimilarPoolBucket
  ): number => {
    const candGenresEn = new Set(
      candidate.genres.map(g => normalizeGenreToCinemeta(g)).filter((g): g is string => Boolean(g))
    );
    const sourceGenresSet = new Set(bucket.resolvedGenresEn);

    let sharedGenres = 0;
    for (const g of candGenresEn) {
      if (sourceGenresSet.has(g)) sharedGenres += 1;
    }
    const unionSize = Math.max(1, sourceGenresSet.size + candGenresEn.size - sharedGenres);
    const jaccard = sharedGenres / unionSize;

    let score = sharedGenres * 4.5 + jaccard * 6.0;

    if (candidate.type === bucket.sourceType) {
      score += 3.5;
    }

    if (bucket.isAnimeHint && candGenresEn.has('Animation')) {
      score += 5.0;
    }

    if (bucket.directors.size > 0 && candidate.director) {
      const candDirectors = normalizeNameTokens(candidate.director);
      for (const d of candDirectors) {
        if (bucket.directors.has(d)) {
          score += 14.0;
          break;
        }
      }
    }

    if (bucket.cast.size > 0 && candidate.cast) {
      const candCast = normalizeNameTokens(candidate.cast);
      let sharedCast = 0;
      for (const c of candCast) {
        if (bucket.cast.has(c)) sharedCast += 1;
      }
      score += Math.min(13.5, sharedCast * 4.5);
    }

    const candYear = parseInt(candidate.year, 10);
    if (bucket.yearNum && Number.isFinite(candYear) && candYear > 1920) {
      const diff = Math.abs(bucket.yearNum - candYear);
      if (diff <= 8) score += 1.6;
      else if (diff <= 18) score += 0.7;
    }

    const ratingNum = parseFloat(candidate.imdbRating);
    if (Number.isFinite(ratingNum) && ratingNum > 0) {
      score += (ratingNum - 6.0) * 0.65;
    }

    return score;
  };

  async function fetchSimilarUpstreamPage(
    bucket: SimilarPoolBucket,
    pageIndex: number
  ): Promise<LiveCatalogItem[]> {
    const base = 'https://v3-cinemeta.strem.io/catalog';
    const primaryType = bucket.sourceType;
    const otherType: 'movie' | 'series' = primaryType === 'movie' ? 'series' : 'movie';
    const genres = bucket.resolvedGenresEn.length > 0 ? bucket.resolvedGenresEn : ['Drama', 'Action'];
    const g0 = encodeURIComponent(genres[0]);
    const g1 = genres[1] ? encodeURIComponent(genres[1]) : null;
    const g2 = genres[2] ? encodeURIComponent(genres[2]) : null;

    const urls: Array<{ url: string; fallbackType: 'movie' | 'series' }> = [];

    if (pageIndex === 0) {
      urls.push(
        { url: `${base}/${primaryType}/top/genre=${g0}.json`, fallbackType: primaryType },
        { url: `${base}/${primaryType}/imdbRating/genre=${g0}.json`, fallbackType: primaryType },
        { url: `${base}/${primaryType}/top/genre=${g0}&skip=50.json`, fallbackType: primaryType }
      );
      if (g1) {
        urls.push(
          { url: `${base}/${primaryType}/top/genre=${g1}.json`, fallbackType: primaryType },
          { url: `${base}/${primaryType}/imdbRating/genre=${g1}.json`, fallbackType: primaryType }
        );
      } else {
        urls.push(
          { url: `${base}/${primaryType}/top/genre=${g0}&skip=100.json`, fallbackType: primaryType },
          { url: `${base}/${otherType}/top/genre=${g0}.json`, fallbackType: otherType }
        );
      }
      if (g2) {
        urls.push({ url: `${base}/${primaryType}/top/genre=${g2}.json`, fallbackType: primaryType });
      }
      if (bucket.isAnimeHint) {
        urls.push({ url: `${base}/${otherType}/top/genre=Animation.json`, fallbackType: otherType });
      }
    } else {
      const skipPrimary = 50 + pageIndex * 50;
      const skipSecondary = pageIndex * 50;
      urls.push(
        {
          url: `${base}/${primaryType}/top/genre=${g0}&skip=${skipPrimary}.json`,
          fallbackType: primaryType
        },
        {
          url: `${base}/${primaryType}/imdbRating/genre=${g0}&skip=${skipSecondary}.json`,
          fallbackType: primaryType
        }
      );
      if (g1) {
        urls.push({
          url: `${base}/${primaryType}/top/genre=${g1}&skip=${skipSecondary}.json`,
          fallbackType: primaryType
        });
      }
      if (g2) {
        urls.push({
          url: `${base}/${primaryType}/top/genre=${g2}&skip=${skipSecondary}.json`,
          fallbackType: primaryType
        });
      }
      urls.push({
        url: `${base}/${otherType}/top/genre=${g0}${skipSecondary > 50 ? `&skip=${skipSecondary - 50}` : ''}.json`,
        fallbackType: otherType
      });
    }

    const results = await Promise.all(
      urls.map(u => fetchCinemetaListSafe(u.url, u.fallbackType))
    );
    return interleaveLists(...results);
  }

  app.get('/api/catalog/similar', async (req: Request, res: Response) => {
    const rawImdbId = String(req.query.imdbId || '').trim().toLowerCase();
    const imdbId = /^tt\d{6,10}$/i.test(rawImdbId) ? rawImdbId : '';
    const rawType = String(req.query.type || 'movie').trim().toLowerCase();
    const sourceType: 'movie' | 'series' = rawType === 'series' ? 'series' : 'movie';
    const rawGenres = String(req.query.genres || '').slice(0, 300);
    const rawDirector = String(req.query.director || '').slice(0, 180);
    const rawCast = String(req.query.cast || '').slice(0, 360);
    const rawYear = String(req.query.year || '').slice(0, 12);
    const offset = Math.max(0, Math.min(400, parseInt(String(req.query.offset || '0'), 10) || 0));
    const limit = Math.max(1, Math.min(40, parseInt(String(req.query.limit || '24'), 10) || 24));

    const queryGenresEn = Array.from(
      new Set(
        rawGenres
          .split(',')
          .map(g => normalizeGenreToCinemeta(g))
          .filter((g): g is string => Boolean(g))
      )
    ).slice(0, 5);
    const isAnimeQuery = /\banime\b|\banimaci[oó]n\b|\banimation\b/i.test(rawGenres);

    const cacheKey = imdbId
      ? `id:${imdbId}:${sourceType}`
      : `g:${sourceType}:${queryGenresEn.join('|') || 'default'}`;

    try {
      let bucket = similarPoolCache.get(cacheKey);
      if (!bucket || bucket.expiresAt <= Date.now()) {
        // Enrich exact English genres, director & cast from Cinemeta when imdbId is available
        const enrichedGenres = [...queryGenresEn];
        const directors = normalizeNameTokens(rawDirector);
        const cast = normalizeNameTokens(rawCast);
        let yearNum: number | null = Number.isFinite(parseInt(rawYear, 10))
          ? parseInt(rawYear, 10)
          : null;
        let isAnimeHint = isAnimeQuery;

        if (imdbId) {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 3800);
          try {
            const metaRes = await fetch(
              `https://v3-cinemeta.strem.io/meta/${sourceType}/${imdbId}.json`,
              { signal: ctrl.signal, headers: { 'User-Agent': 'CineStreamVault/1.0' } }
            );
            if (metaRes.ok) {
              const metaJson = (await metaRes.json()) as { meta?: RawCinemetaItem };
              const meta = metaJson.meta;
              if (meta) {
                if (Array.isArray(meta.genres)) {
                  const metaGenresEn = meta.genres
                    .map(g => normalizeGenreToCinemeta(g))
                    .filter((g): g is string => Boolean(g));
                  if (metaGenresEn.length > 0) {
                    // Prioritize authoritative Cinemeta genres first
                    const merged = Array.from(new Set([...metaGenresEn, ...enrichedGenres]));
                    enrichedGenres.length = 0;
                    enrichedGenres.push(...merged.slice(0, 5));
                  }
                  if (metaGenresEn.includes('Animation')) {
                    isAnimeHint = true;
                  }
                }
                for (const d of normalizeNameTokens(meta.director)) directors.add(d);
                for (const c of normalizeNameTokens(meta.cast)) cast.add(c);
                const mYear = parseInt(String(meta.releaseInfo || meta.year || ''), 10);
                if (!yearNum && Number.isFinite(mYear) && mYear > 1920) {
                  yearNum = mYear;
                }
              }
            }
          } catch {
            // Continue smoothly with query-provided metadata
          } finally {
            clearTimeout(timer);
          }
        }

        if (enrichedGenres.length === 0) {
          enrichedGenres.push(sourceType === 'series' ? 'Drama' : 'Action', 'Thriller');
        }

        bucket = {
          expiresAt: Date.now() + CATALOG_FEED_TTL_MS,
          resolvedGenresEn: enrichedGenres.slice(0, 4),
          directors,
          cast,
          yearNum,
          isAnimeHint,
          sourceType,
          sourceImdbId: imdbId,
          candidatesById: new Map<string, LiveCatalogItem>(),
          rankedItems: [],
          nextUpstreamPage: 0,
          exhausted: false
        };

        // Keep cache bounded to 200 entries
        if (similarPoolCache.size >= 200) {
          const oldestKey = similarPoolCache.keys().next().value;
          if (oldestKey) similarPoolCache.delete(oldestKey);
        }
        similarPoolCache.set(cacheKey, bucket);
      }

      const targetCount = offset + limit;
      const MAX_SIMILAR_PAGES = 4;
      let attempts = 0;

      while (
        bucket.rankedItems.length < targetCount &&
        !bucket.exhausted &&
        bucket.nextUpstreamPage < MAX_SIMILAR_PAGES &&
        attempts < 2
      ) {
        const fetched = await fetchSimilarUpstreamPage(bucket, bucket.nextUpstreamPage);
        bucket.nextUpstreamPage += 1;
        attempts += 1;

        let added = 0;
        for (const cand of fetched) {
          if (cand.imdbId === bucket.sourceImdbId) continue;
          if (!bucket.candidatesById.has(cand.imdbId)) {
            bucket.candidatesById.set(cand.imdbId, cand);
            added += 1;
          }
        }

        if (added === 0 && bucket.nextUpstreamPage > 1) {
          bucket.exhausted = true;
          break;
        }

        bucket.rankedItems = Array.from(bucket.candidatesById.values())
          .map(candidate => ({
            candidate,
            score: scoreSimilarCandidate(candidate, bucket!)
          }))
          .sort((a, b) => b.score - a.score)
          .map(entry => entry.candidate);
      }

      const slice = bucket.rankedItems.slice(offset, offset + limit);
      const hasMore =
        offset + slice.length < bucket.rankedItems.length ||
        (!bucket.exhausted && bucket.nextUpstreamPage < MAX_SIMILAR_PAGES);

      res.json({
        items: slice,
        totalAvailable: bucket.rankedItems.length,
        nextOffset: offset + slice.length,
        hasMore
      });
    } catch {
      res.json({ items: [], totalAvailable: 0, nextOffset: offset, hasMore: false });
    }
  });

  // 6D. Automatic Saga Discovery Engine (Builds native MovieSaga structure with verified IMDb IDs & ratings)
  const ALLOWED_SAGA_CATEGORIES = [
    'Clásicos',
    'Fantasía',
    'Ciencia Ficción',
    'Superhéroes',
    'Acción',
    'Animación',
    'Suspense',
    'Terror'
  ] as const;

  type AllowedSagaCategory = (typeof ALLOWED_SAGA_CATEGORIES)[number];

  interface DiscoveredSagaEntry {
    order: number;
    imdbId: string;
    title: string;
    year: string;
    imdbRating: string;
    type?: 'movie' | 'series';
    note?: string;
  }

  interface DiscoveredSagaSubLevel {
    id: string;
    title: string;
    subtitle?: string;
    entries: DiscoveredSagaEntry[];
  }

  interface DiscoveredSagaPayload {
    id: string;
    title: string;
    category: AllowedSagaCategory;
    description: string;
    coverImdbId: string;
    genres: string[];
    popularityRank: number;
    isCustom: true;
    subLevels: DiscoveredSagaSubLevel[];
  }

  const normalizeSagaCompareText = (raw: string): string =>
    raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const slugifySagaId = (raw: string): string => {
    const slug = normalizeSagaCompareText(raw).replace(/\s+/g, '-').slice(0, 48);
    return `custom-${slug || Date.now()}`;
  };

  interface ImdbSuggestItem {
    id?: string;
    l?: string;
    qid?: string;
    y?: number;
    s?: string;
  }

  async function resolveSagaEntryOnImdb(
    englishTitle: string,
    spanishTitle: string,
    expectedYear: string,
    expectedType: 'movie' | 'series'
  ): Promise<{ imdbId: string; year: string; imdbRating: string; type: 'movie' | 'series' } | null> {
    const targetYear = parseInt(expectedYear, 10);
    const searchTitle = (englishTitle || spanishTitle).trim();
    if (!searchTitle) return null;

    const searchQueries = Array.from(
      new Set(
        [
          expectedYear ? `${searchTitle} ${expectedYear}` : searchTitle,
          searchTitle,
          spanishTitle && spanishTitle !== searchTitle ? spanishTitle : ''
        ].filter(Boolean)
      )
    );

    interface CandidateMatch {
      imdbId: string;
      title: string;
      year: number | null;
      type: 'movie' | 'series';
      rating?: string;
    }

    const candidates = new Map<string, CandidateMatch>();

    const fetchImdbSuggestSafe = async (q: string) => {
      const cleaned = q
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
      if (!cleaned) return;
      const firstChar = /^[a-z0-9]$/.test(cleaned[0]) ? cleaned[0] : 'a';
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const res = await fetch(
          `https://v3.sg.media-imdb.com/suggestion/${firstChar}/${encodeURIComponent(cleaned)}.json`,
          { signal: ctrl.signal, headers: { 'User-Agent': 'CineStreamVault/1.0' } }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { d?: ImdbSuggestItem[] };
        for (const item of json.d || []) {
          const id = String(item.id || '').toLowerCase();
          if (!/^tt\d{6,10}$/i.test(id)) continue;
          const qid = String(item.qid || '').toLowerCase();
          if (qid && !['movie', 'tvmovie', 'tvseries', 'tvminiseries', 'video', 'short'].includes(qid)) {
            continue;
          }
          const isSeries = qid === 'tvseries' || qid === 'tvminiseries';
          if (!candidates.has(id)) {
            candidates.set(id, {
              imdbId: id,
              title: String(item.l || '').trim(),
              year: typeof item.y === 'number' ? item.y : null,
              type: isSeries ? 'series' : 'movie'
            });
          }
        }
      } catch {
        // Ignore single suggest timeout
      } finally {
        clearTimeout(timer);
      }
    };

    const fetchCinemetaSearchSafe = async (q: string, t: 'movie' | 'series') => {
      const list = await fetchCinemetaListSafe(
        `https://v3-cinemeta.strem.io/catalog/${t}/top/search=${encodeURIComponent(q)}.json`,
        t
      );
      for (const item of list.slice(0, 8)) {
        const y = parseInt(item.year, 10);
        const existing = candidates.get(item.imdbId);
        candidates.set(item.imdbId, {
          imdbId: item.imdbId,
          title: item.title,
          year: Number.isFinite(y) ? y : existing?.year ?? null,
          type: item.type,
          rating: item.imdbRating !== 'Nuevo' ? item.imdbRating : existing?.rating
        });
      }
    };

    await Promise.all([
      fetchImdbSuggestSafe(searchQueries[0]),
      fetchCinemetaSearchSafe(searchTitle, expectedType),
      ...(searchQueries[1] ? [fetchImdbSuggestSafe(searchQueries[1])] : [])
    ]);

    if (candidates.size === 0 && searchQueries[2]) {
      await Promise.all([
        fetchImdbSuggestSafe(searchQueries[2]),
        fetchCinemetaSearchSafe(searchQueries[2], expectedType)
      ]);
    }

    if (candidates.size === 0) return null;

    const normEn = normalizeSagaCompareText(englishTitle);
    const normEs = normalizeSagaCompareText(spanishTitle);
    const enTokens = new Set(normEn.split(' ').filter(t => t.length >= 2));

    let best: CandidateMatch | null = null;
    let bestScore = -Infinity;

    for (const cand of candidates.values()) {
      const normCand = normalizeSagaCompareText(cand.title);
      let score = 0;

      if (normCand === normEn || (normEs && normCand === normEs)) {
        score += 40;
      } else if (normCand.includes(normEn) || normEn.includes(normCand)) {
        score += 22;
      } else {
        const candTokens = new Set(normCand.split(' ').filter(t => t.length >= 2));
        let overlap = 0;
        for (const t of enTokens) {
          if (candTokens.has(t)) overlap += 1;
        }
        const ratio = overlap / Math.max(1, enTokens.size);
        score += ratio * 24;
      }

      if (Number.isFinite(targetYear) && cand.year) {
        const diff = Math.abs(targetYear - cand.year);
        if (diff === 0) score += 30;
        else if (diff === 1) score += 20;
        else if (diff === 2) score += 10;
        else if (diff <= 4) score += 2;
        else score -= Math.min(25, diff * 1.5);
      }

      if (cand.type === expectedType) {
        score += 10;
      }

      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (!best || bestScore < 12) return null;

    // Enrich real IMDb rating & exact year via Cinemeta Meta if needed
    let resolvedRating = best.rating || '';
    let resolvedYear = best.year ? String(best.year) : expectedYear || '2024';

    if (!resolvedRating) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3200);
      try {
        const metaRes = await fetch(
          `https://v3-cinemeta.strem.io/meta/${best.type}/${best.imdbId}.json`,
          { signal: ctrl.signal, headers: { 'User-Agent': 'CineStreamVault/1.0' } }
        );
        if (metaRes.ok) {
          const metaJson = (await metaRes.json()) as { meta?: RawCinemetaItem };
          const meta = metaJson.meta;
          if (meta) {
            const numRating = parseFloat(String(meta.imdbRating || ''));
            if (Number.isFinite(numRating) && numRating > 0 && numRating <= 10) {
              resolvedRating = numRating.toFixed(1);
            }
            const yMatch = String(meta.releaseInfo || meta.year || '').match(/\d{4}/);
            if (yMatch) resolvedYear = yMatch[0];
          }
        }
      } catch {
        // Fallback rating below
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      imdbId: best.imdbId,
      year: resolvedYear,
      imdbRating: resolvedRating || '7.0',
      type: best.type
    };
  }

  interface WikidataSearchHit {
    id?: string;
    label?: string;
    description?: string;
  }

  interface WikidataClaim {
    mainsnak?: {
      datavalue?: {
        value?: string | { id?: string; time?: string };
      };
    };
  }

  interface WikidataEntity {
    id?: string;
    labels?: { es?: { value?: string }; en?: { value?: string } };
    descriptions?: { es?: { value?: string }; en?: { value?: string } };
    claims?: Record<string, WikidataClaim[]>;
  }

  const inferSagaCategoryFromGenres = (genresEs: string[]): AllowedSagaCategory => {
    const joined = genresEs.join(' ').toLowerCase();
    if (joined.includes('terror') || joined.includes('horror')) return 'Terror';
    if (joined.includes('animación') || joined.includes('anime')) return 'Animación';
    if (joined.includes('ciencia ficción') || joined.includes('sci-fi')) return 'Ciencia Ficción';
    if (joined.includes('fantasía')) return 'Fantasía';
    if (joined.includes('thriller') || joined.includes('misterio') || joined.includes('crimen')) {
      return 'Suspense';
    }
    if (joined.includes('acción') || joined.includes('aventura')) return 'Acción';
    return 'Clásicos';
  };

  async function discoverSagaViaWikidata(rawQuery: string): Promise<DiscoveredSagaPayload | null> {
    const headers = { 'User-Agent': 'CineStreamVault/1.0 (https://cinestream.local)' };

    const fetchJsonTimeout = async <T,>(url: string, timeoutMs = 4500): Promise<T | null> => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: ctrl.signal, headers });
        if (!res.ok) return null;
        return (await res.json()) as T;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    // 1. Search Wikidata in Spanish AND English in parallel for franchise/film series entity
    const [wdEs, wdEn] = await Promise.all([
      fetchJsonTimeout<{ search?: WikidataSearchHit[] }>(
        `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(rawQuery)}&language=es&uselang=es&limit=8&format=json`
      ),
      fetchJsonTimeout<{ search?: WikidataSearchHit[] }>(
        `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(rawQuery)}&language=en&uselang=en&limit=6&format=json`
      )
    ]);

    const allHits: WikidataSearchHit[] = [];
    const seenHitIds = new Set<string>();
    for (const h of [...(wdEs?.search || []), ...(wdEn?.search || [])]) {
      const qid = String(h.id || '');
      if (/^Q\d+$/.test(qid) && !seenHitIds.has(qid)) {
        seenHitIds.add(qid);
        allHits.push(h);
      }
    }
    if (allHits.length === 0) return null;

    const pickedHit =
      allHits.find(h =>
        /film series|media franchise|serie de pel|franquicia|saga|trilog|cinematic universe|universo cinematogr/i.test(
          h.description || ''
        )
      ) ||
      allHits.find(h =>
        /pel[ií]cula|film|movie|animated|serie de televisi|television series/i.test(
          h.description || ''
        )
      ) ||
      allHits[0];

    const seedQid = String(pickedHit?.id || '');
    if (!/^Q\d+$/.test(seedQid)) return null;

    // 2. Inspect seed entity -> follow P179 ("part of the series") if user matched a single movie in the saga
    const seedData = await fetchJsonTimeout<{ entities?: Record<string, WikidataEntity> }>(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${seedQid}&props=claims|labels|descriptions&languages=es|en&format=json`
    );
    const seedEntity = seedData?.entities?.[seedQid];
    const p179Val = seedEntity?.claims?.P179?.[0]?.mainsnak?.datavalue?.value;
    const p179Qid =
      typeof p179Val === 'object' && p179Val?.id && /^Q\d+$/.test(p179Val.id) ? p179Val.id : null;
    const franchiseQid = p179Qid || seedQid;

    // 3. Fetch franchise entity (for P527 parts & labels) + CirrusSearch for all items with P179=franchiseQid
    const [franData, cirrusData] = await Promise.all([
      franchiseQid === seedQid
        ? Promise.resolve(seedData)
        : fetchJsonTimeout<{ entities?: Record<string, WikidataEntity> }>(
            `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${franchiseQid}&props=claims|labels|descriptions&languages=es|en&format=json`
          ),
      fetchJsonTimeout<{ query?: { search?: Array<{ title?: string }> } }>(
        `https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`haswbstatement:P179=${franchiseQid}`)}&srlimit=28&format=json`
      )
    ]);

    const franEntity = franData?.entities?.[franchiseQid];
    const p527Ids = (franEntity?.claims?.P527 || [])
      .map(c => {
        const v = c.mainsnak?.datavalue?.value;
        return typeof v === 'object' && v?.id ? v.id : '';
      })
      .filter(id => /^Q\d+$/.test(id));
    const cirrusIds = (cirrusData?.query?.search || [])
      .map(s => String(s.title || ''))
      .filter(id => /^Q\d+$/.test(id));

    const memberQids = Array.from(new Set([...p527Ids, ...cirrusIds])).slice(0, 26);
    if (memberQids.length === 0) return null;

    // 4. Bulk-fetch all member entities to extract verified P345 IMDb IDs, years, and labels
    const bulkData = await fetchJsonTimeout<{ entities?: Record<string, WikidataEntity> }>(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${memberQids.join('|')}&props=claims|labels&languages=es|en&format=json`
    );
    if (!bulkData?.entities) return null;

    interface RawWikiEntry {
      imdbId: string;
      labelEs?: string;
      labelEn?: string;
      year: string;
      type: 'movie' | 'series';
    }

    const rawEntries: RawWikiEntry[] = [];
    const seenImdb = new Set<string>();
    const FILM_P31 = new Set(['Q11424', 'Q202866', 'Q506240', 'Q24869', 'Q226730']);
    const SERIES_P31 = new Set(['Q5398426', 'Q581714', 'Q1259759', 'Q63952888']);
    const EXCLUDE_P31 = new Set(['Q7889', 'Q24862', 'Q17517379', 'Q482994', 'Q21191270', 'Q571']);

    for (const qid of memberQids) {
      const e = bulkData.entities[qid];
      if (!e?.claims) continue;
      const imdbRaw = e.claims.P345?.[0]?.mainsnak?.datavalue?.value;
      const imdbId = typeof imdbRaw === 'string' ? imdbRaw.trim().toLowerCase() : '';
      if (!/^tt\d{6,10}$/i.test(imdbId) || seenImdb.has(imdbId)) continue;

      const p31List = (e.claims.P31 || [])
        .map(c => {
          const v = c.mainsnak?.datavalue?.value;
          return typeof v === 'object' && v?.id ? v.id : '';
        })
        .filter(Boolean);

      if (p31List.some(id => EXCLUDE_P31.has(id))) continue;
      const isSeries = p31List.some(id => SERIES_P31.has(id));
      const isFilm = p31List.some(id => FILM_P31.has(id));
      if (!isFilm && !isSeries && p31List.length > 0) continue;

      const pubVal = e.claims.P577?.[0]?.mainsnak?.datavalue?.value;
      const pubTime = typeof pubVal === 'object' && pubVal?.time ? pubVal.time : '';
      const yearMatch = pubTime.match(/\d{4}/);
      const yearNum = yearMatch ? parseInt(yearMatch[0], 10) : 0;
      if (yearNum > 2027) continue; // skip far-future unproduced placeholders

      seenImdb.add(imdbId);
      rawEntries.push({
        imdbId,
        labelEs: e.labels?.es?.value?.trim(),
        labelEn: e.labels?.en?.value?.trim(),
        year: yearMatch ? yearMatch[0] : '',
        type: isSeries ? 'series' : 'movie'
      });
    }

    if (rawEntries.length === 0) return null;

    // 5. Enrich EVERY verified IMDb entry with real live IMDb rating, year, title fallback, and genres via Cinemeta Meta
    const genreCounts = new Map<string, number>();
    interface EnrichedEntry {
      imdbId: string;
      title: string;
      year: string;
      imdbRating: string;
      type: 'movie' | 'series';
    }

    const enriched: EnrichedEntry[] = [];
    for (let i = 0; i < rawEntries.length; i += 8) {
      const chunk = rawEntries.slice(i, i + 8);
      const batch = await Promise.all(
        chunk.map(async item => {
          const metaJson = await fetchJsonTimeout<{ meta?: RawCinemetaItem }>(
            `https://v3-cinemeta.strem.io/meta/${item.type}/${item.imdbId}.json`,
            3200
          );
          const meta = metaJson?.meta;
          const numRating = parseFloat(String(meta?.imdbRating || ''));
          const imdbRating =
            Number.isFinite(numRating) && numRating > 0 && numRating <= 10
              ? numRating.toFixed(1)
              : '7.0';
          const metaYearMatch = String(meta?.releaseInfo || meta?.year || '').match(/\d{4}/);
          const year = item.year || metaYearMatch?.[0] || '2024';

          if (Array.isArray(meta?.genres)) {
            for (const g of meta.genres) {
              const es = EN_GENRE_TO_ES[g] || g;
              if (es) genreCounts.set(es, (genreCounts.get(es) || 0) + 1);
            }
          }

          const cleanLabelEs =
            item.labelEs && !/^Q\d+$/.test(item.labelEs) ? item.labelEs : undefined;
          const cleanLabelEn =
            item.labelEn && !/^Q\d+$/.test(item.labelEn) ? item.labelEn : undefined;
          const title = cleanLabelEs || meta?.name?.trim() || cleanLabelEn || item.imdbId;

          return {
            imdbId: item.imdbId,
            title,
            year,
            imdbRating,
            type: item.type
          };
        })
      );
      enriched.push(...batch);
    }

    const movies = enriched
      .filter(e => e.type === 'movie')
      .sort((a, b) => (parseInt(a.year, 10) || 9999) - (parseInt(b.year, 10) || 9999));
    const series = enriched
      .filter(e => e.type === 'series')
      .sort((a, b) => (parseInt(a.year, 10) || 9999) - (parseInt(b.year, 10) || 9999));

    // 6. Organize automatically into clean, natural sub-levels matching our preloaded sagas!
    const subLevels: DiscoveredSagaSubLevel[] = [];
    let orderCounter = 1;

    if (movies.length > 0) {
      // Detect natural era splits (year gap >= 7 years when saga has >= 6 films)
      const clusters: EnrichedEntry[][] = [];
      if (movies.length >= 6) {
        let current: EnrichedEntry[] = [movies[0]];
        for (let i = 1; i < movies.length; i++) {
          const prevY = parseInt(movies[i - 1].year, 10) || 0;
          const curY = parseInt(movies[i].year, 10) || 0;
          const gap = prevY > 0 && curY > 0 ? curY - prevY : 0;
          if (gap >= 7 && current.length >= 2 && clusters.length < 3) {
            clusters.push(current);
            current = [movies[i]];
          } else {
            current.push(movies[i]);
          }
        }
        if (current.length > 0) clusters.push(current);
      } else {
        clusters.push(movies);
      }

      // If no big era gap existed but there are 6+ movies, split cleanly into Original Trilogy + Sequels
      if (clusters.length === 1 && movies.length >= 6) {
        const firstPart = movies.slice(0, 3);
        const restPart = movies.slice(3);
        clusters.length = 0;
        clusters.push(firstPart, restPart);
      }

      clusters.forEach((group, idx) => {
        const yStart = group[0]?.year || '';
        const yEnd = group[group.length - 1]?.year || '';
        const span = yStart && yEnd && yStart !== yEnd ? `${yStart}–${yEnd}` : yStart;
        let lvlTitle = 'Saga Principal';
        if (clusters.length === 1) {
          lvlTitle = group.length === 3 ? 'Trilogía Completa' : 'Películas de la Saga';
        } else if (idx === 0) {
          lvlTitle = group.length === 3 ? 'Trilogía Original' : 'Entregas Clásicas';
        } else if (idx === clusters.length - 1) {
          lvlTitle = 'Secuelas y Nueva Era';
        } else {
          lvlTitle = `Etapa ${idx + 1}`;
        }

        subLevels.push({
          id: `lvl-${idx + 1}-movies`,
          title: span ? `${lvlTitle} (${span})` : lvlTitle,
          subtitle: `${group.length} ${group.length === 1 ? 'película' : 'películas'} en orden cronológico`,
          entries: group.map(m => ({
            order: orderCounter++,
            imdbId: m.imdbId,
            title: m.title,
            year: m.year,
            imdbRating: m.imdbRating
          }))
        });
      });
    }

    if (series.length > 0) {
      subLevels.push({
        id: `lvl-${subLevels.length + 1}-series`,
        title: 'Series y Spin-offs de TV',
        subtitle: 'Producciones televisivas oficiales del universo',
        entries: series.map(s => ({
          order: orderCounter++,
          imdbId: s.imdbId,
          title: s.title,
          year: s.year,
          imdbRating: s.imdbRating,
          type: 'series',
          note: 'Serie'
        }))
      });
    }

    if (subLevels.length === 0) return null;

    const topGenres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([g]) => g)
      .slice(0, 3);
    const category = inferSagaCategoryFromGenres(topGenres);

    const esName = franEntity?.labels?.es?.value?.trim();
    const enName = franEntity?.labels?.en?.value?.trim();
    const displayTitle =
      esName && enName && normalizeSagaCompareText(esName) !== normalizeSagaCompareText(enName)
        ? `${esName} (${enName})`
        : esName || enName || rawQuery;

    const totalCount = subLevels.reduce((sum, l) => sum + l.entries.length, 0);
    const allYears = enriched.map(e => parseInt(e.year, 10)).filter(y => y > 1900 && y < 2030);
    const yearSpan =
      allYears.length >= 2
        ? ` (${Math.min(...allYears)}–${Math.max(...allYears)})`
        : allYears.length === 1
        ? ` (${allYears[0]})`
        : '';

    const rawDescEs = franEntity?.descriptions?.es?.value?.trim();
    const description =
      rawDescEs && rawDescEs.length >= 25
        ? `${rawDescEs[0].toUpperCase()}${rawDescEs.slice(1)}. ${totalCount} entregas verificadas en IMDb${yearSpan}.`
        : `Colección completa de ${esName || enName || rawQuery}${yearSpan} con ${totalCount} entregas verificadas en IMDb, organizadas por subniveles en orden cronológico.`;

    // Prefer the highest-rated or first entry from the first movie sublevel as cover
    const coverEntry = subLevels[0].entries[0];

    return {
      id: slugifySagaId(displayTitle),
      title: displayTitle,
      category,
      description,
      coverImdbId: coverEntry.imdbId,
      genres: topGenres.length > 0 ? topGenres : [category],
      popularityRank: 45,
      isCustom: true,
      subLevels
    };
  }

  app.post('/api/sagas/discover', aiRouteLimiter, async (req: Request, res: Response) => {
    const rawQuery = String((req.body as { query?: string })?.query || '')
      .replace(/[\r\n\t]+/g, ' ')
      .trim()
      .slice(0, 100);

    if (rawQuery.length < 2) {
      res.status(400).json({ error: 'Escribe el nombre de una saga o franquicia (mínimo 2 letras).' });
      return;
    }

    // Strategy 1 (Primary, Zero-Key, 100% Authoritative IMDb IDs): Wikidata Franchise Graph + Cinemeta Meta
    try {
      const wikidataSaga = await discoverSagaViaWikidata(rawQuery);
      if (wikidataSaga && wikidataSaga.subLevels.reduce((s, l) => s + l.entries.length, 0) >= 2) {
        res.json({ saga: wikidataSaga });
        return;
      }
    } catch {
      // Continue to Gemini / Cinemeta strategies
    }

    interface BlueprintEntry {
      titleEs: string;
      englishTitle: string;
      year: string;
      type: 'movie' | 'series';
      note?: string;
    }
    interface BlueprintSubLevel {
      title: string;
      subtitle?: string;
      entries: BlueprintEntry[];
    }
    interface SagaBlueprint {
      title: string;
      category: AllowedSagaCategory;
      description: string;
      genres: string[];
      subLevels: BlueprintSubLevel[];
    }

    let blueprint: SagaBlueprint | null = null;

    // Strategy 2: Structured franchise blueprint via Gemini (when GEMINI_API_KEY is available)
    if (process.env.GEMINI_API_KEY) {
      try {
        const prompt = `Eres un curador experto en cine, series y franquicias de IMDb.
El usuario quiere agregar la saga o franquicia: "${rawQuery}".
Devuelve un JSON estructurado con TODAS las películas principales (y series spin-off importantes si forman parte clave de la franquicia, máximo 20 títulos en total) organizadas en 1 a 4 subniveles lógicos (por ejemplo: "Trilogía Original", "Secuelas", "Precuelas / Reboot", "Spin-offs y Series") en orden cronológico o de estreno dentro de cada subnivel.
Reglas:
- "title": nombre oficial atractivo en español (y si es muy conocida en inglés, ponlo entre paréntesis, ej: "Destino Final (Final Destination)").
- "category": elige EXACTAMENTE UNA de: Clásicos, Fantasía, Ciencia Ficción, Superhéroes, Acción, Animación, Suspense, Terror.
- "description": 1 sola frase cinematográfica en español describiendo la saga.
- "genres": 2 a 3 géneros en español (ej: ["Terror", "Thriller"]).
- En cada entrega incluye "titleEs" (título en español), "englishTitle" (título oficial exacto en inglés de IMDb para encontrar su ID real), "year" (año de estreno 4 dígitos), "type" ("movie" o "series"), y "note" opcional muy corta ("Precuela", "Spin-off", "Reboot", "Serie", o "").
- Incluye SOLO títulos reales estrenados (hasta 2026). Si el nombre corresponde a una sola película sin secuelas, devuelve igualmente esa película y obras directamente relacionadas del mismo universo si existen.`;

        const aiPromise = ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                category: { type: Type.STRING },
                description: { type: Type.STRING },
                genres: { type: Type.ARRAY, items: { type: Type.STRING } },
                subLevels: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      subtitle: { type: Type.STRING },
                      entries: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            titleEs: { type: Type.STRING },
                            englishTitle: { type: Type.STRING },
                            year: { type: Type.STRING },
                            type: { type: Type.STRING },
                            note: { type: Type.STRING }
                          },
                          required: ['titleEs', 'englishTitle', 'year', 'type']
                        }
                      }
                    },
                    required: ['title', 'entries']
                  }
                }
              },
              required: ['title', 'category', 'description', 'genres', 'subLevels']
            }
          }
        });

        const timeoutPromise = new Promise<null>(resolve =>
          setTimeout(() => resolve(null), 9000)
        );
        const aiResponse = await Promise.race([aiPromise, timeoutPromise]);

        const parsed = JSON.parse(aiResponse?.text || '{}') as Partial<SagaBlueprint>;
        if (parsed.title && Array.isArray(parsed.subLevels) && parsed.subLevels.length > 0) {
          const validCat = ALLOWED_SAGA_CATEGORIES.includes(
            parsed.category as AllowedSagaCategory
          )
            ? (parsed.category as AllowedSagaCategory)
            : 'Acción';
          blueprint = {
            title: String(parsed.title).trim(),
            category: validCat,
            description:
              String(parsed.description || '').trim() ||
              `Colección completa de ${parsed.title} organizada por entregas y subniveles.`,
            genres:
              Array.isArray(parsed.genres) && parsed.genres.length > 0
                ? parsed.genres.map(g => String(g).trim()).filter(Boolean).slice(0, 3)
                : [validCat],
            subLevels: parsed.subLevels.slice(0, 5).map(sl => ({
              title: String(sl.title || 'Saga Principal').trim(),
              subtitle: sl.subtitle ? String(sl.subtitle).trim() : undefined,
              entries: (Array.isArray(sl.entries) ? sl.entries : [])
                .slice(0, 12)
                .map(e => ({
                  titleEs: String(e.titleEs || e.englishTitle || '').trim(),
                  englishTitle: String(e.englishTitle || e.titleEs || '').trim(),
                  year: String(e.year || '').match(/\d{4}/)?.[0] || '',
                  type: (e.type === 'series' ? 'series' : 'movie') as 'movie' | 'series',
                  note: e.note ? String(e.note).trim().slice(0, 24) : undefined
                }))
                .filter(e => e.titleEs.length > 0)
            }))
          };
        }
      } catch {
        // Gracefully fall back to direct Cinemeta/IMDb search below
      }
    }

    // Strategy 2: Resolve EVERY blueprint entry against live IMDb/Cinemeta in parallel (chunked by 6)
    const builtSubLevels: DiscoveredSagaSubLevel[] = [];
    const globalSeenImdb = new Set<string>();
    let globalOrder = 1;

    if (blueprint) {
      for (let sIdx = 0; sIdx < blueprint.subLevels.length; sIdx++) {
        const sl = blueprint.subLevels[sIdx];
        const resolvedEntries: DiscoveredSagaEntry[] = [];

        // Process in batches of 6 to keep latency fast & polite to upstream APIs
        for (let i = 0; i < sl.entries.length; i += 6) {
          const chunk = sl.entries.slice(i, i + 6);
          const results = await Promise.all(
            chunk.map(async entry => {
              const match = await resolveSagaEntryOnImdb(
                entry.englishTitle,
                entry.titleEs,
                entry.year,
                entry.type
              );
              return { entry, match };
            })
          );

          for (const { entry, match } of results) {
            if (!match || globalSeenImdb.has(match.imdbId)) continue;
            globalSeenImdb.add(match.imdbId);
            resolvedEntries.push({
              order: globalOrder++,
              imdbId: match.imdbId,
              title: entry.titleEs || entry.englishTitle,
              year: match.year,
              imdbRating: match.imdbRating,
              type: match.type === 'series' ? 'series' : undefined,
              note: entry.note || undefined
            });
          }
        }

        if (resolvedEntries.length > 0) {
          builtSubLevels.push({
            id: `lvl-${sIdx + 1}-${slugifySagaId(sl.title).slice(0, 24)}`,
            title: sl.title,
            subtitle: sl.subtitle,
            entries: resolvedEntries
          });
        }
      }
    }

    // Strategy 3: Pure Cinemeta/IMDb fallback if Gemini wasn't available or resolved 0 entries
    if (builtSubLevels.length === 0) {
      const [moviesFound, seriesFound] = await Promise.all([
        fetchCinemetaListSafe(
          `https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(rawQuery)}.json`,
          'movie'
        ),
        fetchCinemetaListSafe(
          `https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(rawQuery)}.json`,
          'series'
        )
      ]);

      const queryTokens = normalizeSagaCompareText(rawQuery)
        .split(' ')
        .filter(t => t.length >= 2);
      const matchesFranchise = (title: string) => {
        const norm = normalizeSagaCompareText(title);
        if (norm.includes(normalizeSagaCompareText(rawQuery))) return true;
        if (queryTokens.length === 0) return false;
        const hits = queryTokens.filter(tok => norm.includes(tok)).length;
        return hits >= Math.max(1, Math.ceil(queryTokens.length * 0.6));
      };

      const filteredMovies = moviesFound
        .filter(m => matchesFranchise(m.title))
        .sort((a, b) => (parseInt(a.year, 10) || 9999) - (parseInt(b.year, 10) || 9999))
        .slice(0, 12);
      const filteredSeries = seriesFound
        .filter(s => matchesFranchise(s.title))
        .sort((a, b) => (parseInt(a.year, 10) || 9999) - (parseInt(b.year, 10) || 9999))
        .slice(0, 6);

      if (filteredMovies.length > 0) {
        builtSubLevels.push({
          id: 'lvl-1-movies',
          title: 'Películas de la Saga',
          subtitle: 'Ordenadas cronológicamente por año de estreno',
          entries: filteredMovies.map(m => ({
            order: globalOrder++,
            imdbId: m.imdbId,
            title: m.title,
            year: m.year,
            imdbRating: m.imdbRating === 'Nuevo' ? '7.0' : m.imdbRating
          }))
        });
      }
      if (filteredSeries.length > 0) {
        builtSubLevels.push({
          id: 'lvl-2-series',
          title: 'Series y Spin-offs',
          subtitle: 'Entregas televisivas del mismo universo',
          entries: filteredSeries.map(s => ({
            order: globalOrder++,
            imdbId: s.imdbId,
            title: s.title,
            year: s.year,
            imdbRating: s.imdbRating === 'Nuevo' ? '7.0' : s.imdbRating,
            type: 'series',
            note: 'Serie'
          }))
        });
      }

      if (builtSubLevels.length > 0 && !blueprint) {
        const firstGenres = filteredMovies[0]?.genres || filteredSeries[0]?.genres || ['Acción'];
        const inferredCat: AllowedSagaCategory = firstGenres.includes('Terror')
          ? 'Terror'
          : firstGenres.includes('Animación')
          ? 'Animación'
          : firstGenres.includes('Ciencia Ficción')
          ? 'Ciencia Ficción'
          : firstGenres.includes('Fantasía')
          ? 'Fantasía'
          : firstGenres.includes('Thriller') || firstGenres.includes('Misterio')
          ? 'Suspense'
          : 'Acción';

        blueprint = {
          title: rawQuery
            .split(' ')
            .map(w => (w ? w[0].toUpperCase() + w.slice(1) : w))
            .join(' '),
          category: inferredCat,
          description: `Colección de entregas de ${rawQuery} verificadas en IMDb y listas para reproducir en El Sitio.`,
          genres: firstGenres.slice(0, 3),
          subLevels: []
        };
      }
    }

    if (builtSubLevels.length === 0 || !blueprint) {
      res.status(404).json({
        error: `No encontramos entregas verificadas en IMDb para «${rawQuery}». Intenta con el nombre más conocido de la saga (en español o inglés).`
      });
      return;
    }

    const firstEntry = builtSubLevels[0].entries[0];
    const discoveredSaga: DiscoveredSagaPayload = {
      id: slugifySagaId(blueprint.title),
      title: blueprint.title,
      category: blueprint.category,
      description: blueprint.description,
      coverImdbId: firstEntry.imdbId,
      genres: blueprint.genres.length > 0 ? blueprint.genres : [blueprint.category],
      popularityRank: 45,
      isCustom: true,
      subLevels: builtSubLevels
    };

    res.json({ saga: discoveredSaga });
  });

  // 7A. Native Anime Catalog, Live Search & IMDb Resolver (AniList GraphQL + IMDb/Cinemeta)
  interface NativeAnimeItem {
    anilistId: number;
    title: string;
    romajiTitle: string;
    nativeTitle?: string;
    type: 'series' | 'movie';
    format: string;
    status: string;
    year: string;
    score: string;
    episodes?: number;
    nextEpisode?: number;
    genres: string[];
    posterUrl: string;
    backdropUrl: string;
    synopsis: string;
    trailerYoutubeId?: string;
  }

  const ANILIST_GENRE_TO_ES: Record<string, string> = {
    Action: 'Acción',
    Adventure: 'Aventura',
    Comedy: 'Comedia',
    Drama: 'Drama',
    Fantasy: 'Fantasía',
    Horror: 'Terror',
    Mystery: 'Misterio',
    Psychological: 'Psicológico',
    Romance: 'Romance',
    'Sci-Fi': 'Ciencia Ficción',
    'Slice of Life': 'Recuentos de la Vida',
    Sports: 'Deportes',
    Supernatural: 'Sobrenatural',
    Thriller: 'Suspense',
    Mecha: 'Mecha',
    Music: 'Música'
  };

  const ES_GENRE_TO_ANILIST: Record<string, string> = Object.fromEntries(
    Object.entries(ANILIST_GENRE_TO_ES).map(([en, es]) => [es.toLowerCase(), en])
  );

  const stripHtmlTags = (raw?: string | null): string =>
    (raw || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();

  type AniListRawMedia = {
    id: number;
    title?: { english?: string | null; romaji?: string | null; native?: string | null };
    format?: string | null;
    status?: string | null;
    seasonYear?: number | null;
    startDate?: { year?: number | null };
    averageScore?: number | null;
    episodes?: number | null;
    nextAiringEpisode?: { episode?: number | null } | null;
    genres?: string[] | null;
    coverImage?: { extraLarge?: string | null; large?: string | null } | null;
    bannerImage?: string | null;
    description?: string | null;
    trailer?: { id?: string | null; site?: string | null } | null;
  };

  const mapAniListMedia = (m: AniListRawMedia): NativeAnimeItem => {
    const title = (m.title?.english || m.title?.romaji || m.title?.native || 'Anime').trim();
    const romajiTitle = (m.title?.romaji || title).trim();
    const format = (m.format || 'TV').toUpperCase();
    const type: 'series' | 'movie' = format === 'MOVIE' ? 'movie' : 'series';
    const yearNum = m.seasonYear || m.startDate?.year;
    const scoreStr =
      typeof m.averageScore === 'number' && m.averageScore > 0
        ? (m.averageScore / 10).toFixed(1)
        : '8.0';
    const posterUrl = m.coverImage?.extraLarge || m.coverImage?.large || '';
    const backdropUrl = m.bannerImage || posterUrl;
    const genresEs = (m.genres || [])
      .map(g => ANILIST_GENRE_TO_ES[g] || g)
      .filter(Boolean)
      .slice(0, 4);
    if (!genresEs.includes('Anime')) {
      genresEs.unshift('Anime');
    }

    return {
      anilistId: m.id,
      title,
      romajiTitle,
      nativeTitle: m.title?.native || undefined,
      type,
      format,
      status: m.status || 'FINISHED',
      year: yearNum ? String(yearNum) : '2025',
      score: scoreStr,
      episodes: m.episodes || undefined,
      nextEpisode: m.nextAiringEpisode?.episode || undefined,
      genres: genresEs,
      posterUrl,
      backdropUrl,
      synopsis:
        stripHtmlTags(m.description) ||
        `${title} disponible para abrir directamente en El Sitio con seguimiento de capítulos y progreso sincronizado.`,
      trailerYoutubeId:
        m.trailer?.site === 'youtube' && m.trailer?.id ? m.trailer.id : undefined
    };
  };

  const ANILIST_MEDIA_FIELDS = `
    id
    title { english romaji native }
    format
    status
    seasonYear
    startDate { year }
    averageScore
    episodes
    nextAiringEpisode { episode }
    genres
    coverImage { extraLarge large }
    bannerImage
    description(asHtml: false)
    trailer { id site }
  `;

  let animeCatalogCache: {
    expiresAt: number;
    data: {
      airing: NativeAnimeItem[];
      trending: NativeAnimeItem[];
      topRated: NativeAnimeItem[];
      movies: NativeAnimeItem[];
    };
  } | null = null;

  const animeSearchCache = new Map<
    string,
    { expiresAt: number; items: NativeAnimeItem[]; hasMore: boolean }
  >();
  const animeImdbResolveCache = new Map<
    string,
    { expiresAt: number; payload: Record<string, unknown> }
  >();

  app.get('/api/anime/catalog', async (_req: Request, res: Response) => {
    if (animeCatalogCache && Date.now() < animeCatalogCache.expiresAt) {
      res.json(animeCatalogCache.data);
      return;
    }

    const query = `
      query AnimeHubCatalog {
        airing: Page(page: 1, perPage: 16) {
          media(type: ANIME, status: RELEASING, isAdult: false, sort: POPULARITY_DESC) {
            ${ANILIST_MEDIA_FIELDS}
          }
        }
        trending: Page(page: 1, perPage: 16) {
          media(type: ANIME, isAdult: false, sort: TRENDING_DESC) {
            ${ANILIST_MEDIA_FIELDS}
          }
        }
        topRated: Page(page: 1, perPage: 16) {
          media(type: ANIME, isAdult: false, sort: SCORE_DESC) {
            ${ANILIST_MEDIA_FIELDS}
          }
        }
        movies: Page(page: 1, perPage: 16) {
          media(type: ANIME, format: MOVIE, isAdult: false, sort: POPULARITY_DESC) {
            ${ANILIST_MEDIA_FIELDS}
          }
        }
      }
    `;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const upstream = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'CineStreamVault/1.0'
        },
        body: JSON.stringify({ query })
      });
      clearTimeout(timeout);

      if (upstream.ok) {
        const json = (await upstream.json()) as {
          data?: {
            airing?: { media?: AniListRawMedia[] };
            trending?: { media?: AniListRawMedia[] };
            topRated?: { media?: AniListRawMedia[] };
            movies?: { media?: AniListRawMedia[] };
          };
        };
        const payload = {
          airing: (json.data?.airing?.media || []).map(mapAniListMedia),
          trending: (json.data?.trending?.media || []).map(mapAniListMedia),
          topRated: (json.data?.topRated?.media || []).map(mapAniListMedia),
          movies: (json.data?.movies?.media || []).map(mapAniListMedia)
        };
        animeCatalogCache = {
          expiresAt: Date.now() + 15 * 60 * 1000,
          data: payload
        };
        res.json(payload);
        return;
      }
    } catch {
      // Fallback gracefully below
    }

    res.json({ airing: [], trending: [], topRated: [], movies: [], fallback: true });
  });

  app.get('/api/anime/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const rawGenre = String(req.query.genre || '').trim();
    const page = Math.max(1, Math.min(20, parseInt(String(req.query.page || '1'), 10) || 1));
    const perPage = Math.max(
      12,
      Math.min(36, parseInt(String(req.query.perPage || '24'), 10) || 24)
    );
    const mappedGenre =
      rawGenre && rawGenre !== 'Todos'
        ? ES_GENRE_TO_ANILIST[rawGenre.toLowerCase()] || rawGenre
        : undefined;

    if (!q && !mappedGenre) {
      res.json({ items: [], page, hasMore: false });
      return;
    }

    const cacheKey = `${q.toLowerCase()}::${mappedGenre || ''}::p${page}::n${perPage}`;
    const cached = animeSearchCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json({ items: cached.items, page, hasMore: cached.hasMore });
      return;
    }

    const query = `
      query SearchAnime($search: String, $genre: String, $page: Int, $perPage: Int) {
        Page(page: $page, perPage: $perPage) {
          pageInfo {
            hasNextPage
          }
          media(
            type: ANIME
            isAdult: false
            search: $search
            genre: $genre
            sort: [POPULARITY_DESC, SCORE_DESC]
          ) {
            ${ANILIST_MEDIA_FIELDS}
          }
        }
      }
    `;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6500);
      const upstream = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'CineStreamVault/1.0'
        },
        body: JSON.stringify({
          query,
          variables: {
            search: q || undefined,
            genre: mappedGenre || undefined,
            page,
            perPage
          }
        })
      });
      clearTimeout(timeout);

      if (upstream.ok) {
        const json = (await upstream.json()) as {
          data?: {
            Page?: {
              pageInfo?: { hasNextPage?: boolean };
              media?: AniListRawMedia[];
            };
          };
        };
        const items = (json.data?.Page?.media || []).map(mapAniListMedia);
        const hasMore = Boolean(json.data?.Page?.pageInfo?.hasNextPage) && items.length > 0;
        animeSearchCache.set(cacheKey, {
          expiresAt: Date.now() + 5 * 60 * 1000,
          items,
          hasMore
        });
        res.json({ items, page, hasMore });
        return;
      }
    } catch {
      // Fallback empty
    }

    res.json({ items: [], page, hasMore: false });
  });

  app.get('/api/anime/resolve-imdb', async (req: Request, res: Response) => {
    const title = String(req.query.title || '').trim().slice(0, 140);
    const romaji = String(req.query.romaji || '').trim().slice(0, 140);
    const yearStr = String(req.query.year || '').trim().slice(0, 8);
    const mediaType: 'series' | 'movie' = req.query.type === 'movie' ? 'movie' : 'series';

    if (!title && !romaji) {
      res.status(400).json({ found: false, error: 'Se requiere el título del anime.' });
      return;
    }

    const cacheKey = `${title.toLowerCase()}|${romaji.toLowerCase()}|${mediaType}|${yearStr}`;
    const cached = animeImdbResolveCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json(cached.payload);
      return;
    }

    // Strip season/cour suffixes because IMDb groups all seasons under a single ttID
    const stripSeasonSuffix = (raw: string) =>
      raw
        .replace(/[:\-–]\s*(season|part|cour|arc)\s*\d+.*$/i, '')
        .replace(/\b(season\s*\d+|part\s*\d+|cour\s*\d+|\d+(st|nd|rd|th)\s+season|final\s+season)\b/gi, '')
        .replace(/\b(II|III|IV|V)\s*$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const searchQueries = Array.from(
      new Set(
        [
          stripSeasonSuffix(title),
          title,
          stripSeasonSuffix(romaji),
          romaji
        ]
          .map(s => s.trim())
          .filter(s => s.length >= 2)
      )
    ).slice(0, 3);

    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    type ImdbSuggestEntry = {
      id: string;
      l: string;
      q?: string;
      qid?: string;
      y?: number;
      yr?: string;
      s?: string;
      i?: { imageUrl?: string };
    };

    const queryImdbSuggest = async (term: string): Promise<ImdbSuggestEntry[]> => {
      const cleanTerm = term.replace(/[^\w\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!cleanTerm) return [];
      const firstChar = cleanTerm[0].toLowerCase().replace(/[^a-z0-9]/, 'a') || 'a';
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4500);
        const url = `https://v3.sg.media-imdb.com/suggestion/${encodeURIComponent(
          firstChar
        )}/${encodeURIComponent(cleanTerm.toLowerCase())}.json`;
        const r = await fetch(url, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        clearTimeout(timer);
        if (!r.ok) return [];
        const data = (await r.json()) as { d?: ImdbSuggestEntry[] };
        return (data.d || []).filter(item => item.id && /^tt\d{6,10}$/i.test(item.id));
      } catch {
        return [];
      }
    };

    try {
      const candidateBatches = await Promise.all(searchQueries.map(queryImdbSuggest));
      const uniqueMap = new Map<string, ImdbSuggestEntry>();
      for (const batch of candidateBatches) {
        for (const entry of batch) {
          if (!uniqueMap.has(entry.id)) {
            uniqueMap.set(entry.id, entry);
          }
        }
      }

      const targetYear = parseInt(yearStr, 10) || 0;
      const targetNorms = searchQueries.map(normalize);

      let bestEntry: ImdbSuggestEntry | null = null;
      let bestScore = -1;

      for (const cand of uniqueMap.values()) {
        const qid = (cand.qid || cand.q || '').toLowerCase();
        // Skip video games / shorts / podcasts when looking for anime TV/movies
        if (qid.includes('game') || qid.includes('podcast')) continue;

        let score = 0;
        const isCandSeries = qid.includes('tv') || qid.includes('series') || Boolean(cand.yr);
        const isCandMovie = qid.includes('movie') || qid.includes('feature') || !isCandSeries;

        if (mediaType === 'series' && isCandSeries) score += 35;
        if (mediaType === 'movie' && isCandMovie) score += 35;

        const candNorm = normalize(cand.l);
        for (const tn of targetNorms) {
          if (candNorm === tn) {
            score += 55;
            break;
          }
          if (candNorm.includes(tn) || tn.includes(candNorm)) {
            score += 32;
            break;
          }
          const tWords = tn.split(' ').filter(w => w.length > 2);
          const overlap = tWords.filter(w => candNorm.includes(w)).length;
          if (tWords.length > 0 && overlap > 0) {
            score += Math.round((overlap / tWords.length) * 28);
          }
        }

        if (targetYear && cand.y) {
          const diff = Math.abs(targetYear - cand.y);
          if (diff === 0) score += 16;
          else if (diff <= 2) score += 10;
          else if (mediaType === 'series' && cand.y < targetYear && diff <= 12) score += 8;
        }

        if (score > bestScore) {
          bestScore = score;
          bestEntry = cand;
        }
      }

      if (!bestEntry || bestScore < 35) {
        const notFoundPayload = { found: false };
        animeImdbResolveCache.set(cacheKey, {
          expiresAt: Date.now() + 30 * 60 * 1000,
          payload: notFoundPayload
        });
        res.json(notFoundPayload);
        return;
      }

      const resolvedType: 'series' | 'movie' =
        (bestEntry.qid || bestEntry.q || '').toLowerCase().includes('tv') || Boolean(bestEntry.yr)
          ? 'series'
          : mediaType;

      const resolvedPayload = {
        found: true,
        imdbId: bestEntry.id,
        title: bestEntry.l || title,
        type: resolvedType,
        year: bestEntry.yr || (bestEntry.y ? String(bestEntry.y) : yearStr || '2025'),
        cast: bestEntry.s || 'Reparto de Voz Japonés',
        imdbPosterUrl: bestEntry.i?.imageUrl || ''
      };

      animeImdbResolveCache.set(cacheKey, {
        expiresAt: Date.now() + 6 * 60 * 60 * 1000,
        payload: resolvedPayload
      });
      res.json(resolvedPayload);
    } catch {
      res.json({ found: false });
    }
  });

  // 7B. Live Sports Scoreboard & Schedule (Public ESPN Scoreboard JSON Feeds)
  app.get('/api/sports/scoreboard', async (req: Request, res: Response) => {
    const sport = ((req.query.sport as string) || 'futbol').toLowerCase();

    const feedMap: Record<string, Array<{ league: string; url: string }>> = {
      futbol: [
        {
          league: 'UEFA Champions League',
          url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard'
        },
        {
          league: 'LaLiga España',
          url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1/scoreboard'
        },
        {
          league: 'Premier League',
          url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard'
        },
        {
          league: 'Liga MX',
          url: 'https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard'
        }
      ],
      nba: [
        {
          league: 'NBA',
          url: 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard'
        }
      ],
      nfl: [
        {
          league: 'NFL',
          url: 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard'
        }
      ],
      mlb: [
        {
          league: 'MLB',
          url: 'https://site.api.espn.com/apis/site/v2/sports/baseball/mlb/scoreboard'
        }
      ],
      ufc: [
        {
          league: 'UFC / MMA',
          url: 'https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard'
        }
      ]
    };

    const feeds = feedMap[sport] || feedMap.futbol;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5500);

      const responses = await Promise.all(
        feeds.map(async feed => {
          try {
            const r = await fetch(feed.url, {
              signal: controller.signal,
              headers: { 'User-Agent': 'Mozilla/5.0' }
            });
            if (!r.ok) return [];
            const json = (await r.json()) as {
              events?: Array<{
                id?: string;
                name?: string;
                shortName?: string;
                date?: string;
                status?: { type?: { state?: string; shortDetail?: string } };
                competitions?: Array<{
                  broadcasts?: Array<{ names?: string[] }>;
                  competitors?: Array<{
                    homeAway?: string;
                    score?: string;
                    winner?: boolean;
                    team?: { displayName?: string; shortDisplayName?: string; logo?: string };
                    athlete?: { fullName?: string; shortName?: string; flag?: { href?: string } };
                  }>;
                }>;
              }>;
            };

            return (json.events || []).slice(0, 12).map(ev => {
              const comp = ev.competitions?.[0];
              const competitors = comp?.competitors || [];
              const homeRaw =
                competitors.find(c => c.homeAway === 'home') || competitors[0];
              const awayRaw =
                competitors.find(c => c.homeAway === 'away') || competitors[1];

              const mapTeam = (c?: typeof homeRaw) => ({
                name: c?.team?.displayName || c?.athlete?.fullName || 'Por confirmar',
                shortName: c?.team?.shortDisplayName || c?.athlete?.shortName || 'TBD',
                logo: c?.team?.logo || c?.athlete?.flag?.href || '',
                score: c?.score || '0',
                winner: Boolean(c?.winner)
              });

              const stateRaw = ev.status?.type?.state;
              const statusState: 'pre' | 'in' | 'post' =
                stateRaw === 'in' ? 'in' : stateRaw === 'post' ? 'post' : 'pre';

              const espnPathMatch = feed.url.match(/\/sports\/([a-z]+\/[a-z0-9.]+)\/scoreboard/i);

              return {
                id: `${feed.league}-${ev.id || Math.random()}`,
                espnEventId: ev.id || '',
                espnPath: espnPathMatch ? espnPathMatch[1] : '',
                league: feed.league,
                sport,
                name: ev.name || 'Evento Deportivo',
                shortName: ev.shortName || ev.name || 'Evento',
                date: ev.date || new Date().toISOString(),
                statusState,
                statusDetail: ev.status?.type?.shortDetail || '',
                home: mapTeam(homeRaw),
                away: mapTeam(awayRaw),
                broadcast: comp?.broadcasts?.[0]?.names?.[0]
              };
            });
          } catch {
            return [];
          }
        })
      );

      clearTimeout(timeout);
      const merged = responses
        .flat()
        .sort((a, b) => {
          const priority = { in: 0, pre: 1, post: 2 };
          if (priority[a.statusState] !== priority[b.statusState]) {
            return priority[a.statusState] - priority[b.statusState];
          }
          return new Date(a.date).getTime() - new Date(b.date).getTime();
        });

      res.json({ events: merged });
    } catch {
      res.json({ events: [] });
    }
  });

  // 6a. Live Sports Event Detail (Venue, Live Stats, Key Plays & Official Highlights inside La App)
  app.get('/api/sports/event', async (req: Request, res: Response) => {
    const rawPath = String(req.query.path || '').trim();
    const rawEventId = String(req.query.eventId || '').trim();

    if (!/^[a-z]+\/[a-z0-9.]+$/i.test(rawPath) || !/^\d{5,15}$/.test(rawEventId)) {
      res.status(400).json({ error: 'Parámetros de evento deportivo inválidos' });
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5500);
      const url = `https://site.api.espn.com/apis/site/v2/sports/${rawPath}/summary?event=${rawEventId}`;
      const r = await fetch(url, {
        signal: controller.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });
      clearTimeout(timeout);

      if (!r.ok) {
        res.json({ venue: '', stats: [], keyEvents: [], highlights: [], news: [] });
        return;
      }

      const data = (await r.json()) as {
        gameInfo?: {
          venue?: { fullName?: string; address?: { city?: string; country?: string } };
        };
        boxscore?: {
          teams?: Array<{
            homeAway?: string;
            team?: { displayName?: string };
            statistics?: Array<{ label?: string; name?: string; displayValue?: string }>;
          }>;
        };
        keyEvents?: Array<{
          clock?: { displayValue?: string };
          type?: { text?: string };
          text?: string;
          team?: { displayName?: string };
        }>;
        scoringPlays?: Array<{
          clock?: { displayValue?: string };
          period?: { number?: number };
          text?: string;
          team?: { displayName?: string };
        }>;
        videos?: Array<{
          id?: number | string;
          headline?: string;
          thumbnail?: string;
          duration?: number;
          links?: {
            source?: {
              HD?: { href?: string };
              mezzanine?: { href?: string };
              full?: { href?: string };
              href?: string;
            };
          };
        }>;
        news?: {
          articles?: Array<{
            headline?: string;
            description?: string;
            published?: string;
          }>;
        };
      };

      const venueObj = data.gameInfo?.venue;
      const venue = [venueObj?.fullName, venueObj?.address?.city, venueObj?.address?.country]
        .filter(Boolean)
        .join(', ');

      // Pair home vs away team statistics cleanly
      const boxTeams = data.boxscore?.teams || [];
      const homeBox = boxTeams.find(t => t.homeAway === 'home') || boxTeams[0];
      const awayBox = boxTeams.find(t => t.homeAway === 'away') || boxTeams[1];
      const awayStatMap = new Map(
        (awayBox?.statistics || []).map(s => [s.name || s.label || '', s.displayValue || '—'])
      );
      const stats = (homeBox?.statistics || [])
        .slice(0, 10)
        .map(s => ({
          label: s.label || s.name || 'Estadística',
          homeValue: s.displayValue || '—',
          awayValue: awayStatMap.get(s.name || s.label || '') || '—'
        }))
        .filter(s => s.homeValue !== '—' || s.awayValue !== '—');

      const rawKeyEvents = data.keyEvents || data.scoringPlays || [];
      const keyEvents = rawKeyEvents.slice(0, 14).map((ev, idx) => ({
        id: `ke-${idx}`,
        clock: ev.clock?.displayValue || '',
        type: 'type' in ev && ev.type?.text ? ev.type.text : 'Jugada Destacada',
        text: ev.text || '',
        team: ev.team?.displayName || ''
      }));

      const highlights = (data.videos || [])
        .map(v => ({
          id: String(v.id || Math.random()),
          headline: v.headline || 'Resumen Oficial',
          thumbnail: v.thumbnail || '',
          duration: v.duration || 0,
          mp4Url:
            v.links?.source?.HD?.href ||
            v.links?.source?.full?.href ||
            v.links?.source?.mezzanine?.href ||
            v.links?.source?.href ||
            ''
        }))
        .filter(v => v.mp4Url.startsWith('http'))
        .slice(0, 6);

      const news = (data.news?.articles || []).slice(0, 4).map((a, idx) => ({
        id: `news-${idx}`,
        headline: a.headline || '',
        description: a.description || ''
      }));

      res.json({ venue, stats, keyEvents, highlights, news });
    } catch {
      res.json({ venue: '', stats: [], keyEvents: [], highlights: [], news: [] });
    }
  });

  // 6b. SSRF-Hardened Reachability & Latency Probe for User-Saved Sports Sources (DNS + Redirect Hop Verified)
  app.post('/api/sports/probe', probeLimiter, async (req: Request, res: Response) => {
    const { urls } = req.body as { urls?: unknown };
    if (!Array.isArray(urls) || urls.length === 0) {
      res.status(400).json({ error: 'Se requiere una lista de URLs para comprobar.' });
      return;
    }

    const limitedUrls = urls
      .filter((u): u is string => typeof u === 'string' && u.length <= 512)
      .slice(0, 12);

    const results = await Promise.all(
      limitedUrls.map(async rawUrl => {
        const started = Date.now();
        try {
          const fetched = await safeFetchPublicUrl(rawUrl, {
            method: 'HEAD',
            timeoutMs: 4500,
            maxRedirects: 3
          });
          if (!fetched) {
            return {
              url: rawUrl,
              status: 'offline' as const,
              latencyMs: Date.now() - started,
              httpCode: 0,
              blocksIframe: false
            };
          }
          const { response } = fetched;
          const latencyMs = Date.now() - started;
          const reachable = response.status >= 200 && response.status < 500;
          const xfo = (response.headers.get('x-frame-options') || '').toUpperCase();
          const csp = (response.headers.get('content-security-policy') || '').toLowerCase();
          const blocksIframe =
            xfo.includes('DENY') ||
            xfo.includes('SAMEORIGIN') ||
            /frame-ancestors\s+('none'|'self')/.test(csp);
          return {
            url: rawUrl,
            status: reachable ? ('online' as const) : ('degraded' as const),
            latencyMs,
            httpCode: response.status,
            blocksIframe
          };
        } catch {
          return {
            url: rawUrl,
            status: 'offline' as const,
            latencyMs: Date.now() - started,
            httpCode: 0,
            blocksIframe: false
          };
        }
      })
    );

    res.json({ results, checkedAt: new Date().toISOString() });
  });

  // 6d. Live Public Free Sports HLS (.m3u8) Channels Catalog (Cached 30 min)
  interface LiveSportsChannel {
    id: string;
    name: string;
    url: string;
    logo: string;
    category: 'Destacados' | 'Fútbol' | 'Español' | 'Combate' | 'Baloncesto' | 'Motor' | 'Multideporte';
    language: 'ES' | 'EN' | 'INT';
    quality: string;
    priority: number;
  }

  let cachedSportsChannels: { fetchedAt: number; channels: LiveSportsChannel[] } | null = null;

  const classifySportsChannel = (
    name: string,
    tvgId: string
  ): {
    category: LiveSportsChannel['category'];
    language: LiveSportsChannel['language'];
    priority: number;
  } => {
    const low = `${name} ${tvgId}`.toLowerCase();
    const isSpanish =
      /espanol|español|hispanic|spain|mexico|méxico|argentina|colombia|chile|peru|dominic|deporte|futbol|fútbol|gol\b|tyc|tigo|showsport|cdn deportes|win sports|tdn|marca|real madrid|barca|laliga|esp\.|es\b/.test(
        low
      );
    const isEnglishMajor =
      /bein sports|cbs sports|golazo|fifa\+|dazn|espn|fox sports|red bull|nfl|nba|mlb|ufc|pga|tennis|motor|f1|racing|boxing|combat|wrestling|wwe|nhl|olympic/.test(
        low
      );

    let priority = 10;
    if (/bein sports xtra en espanol|fifa\+ hispanic|fifa\+ spain|cdn deportes|canal showsport/.test(low)) {
      priority = 100;
    } else if (/cbs sports golazo|bein sports xtra|bein sports usa|fifa\+ \(1080p\)|espn8|dazn combat|cbs sports hq|red bull tv/.test(low)) {
      priority = 90;
    } else if (isSpanish && /futbol|fútbol|gol|deporte|bein|fifa|showsport|cdn/.test(low)) {
      priority = 80;
    } else if (isSpanish) {
      priority = 65;
    } else if (isEnglishMajor) {
      priority = 55;
    }

    let category: LiveSportsChannel['category'] = 'Multideporte';
    if (/futbol|fútbol|soccer|golazo|fifa|laliga|real madrid|barca|premier|uefa|copa/.test(low)) {
      category = 'Fútbol';
    } else if (/ufc|mma|combat|boxing|fight|wrestling|kickbox|karate|judo|wwe|bellator|pfl/.test(low)) {
      category = 'Combate';
    } else if (/nba|basket|nfl|mlb|nhl|hockey|baseball|cbs sports hq|espn/.test(low)) {
      category = 'Baloncesto';
    } else if (/motor|f1|racing|drift|red bull|nascar|moto|rally|auto|speed/.test(low)) {
      category = 'Motor';
    } else if (isSpanish) {
      category = 'Español';
    }

    const language: LiveSportsChannel['language'] = isSpanish
      ? 'ES'
      : isEnglishMajor
      ? 'EN'
      : 'INT';

    return { category, language, priority };
  };

  app.get('/api/sports/channels', async (req: Request, res: Response) => {
    const categoryFilter = ((req.query.category as string) || 'all').trim();
    const searchQuery = ((req.query.q as string) || '').trim().toLowerCase();

    const now = Date.now();
    if (!cachedSportsChannels || now - cachedSportsChannels.fetchedAt > 30 * 60 * 1000) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const upstream = await fetch('https://iptv-org.github.io/iptv/categories/sports.m3u', {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        clearTimeout(timer);

        if (upstream.ok) {
          const text = await upstream.text();
          const lines = text.split(/\r?\n/);
          const parsed: LiveSportsChannel[] = [];
          const seenUrls = new Set<string>();

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i].trim();
            if (!line.startsWith('#EXTINF')) continue;
            const streamUrl = (lines[i + 1] || '').trim();
            if (!streamUrl.startsWith('https://') || !streamUrl.toLowerCase().includes('.m3u8')) {
              continue;
            }
            if (seenUrls.has(streamUrl)) continue;
            seenUrls.add(streamUrl);

            const rawName = (line.split(',').slice(1).join(',') || '').trim();
            if (!rawName) continue;
            // Skip geo-blocked / dead-tagged entries when explicitly marked
            if (/\[geo-blocked\]/i.test(rawName)) continue;

            const logo = (line.match(/tvg-logo="([^"]+)"/i) || [])[1] || '';
            const tvgId = (line.match(/tvg-id="([^"]+)"/i) || [])[1] || '';
            const qualityMatch = rawName.match(/\((1080p|720p|576p|540p|480p|360p|684p)\)/i);
            const quality = qualityMatch ? qualityMatch[1].toUpperCase() : 'HD';
            const cleanName = rawName
              .replace(/\s*\((1080p|720p|576p|540p|480p|360p|684p)\)/gi, '')
              .replace(/\s*\[Not 24\/7\]/gi, '')
              .trim();

            const { category, language, priority } = classifySportsChannel(rawName, tvgId);
            parsed.push({
              id: `ch-${crypto.createHash('md5').update(streamUrl).digest('hex').slice(0, 10)}`,
              name: cleanName,
              url: streamUrl,
              logo: logo.startsWith('https://') ? logo : '',
              category,
              language,
              quality,
              priority
            });
          }

          parsed.sort((a, b) => {
            if (b.priority !== a.priority) return b.priority - a.priority;
            return a.name.localeCompare(b.name);
          });

          cachedSportsChannels = { fetchedAt: now, channels: parsed };
        }
      } catch {
        // Fall through to cached or empty list
      }
    }

    let list = cachedSportsChannels?.channels || [];
    if (categoryFilter === 'Destacados') {
      list = list.filter(c => c.priority >= 65 || c.language === 'ES');
    } else if (categoryFilter === 'Español') {
      list = list.filter(c => c.language === 'ES');
    } else if (categoryFilter && categoryFilter !== 'all') {
      list = list.filter(c => c.category.toLowerCase() === categoryFilter.toLowerCase());
    }

    if (searchQuery) {
      list = list.filter(
        c =>
          c.name.toLowerCase().includes(searchQuery) ||
          c.category.toLowerCase().includes(searchQuery) ||
          c.language.toLowerCase().includes(searchQuery)
      );
    }

    res.json({
      channels: list.slice(0, 80),
      totalAvailable: cachedSportsChannels?.channels.length || 0
    });
  });

  // 6e. SSRF-Hardened HLS (.m3u8 & Media Segment) Proxy — Solves CORS for Native Direct Video
  app.get('/api/sports/hls', async (req: Request, res: Response) => {
    const targetUrl = ((req.query.url as string) || '').trim();
    const rawRef = ((req.query.ref as string) || '').trim();
    let safeRef: string | undefined;
    if (rawRef) {
      try {
        const parsedRef = new URL(rawRef);
        if (parsedRef.protocol === 'http:' || parsedRef.protocol === 'https:') {
          safeRef = parsedRef.toString();
        }
      } catch {
        safeRef = undefined;
      }
    }
    if (!targetUrl) {
      res.status(400).send('Falta el parámetro url');
      return;
    }

    const fetched = await safeFetchPublicUrl(targetUrl, {
      timeoutMs: 8500,
      accept: 'application/vnd.apple.mpegurl, application/x-mpegurl, video/mp2t, */*',
      referer: safeRef
    });
    if (!fetched) {
      res.status(403).send('URL de transmisión no permitida o inaccesible.');
      return;
    }

    const { response, finalUrl } = fetched;
    if (!response.ok) {
      res.status(response.status >= 400 && response.status < 600 ? response.status : 502).send(
        'La señal deportiva no respondió correctamente.'
      );
      return;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const looksLikePlaylist =
      contentType.includes('mpegurl') ||
      finalUrl.toLowerCase().includes('.m3u8') ||
      targetUrl.toLowerCase().includes('.m3u8') ||
      finalUrl.toLowerCase().includes('/playlist/');

    // Read response body (up to 16MB for video segments, 2MB for playlists) and inspect magic bytes
    // so playlists served without .m3u8 extension (e.g. /playlist/54227/...) are ALWAYS rewritten cleanly
    const buf = await readBufferWithLimit(response, looksLikePlaylist ? 2 * 1024 * 1024 : 16 * 1024 * 1024);
    if (!buf) {
      res.status(413).send('Respuesta de transmisión excede el límite permitido.');
      return;
    }

    const headText = buf.subarray(0, Math.min(buf.byteLength, 32)).toString('utf-8').trimStart();
    const isPlaylist = headText.startsWith('#EXTM3U');

    if (isPlaylist) {
      const text = buf.toString('utf-8');
      const refSuffix = safeRef ? `&ref=${encodeURIComponent(safeRef)}` : '';
      const toProxyUrl = (rawRefPath: string): string => {
        try {
          const resolved = new URL(rawRefPath.trim(), finalUrl).toString();
          return `/api/sports/hls?url=${encodeURIComponent(resolved)}${refSuffix}`;
        } catch {
          return rawRefPath;
        }
      };

      const rewritten = text
        .split(/\r?\n/)
        .map(line => {
          const trimmed = line.trim();
          if (!trimmed) return line;
          if (trimmed.startsWith('#')) {
            // Rewrite URI="..." inside #EXT-X-KEY, #EXT-X-MAP, #EXT-X-MEDIA, etc.
            return line.replace(/URI="([^"]+)"/gi, (_m, uri) => `URI="${toProxyUrl(uri)}"`);
          }
          return toProxyUrl(trimmed);
        })
        .join('\n');

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(rewritten);
      return;
    }

    if (looksLikePlaylist) {
      res.status(502).send('El enlace no devolvió un flujo HLS válido.');
      return;
    }

    let outBuf = buf;

    // Unwrap PNG-encapsulated MPEG-TS segments (used by some live sports CDNs like TikTok CDN)
    // so every browser (Chrome, Safari iOS, Android, Fire TV) receives pure standard video/mp2t!
    if (
      outBuf.byteLength > 32 &&
      outBuf[0] === 0x89 &&
      outBuf[1] === 0x50 &&
      outBuf[2] === 0x4e &&
      outBuf[3] === 0x47
    ) {
      try {
        let off = 8;
        let width = 0;
        let height = 0;
        let bpp = 3;
        const idatChunks: Buffer[] = [];
        while (off + 8 <= outBuf.byteLength) {
          const len = outBuf.readUInt32BE(off);
          const chunkType = outBuf.toString('ascii', off + 4, off + 8);
          if (off + 12 + len > outBuf.byteLength) break;
          if (chunkType === 'IHDR' && len >= 13) {
            width = outBuf.readUInt32BE(off + 8);
            height = outBuf.readUInt32BE(off + 12);
            bpp = outBuf[off + 17] === 6 ? 4 : 3;
          } else if (chunkType === 'IDAT') {
            idatChunks.push(outBuf.subarray(off + 8, off + 8 + len));
          } else if (chunkType === 'IEND') {
            break;
          }
          off += 12 + len;
        }
        if (width > 0 && height > 0 && idatChunks.length > 0) {
          const raw = zlib.inflateSync(Buffer.concat(idatChunks));
          const stride = width * bpp;
          const pixels = Buffer.allocUnsafe(width * height * bpp);
          const prev = Buffer.alloc(stride);
          for (let y = 0; y < height; y++) {
            const rOff = y * (stride + 1);
            if (rOff + 1 + stride > raw.byteLength) break;
            const filter = raw[rOff];
            const rs = rOff + 1;
            const oOff = y * stride;
            for (let x = 0; x < stride; x++) {
              const a = x >= bpp ? pixels[oOff + x - bpp] : 0;
              const b = prev[x];
              const c = x >= bpp ? prev[x - bpp] : 0;
              const rByte = raw[rs + x];
              if (filter === 0) pixels[oOff + x] = rByte;
              else if (filter === 1) pixels[oOff + x] = (rByte + a) & 255;
              else if (filter === 2) pixels[oOff + x] = (rByte + b) & 255;
              else if (filter === 3) pixels[oOff + x] = (rByte + ((a + b) >> 1)) & 255;
              else if (filter === 4) {
                const p = a + b - c;
                const pa = Math.abs(p - a);
                const pb = Math.abs(p - b);
                const pc = Math.abs(p - c);
                pixels[oOff + x] = (rByte + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
              }
            }
            pixels.copy(prev, 0, oOff, oOff + stride);
          }
          const tsChunks: Buffer[] = [];
          let gOff = 22;
          while (gOff + 5 <= pixels.byteLength) {
            const bf = pixels[gOff] & 1;
            const bt = (pixels[gOff] >> 1) & 3;
            if (bt !== 0) break;
            const bl = pixels[gOff + 1] | (pixels[gOff + 2] << 8);
            const nl = pixels[gOff + 3] | (pixels[gOff + 4] << 8);
            if ((bl ^ nl) !== 0xffff || gOff + 5 + bl > pixels.byteLength) break;
            tsChunks.push(pixels.subarray(gOff + 5, gOff + 5 + bl));
            gOff += 5 + bl;
            if (bf) break;
          }
          if (tsChunks.length > 0) {
            const unwrapped = Buffer.concat(tsChunks);
            if (unwrapped.byteLength >= 188 && unwrapped[0] === 0x47) {
              outBuf = unwrapped;
            }
          }
        }
      } catch {
        // Keep original buffer if not a PNG-wrapped TS segment
      }
    }

    const isMpegTs = outBuf.byteLength >= 188 && outBuf[0] === 0x47;
    const safeContentType = isMpegTs
      ? 'video/mp2t'
      : contentType.startsWith('video/') ||
          contentType.startsWith('audio/') ||
          contentType.includes('octet-stream') ||
          contentType.includes('vtt') ||
          contentType.includes('mp2t')
        ? contentType
        : 'application/octet-stream';

    res.setHeader('Content-Type', safeContentType);
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(outBuf);
  });

  // 6f. SSRF-Hardened Anti-Block Internal Sports Web Viewer (Bypasses X-Frame-Options: SAMEORIGIN)
  app.get('/api/sports/viewer', async (req: Request, res: Response) => {
    const targetUrl = ((req.query.url as string) || '').trim();
    if (!targetUrl) {
      res.status(400).send('Falta el parámetro url');
      return;
    }

    let refererOrigin: string | undefined;
    try {
      refererOrigin = new URL(targetUrl).origin + '/';
    } catch {
      res.status(400).send('URL inválida');
      return;
    }

    const fetched = await safeFetchPublicUrl(targetUrl, {
      timeoutMs: 9000,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      referer: refererOrigin
    });

    if (!fetched) {
      res
        .status(502)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send(
          `<!doctype html><html><body style="margin:0;background:#07080d;color:#e2e8f0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center"><div><h3 style="margin:0 0 8px;color:#fbbf24">No se pudo cargar la fuente deportiva</h3><p style="margin:0;font-size:13px;color:#94a3b8">El sitio tardó demasiado en responder o bloqueó la conexión. Prueba recargar o usa los canales en vivo directos.</p></div></body></html>`
        );
      return;
    }

    const { response, finalUrl } = fetched;
    const upstreamContentType = (response.headers.get('content-type') || '').toLowerCase();

    // Non-HTML assets (direct video/image/playlist links) can redirect straight to finalUrl
    if (
      upstreamContentType &&
      !upstreamContentType.includes('text/html') &&
      !upstreamContentType.includes('application/xhtml')
    ) {
      try {
        response.body?.cancel?.().catch(() => {});
      } catch {
        // Ignore body cancel errors
      }
      res.setHeader('Referrer-Policy', 'origin');
      res.redirect(302, finalUrl);
      return;
    }

    const buf = await readBufferWithLimit(response, 3 * 1024 * 1024);
    if (!buf) {
      res.status(413).send('Respuesta demasiado grande.');
      return;
    }

    let html = buf.toString('utf-8');
    const finalParsed = new URL(finalUrl);
    const finalOrigin = finalParsed.origin;
    const safeOriginJson = JSON.stringify(finalOrigin);
    const safeFinalUrlJson = JSON.stringify(finalUrl);
    const safeSearchJson = JSON.stringify(finalParsed.search || '');
    const safeHostnameJson = JSON.stringify(finalParsed.hostname || '');
    const isMatchPage =
      finalParsed.searchParams.has('id') ||
      finalParsed.searchParams.has('m') ||
      /\/(latin|us|soccer|watch|match|live|stream|embed)\b/i.test(finalParsed.pathname);

    // Strip meta CSP frame-ancestors / X-Frame-Options tags and ALL ad / fake-VPN / tracker script blocks
    // (inspecting both tag attributes AND inline script bodies like al5sm.com / llvpn.com / dataset.zone)
    const AD_SCRIPT_BLOCK_RE =
      /(popads|adsterra|propeller|histats|acscdn|exoclick|juicyads|doubleclick|onclick|popunder|monetag|alwingulla|deltalcherup|al5sm\.com|llvpn\.com|tag\.min\.js|dataset\.zone|staty\.online|googletagmanager\.com|gtag\(|vpn\s*protect)/i;

    html = html
      .replace(/<meta[^>]+http-equiv\s*=\s*["']?(content-security-policy|x-frame-options)["']?[^>]*>/gi, '')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, scriptBlock =>
        AD_SCRIPT_BLOCK_RE.test(scriptBlock) ? '' : scriptBlock
      )
      .replace(/<noscript\b[^>]*>[\s\S]*?(histats|sstatic1|staty)[\s\S]*?<\/noscript>/gi, '');

    // Preserve upstream query parameters (e.g., ?p=latin&d=goaltato.space&id=2770), upstream hostname,
    // and absolute /frame.html URLs inside proxied match player scripts so matches load natively without ads
    html = html
      .replace(/(?<![.\w$])(?:window\.)?location\.search\b(?!\s*=)/g, safeSearchJson)
      .replace(/(?<![.\w$])(?:window\.)?location\.hostname\b(?!\s*=)/g, safeHostnameJson)
      .replace(/src=(["'])\/frame\.html\?/gi, `src=$1${finalOrigin}/frame.html?`);

    // Inject base URL + anti-popup + dynamic ad-script blocker + stay-inside-viewer navigation shim
    const viewerShim = `
      <base href="${finalOrigin}/" />
      <script>
        (function() {
          var UPSTREAM_ORIGIN = ${safeOriginJson};
          var UPSTREAM_URL = ${safeFinalUrlJson};
          var IS_MATCH_PAGE = ${isMatchPage ? 'true' : 'false'};
          var AD_BLOCK_RE = /(popads|adsterra|propeller|doubleclick|bet365|1xbet|casino|onclick|exoclick|monetag|deltalcherup|al5sm\\.com|llvpn\\.com|tag\\.min\\.js|histats|staty\\.online|vpnprotect)/i;

          // Block dynamically injected ad / fake-VPN scripts (e.g., al5sm.com / llvpn.com)
          try {
            var origAppend = Node.prototype.appendChild;
            Node.prototype.appendChild = function(child) {
              try {
                if (child && child.tagName === 'SCRIPT') {
                  var sSrc = String(child.src || (child.getAttribute && child.getAttribute('src')) || '');
                  var sZone = child.dataset && child.dataset.zone ? String(child.dataset.zone) : '';
                  if ((sSrc && AD_BLOCK_RE.test(sSrc)) || sZone) {
                    return child;
                  }
                }
              } catch (e) {}
              return origAppend.call(this, child);
            };
          } catch (e) {}

          function notifyParent(url, title, isMatch) {
            try {
              window.parent.postMessage({
                type: 'cinestream:sports-viewer-nav',
                url: url,
                title: title || '',
                isMatch: Boolean(isMatch)
              }, window.location.origin);
            } catch (e) {}
          }
          notifyParent(UPSTREAM_URL, IS_MATCH_PAGE ? 'Partido en Vivo' : '', IS_MATCH_PAGE);
          try {
            Object.defineProperty(window, 'frameElement', {
              get: function() { return null; },
              configurable: true
            });
          } catch (e) {}
          window.open = function(u) {
            try {
              if (typeof u === 'string' && /^https?:\\/\\//i.test(u)) {
                if (!AD_BLOCK_RE.test(u)) {
                  var targetOrigin = '';
                  try { targetOrigin = new URL(u).origin; } catch (e) {}
                  notifyParent(u, '', targetOrigin !== UPSTREAM_ORIGIN);
                  window.location.href = window.location.origin + '/api/sports/viewer?url=' + encodeURIComponent(u);
                }
              }
            } catch (e) {}
            return null;
          };
          window.alert = function() { return null; };
          window.confirm = function() { return true; };
          document.addEventListener('click', function(e) {
            var el = e.target;
            while (el && el !== document.body) {
              if (el.tagName === 'A' && el.getAttribute('href')) {
                var rawHref = el.getAttribute('href').trim();
                if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
                try {
                  var resolved = new URL(rawHref, UPSTREAM_URL).toString();
                  if (/^https?:\\/\\//i.test(resolved)) {
                    if (AD_BLOCK_RE.test(resolved)) {
                      e.preventDefault();
                      e.stopPropagation();
                      return false;
                    }
                    var resolvedOrigin = new URL(resolved).origin;
                    var linkText = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 90);
                    notifyParent(resolved, linkText, resolvedOrigin !== UPSTREAM_ORIGIN);
                    e.preventDefault();
                    e.stopPropagation();
                    window.location.href = window.location.origin + '/api/sports/viewer?url=' + encodeURIComponent(resolved);
                    return false;
                  }
                } catch (err) {}
              }
              el = el.parentElement;
            }
          }, true);
        })();
      </script>
    `;

    if (/<head[^>]*>/i.test(html)) {
      html = html.replace(/<head[^>]*>/i, match => `${match}${viewerShim}`);
    } else {
      html = `${viewerShim}${html}`;
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Referrer-Policy', 'origin');
    res.send(html);
  });

  // 6C. Native Live Sports Agenda API (Fútbol Latino/Europa + USA NBA/NFL/NHL/MLB/UFC)
  // Enables 100% native Fire TV D-pad & mobile card navigation with instant HD signal switching
  interface LiveAgendaStream {
    label: string;
    language: string;
    hd: boolean;
    embedUrl: string;
    providerHost: string;
    originType?: string;
  }

  interface LiveAgendaMatch {
    id: string;
    title: string;
    league: string;
    sportGroup: 'futbol' | 'basketball' | 'usa' | 'combat' | 'other';
    sportName: string;
    live: boolean;
    startsAt: string;
    timestamp: number;
    home?: { name: string; badge?: string };
    away?: { name: string; badge?: string };
    flag?: string;
    streams: LiveAgendaStream[];
  }

  interface LiveAgendaCacheEntry {
    expiresAt: number;
    fetchedAt: string;
    matches: LiveAgendaMatch[];
  }

  let liveAgendaCache: LiveAgendaCacheEntry | null = null;
  let liveAgendaCryptoKey: CryptoKey | null = null;
  const LIVE_AGENDA_PLAIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const LIVE_AGENDA_MIXED = 'MiljRIn9PX1o63wGBYTtFsKmEkSur-pC_U02cvzAdy5e8ZqLDgJ4OhVN7QbHxfWa';
  const LIVE_AGENDA_KEY_B64 = 'vqW3n/yB1R+GwSPc4kJs2dCkV7kRmXaNy3lQ/3XkHJI=';

  async function decodeStrmApiPayload(rawText: string): Promise<{ matches?: unknown[] }> {
    const trimmed = rawText.trim();
    if (!trimmed.startsWith('k1')) {
      return JSON.parse(trimmed) as { matches?: unknown[] };
    }
    const mapped = Array.from(trimmed.slice(2))
      .reverse()
      .map(ch => {
        const idx = LIVE_AGENDA_MIXED.indexOf(ch);
        if (idx === -1) throw new Error('Invalid encoded sports agenda payload');
        return LIVE_AGENDA_PLAIN[idx];
      })
      .join('')
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const padded = mapped.padEnd(Math.ceil(mapped.length / 4) * 4, '=');
    const bytes = Buffer.from(padded, 'base64');
    if (!liveAgendaCryptoKey) {
      liveAgendaCryptoKey = await crypto.subtle.importKey(
        'raw',
        Buffer.from(LIVE_AGENDA_KEY_B64, 'base64'),
        'AES-GCM',
        false,
        ['decrypt']
      );
    }
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: bytes.subarray(0, 12) },
      liveAgendaCryptoKey,
      bytes.subarray(12)
    );
    return JSON.parse(new TextDecoder().decode(decrypted)) as { matches?: unknown[] };
  }

  function classifyLiveSportGroup(
    sportRaw: string,
    sportNameRaw: string,
    leagueRaw: string
  ): 'futbol' | 'basketball' | 'usa' | 'combat' | 'other' {
    const hay = `${sportRaw} ${sportNameRaw} ${leagueRaw}`.toLowerCase();
    if (/(futbol|fútbol|football|soccer|champions|laliga|premier|liga|libertadores|copa|serie a|bundesliga|uefa|fifa)/i.test(hay)) {
      if (!/(american football|\bnfl\b|ncaa football)/i.test(hay)) return 'futbol';
    }
    if (/(basketball|baloncesto|\bnba\b|\bwnba\b|euroleague|ncaa.*basket)/i.test(hay)) {
      return 'basketball';
    }
    if (/(ufc|mma|box|boxing|fight|combate|wwe|wrestling)/i.test(hay)) {
      return 'combat';
    }
    if (/(nfl|nhl|mlb|hockey|baseball|american|motor|f1|formula|tennis|golf|rugby)/i.test(hay)) {
      return 'usa';
    }
    return 'other';
  }

  function streamReliabilityScore(embedUrl: string): number {
    const lower = embedUrl.toLowerCase();
    if (lower.includes('tvf90.com')) return 4;
    if (lower.includes('streameast.html') || lower.includes('streame.html') || lower.includes('streamlat.html')) return 3;
    if (lower.includes('redirectus.net/channels') || lower.includes('golygoals.com')) return 2;
    if (lower.includes('pelotalibre')) return -1;
    return 0;
  }

  app.get('/api/sports/live-agenda', async (req: Request, res: Response) => {
    const isIos = String(req.query.ios || '') === '1';
    const forceRefresh = String(req.query.refresh || '') === '1';

    try {
      const now = Date.now();
      if (!forceRefresh && liveAgendaCache && liveAgendaCache.expiresAt > now) {
        const filtered = isIos
          ? liveAgendaCache.matches
              .map(m => ({
                ...m,
                streams: m.streams.filter(s => s.originType !== 'android')
              }))
              .filter(m => m.streams.length > 0)
          : liveAgendaCache.matches;
        res.json({
          fetchedAt: liveAgendaCache.fetchedAt,
          count: filtered.length,
          matches: filtered
        });
        return;
      }

      const d = new Date();
      const pad2 = (n: number) => String(n).padStart(2, '0');
      const ts = `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}`;

      const sources = [
        { key: 'latin', url: `https://cdn.strm-api.org/api/v1/latin/matches?t=${ts}` },
        { key: 'usa', url: `https://cdn.strm-api.org/api/v1/gsc/matches?t=${ts}` }
      ];

      const settled = await Promise.allSettled(
        sources.map(async src => {
          const r = await fetch(src.url, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Linux; Android 13; AFTMM) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
            },
            signal: AbortSignal.timeout(7000)
          });
          if (!r.ok) return { key: src.key, matches: [] as unknown[] };
          const text = await r.text();
          const parsed = await decodeStrmApiPayload(text);
          return { key: src.key, matches: Array.isArray(parsed.matches) ? parsed.matches : [] };
        })
      );

      const dedup = new Map<string, LiveAgendaMatch>();

      for (const item of settled) {
        if (item.status !== 'fulfilled') continue;
        const { key: sourceKey, matches: rawList } = item.value;
        for (const rawEntry of rawList) {
          const raw = rawEntry as Record<string, unknown>;
          if (raw.finished === true) continue;
          const title = String(raw.title || '').trim();
          if (!title) continue;

          const rawStreams = Array.isArray(raw.streams) ? raw.streams : [];
          const normalizedStreams: LiveAgendaStream[] = [];
          const seenUrls = new Set<string>();

          for (const rs of rawStreams) {
            const sObj = rs as Record<string, unknown>;
            const embedUrl = String(sObj.embed_url || '').trim();
            if (!/^https?:\/\//i.test(embedUrl) || seenUrls.has(embedUrl)) continue;
            seenUrls.add(embedUrl);
            let providerHost = '';
            try {
              providerHost = new URL(embedUrl).hostname.replace(/^www\./, '');
            } catch {
              providerHost = '';
            }
            const language = String(sObj.language || (sourceKey === 'latin' ? 'Español' : 'Inglés')).trim();
            const originType = String(sObj.origin || sObj.source || '').toLowerCase();
            normalizedStreams.push({
              label: language || 'Señal',
              language: language || 'Señal',
              hd: Boolean(sObj.hd),
              embedUrl,
              providerHost,
              originType
            });
          }

          if (normalizedStreams.length === 0) continue;

          // Sort streams so direct reliable HD embeds appear first, then assign clean labels
          normalizedStreams.sort((a, b) => {
            const scoreDiff = streamReliabilityScore(b.embedUrl) - streamReliabilityScore(a.embedUrl);
            if (scoreDiff !== 0) return scoreDiff;
            return Number(b.hd) - Number(a.hd);
          });

          const langCount: Record<string, number> = {};
          const labeledStreams = normalizedStreams.map((s, idx) => {
            const base = s.language || `Señal ${idx + 1}`;
            langCount[base] = (langCount[base] || 0) + 1;
            return {
              ...s,
              label: langCount[base] > 1 ? `${base} #${langCount[base]}` : base
            };
          });

          const sportRaw = String(raw.sport || '');
          const sportName = String(raw.sport_name || (sourceKey === 'latin' ? 'Fútbol' : 'Deportes')).trim();
          const league = String(raw.league || sportName || '').trim();
          const sportGroup = classifyLiveSportGroup(sportRaw, sportName, league);
          const startsAt = String(raw.starts_at || '');
          const timestamp = Number(raw.timestamp) || (startsAt ? Date.parse(startsAt) : 0) || 0;
          const homeObj = raw.home as Record<string, unknown> | undefined;
          const awayObj = raw.away as Record<string, unknown> | undefined;

          const matchId = `${sourceKey}-${String(raw.id || title.toLowerCase().replace(/[^a-z0-9]+/g, '-'))}`;
          const normalized: LiveAgendaMatch = {
            id: matchId,
            title,
            league,
            sportGroup,
            sportName,
            live: Boolean(raw.live),
            startsAt,
            timestamp,
            home: homeObj?.name
              ? { name: String(homeObj.name), badge: homeObj.badge ? String(homeObj.badge) : undefined }
              : undefined,
            away: awayObj?.name
              ? { name: String(awayObj.name), badge: awayObj.badge ? String(awayObj.badge) : undefined }
              : undefined,
            flag: raw.flag ? String(raw.flag) : undefined,
            streams: labeledStreams
          };

          if (!dedup.has(matchId)) {
            dedup.set(matchId, normalized);
          }
        }
      }

      const matches = Array.from(dedup.values()).sort((a, b) => {
        if (a.live !== b.live) return a.live ? -1 : 1;
        if (a.sportGroup === 'futbol' && b.sportGroup !== 'futbol') return -1;
        if (b.sportGroup === 'futbol' && a.sportGroup !== 'futbol') return 1;
        return a.timestamp - b.timestamp;
      });

      const fetchedAt = new Date().toISOString();
      liveAgendaCache = {
        expiresAt: now + 60_000,
        fetchedAt,
        matches
      };

      const filtered = isIos
        ? matches
            .map(m => ({
              ...m,
              streams: m.streams.filter(s => s.originType !== 'android')
            }))
            .filter(m => m.streams.length > 0)
        : matches;

      res.json({
        fetchedAt,
        count: filtered.length,
        matches: filtered
      });
    } catch (error) {
      console.error('Error building /api/sports/live-agenda:', error);
      res.status(200).json({
        fetchedAt: new Date().toISOString(),
        count: 0,
        matches: []
      });
    }
  });

  // 6D. Direct Native HLS Resolver for Sports Match Streams
  // Follows up to 2 embed hops (e.g. tvf90.com/canal.php -> 5.php) to extract direct .m3u8 playlists
  // so matches play natively in LiveHlsPlayer (zero ads, zero sandbox/pelotalibre blocks, works in Web/Preview/iOS/Fire TV)
  app.get('/api/sports/resolve-stream', async (req: Request, res: Response) => {
    const rawUrl = ((req.query.url as string) || '').trim();
    const isHttpUrl = (val: string): boolean => {
      try {
        const u = new URL(val);
        return u.protocol === 'http:' || u.protocol === 'https:';
      } catch {
        return false;
      }
    };

    if (!rawUrl || !isHttpUrl(rawUrl)) {
      res.status(400).json({ error: 'URL inválida.' });
      return;
    }

    const extractM3u8FromHtml = (html: string): string | null => {
      const patterns = [
        /"src"\s*:\s*"(https?:\/\/[^"\\]+\.m3u8[^"\\]*)"/i,
        /['"]?(?:source|file|src|url)['"]?\s*[:=]\s*['"](https?:\/\/[^'"\\]+\.m3u8[^'"\\]*)['"]/i,
        /(https?:\/\/[^\s"'<>\\]+\.m3u8[^\s"'<>\\]*)/i
      ];
      for (const re of patterns) {
        const m = html.match(re);
        if (m?.[1]) {
          const candidate = m[1].replace(/\\\//g, '/').trim();
          if (isHttpUrl(candidate)) return candidate;
        }
      }
      return null;
    };

    try {
      let currentUrl = rawUrl;
      let referer = new URL(rawUrl).origin + '/';

      const verifyPlayableHls = async (
        candidateUrl: string,
        candidateReferer: string
      ): Promise<boolean> => {
        try {
          const probe = await safeFetchPublicUrl(candidateUrl, {
            timeoutMs: 4500,
            accept: 'application/vnd.apple.mpegurl, application/x-mpegurl, */*',
            referer: candidateReferer
          });
          if (!probe || !probe.response.ok) return false;
          const pBuf = await readBufferWithLimit(probe.response, 256 * 1024);
          if (!pBuf) return false;
          return pBuf.toString('utf-8').trimStart().startsWith('#EXTM3U');
        } catch {
          return false;
        }
      };

      // Fast-path: Kora-Plus wrappers (streameast.html?id=, streame.html?key=, streamlat.html?id=)
      // Extract CONFIG.token (base64 HLS playlist URL) directly so NHL, NBA, NFL, AEW, UFC & Fútbol
      // play as 100% native HTML5 HLS video with ZERO ads and ZERO sandbox blocks (even in Web Preview)!
      const parsedRaw = new URL(rawUrl);
      const rawPath = parsedRaw.pathname.toLowerCase();
      let koraFrameCandidates: string[] = [];
      const koraDomain = parsedRaw.searchParams.get('domain') || 'kora-plus.mov';
      const preferredEdge = parsedRaw.searchParams.get('edge') || 'a12';
      const koraEdges = Array.from(new Set([preferredEdge, 'a12', 'a11', 'a13']));

      if (rawPath.includes('streameast.html')) {
        const id = parsedRaw.searchParams.get('id');
        if (id) {
          koraFrameCandidates = koraEdges.map(
            edge => `https://${edge}.${koraDomain}/framestream.php?id=${encodeURIComponent(id)}`
          );
        }
      } else if (rawPath.includes('streame.html')) {
        const key = parsedRaw.searchParams.get('key');
        if (key) {
          koraFrameCandidates = koraEdges.map(
            edge => `https://${edge}.${koraDomain}/framecenter.php?ch=${encodeURIComponent(key)}`
          );
        }
      } else if (rawPath.includes('streamlat.html')) {
        const id =
          parsedRaw.searchParams.get('id') ||
          parsedRaw.searchParams.get('key') ||
          (parsedRaw.searchParams.get('mid')
            ? `${parsedRaw.searchParams.get('mid')}-${parsedRaw.searchParams.get('n') || '1'}`
            : '');
        if (id) {
          koraFrameCandidates = koraEdges.map(
            edge => `https://${edge}.${koraDomain}/framelatin.php?ch=${encodeURIComponent(id)}`
          );
        }
      }

      if (koraFrameCandidates.length > 0) {
        for (const frameUrl of koraFrameCandidates) {
          try {
            const koraRes = await fetch(frameUrl, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Linux; Android 13; AFTMM) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
                Referer: parsedRaw.origin + '/',
                'Sec-Fetch-Dest': 'iframe',
                'Sec-Fetch-Mode': 'navigate',
                'Sec-Fetch-Site': 'cross-site'
              },
              signal: AbortSignal.timeout(5000)
            });
            if (!koraRes.ok) continue;
            const koraHtml = await koraRes.text();
            const tokMatch = koraHtml.match(/token\s*:\s*["']([A-Za-z0-9+/_=-]{16,})["']/);
            if (!tokMatch?.[1]) continue;
            const normalizedB64 = tokMatch[1].replace(/-/g, '+').replace(/_/g, '/');
            const paddedB64 = normalizedB64.padEnd(Math.ceil(normalizedB64.length / 4) * 4, '=');
            const decodedPath = Buffer.from(paddedB64, 'base64').toString('utf-8').trim();
            if (!decodedPath.startsWith('/') && !/^https?:\/\//i.test(decodedPath)) continue;
            const streamUrl = new URL(decodedPath, frameUrl).toString();
            const playable = await verifyPlayableHls(streamUrl, frameUrl);
            if (playable) {
              res.json({
                mode: 'hls',
                hlsUrl: `/api/sports/hls?url=${encodeURIComponent(streamUrl)}&ref=${encodeURIComponent(frameUrl)}`,
                iframeUrl: rawUrl,
                referer: frameUrl
              });
              return;
            }
          } catch {
            // Try next edge
          }
        }
      }

      for (let hop = 0; hop < 3; hop++) {
        if (/\.m3u8(\?|$|#)/i.test(currentUrl)) {
          const playable = await verifyPlayableHls(currentUrl, referer);
          if (playable) {
            res.json({
              mode: 'hls',
              hlsUrl: `/api/sports/hls?url=${encodeURIComponent(currentUrl)}&ref=${encodeURIComponent(referer)}`,
              iframeUrl: rawUrl,
              referer
            });
            return;
          }
          break;
        }

        const fetched = await safeFetchPublicUrl(currentUrl, {
          timeoutMs: 6500,
          accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          referer
        });
        if (!fetched) break;

        const { response, finalUrl } = fetched;
        const ct = (response.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('mpegurl')) {
          const playable = await verifyPlayableHls(finalUrl, referer);
          if (playable) {
            res.json({
              mode: 'hls',
              hlsUrl: `/api/sports/hls?url=${encodeURIComponent(finalUrl)}&ref=${encodeURIComponent(referer)}`,
              iframeUrl: rawUrl,
              referer
            });
            return;
          }
          break;
        }

        const buf = await readBufferWithLimit(response, 512 * 1024);
        if (!buf) break;
        const html = buf.toString('utf-8');

        const foundM3u8 = extractM3u8FromHtml(html);
        if (foundM3u8) {
          const hlsRef = new URL(finalUrl).origin + '/';
          const playable = await verifyPlayableHls(foundM3u8, hlsRef);
          if (playable) {
            res.json({
              mode: 'hls',
              hlsUrl: `/api/sports/hls?url=${encodeURIComponent(foundM3u8)}&ref=${encodeURIComponent(hlsRef)}`,
              iframeUrl: rawUrl,
              referer: hlsRef
            });
            return;
          }
          // If the extracted .m3u8 requires browser-only cookies/session (e.g. streamec.st 403),
          // fall back cleanly to the direct embed player!
          break;
        }

        // Follow nested player iframe (e.g. tvf90.com/canal.php -> /5.php?stream=...)
        const iframeMatch = html.match(/<iframe[^>]+src\s*=\s*["']([^"']+)["']/i);
        if (!iframeMatch?.[1]) break;
        const nextUrl = new URL(iframeMatch[1], finalUrl).toString();
        if (!isHttpUrl(nextUrl) || nextUrl === currentUrl) break;
        referer = finalUrl;
        currentUrl = nextUrl;
      }

      // Direct embed URL without stale third-party frame.html wrapper so golygoals.com / kora-plus / streamec load cleanly
      res.json({
        mode: 'iframe',
        iframeUrl: rawUrl
      });
    } catch {
      res.json({
        mode: 'iframe',
        iframeUrl: rawUrl
      });
    }
  });

  // 7. Real Live Featured IMDb User Reviews (Direct IMDb Public GraphQL + JSON-LD Fallback)
  interface LiveImdbReviewItem {
    id: string;
    author: string;
    date: string;
    rating: number;
    headline: string;
    body: string;
    helpfulCount: string;
    spoiler?: boolean;
  }

  interface CachedImdbReviewsPayload {
    expiresAt: number;
    reviews: LiveImdbReviewItem[];
    ratingCount: number;
    reviewsTotal: number;
    officialGenres: string[];
    source: 'imdb_live' | 'imdb_ldjson' | 'empty';
  }

  const imdbReviewsCache = new Map<string, CachedImdbReviewsPayload>();
  const IMDB_REVIEWS_TTL_MS = 1000 * 60 * 30;

  app.get('/api/imdb/reviews/:imdbId', async (req: Request, res: Response) => {
    const cleanId = (req.params.imdbId || '').trim().toLowerCase();
    const title = ((req.query.title as string) || 'este título').trim();

    if (!/^tt\d{6,10}$/i.test(cleanId)) {
      res.status(400).json({ error: 'ID de IMDb inválido' });
      return;
    }

    const cached = imdbReviewsCache.get(cleanId);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        reviews: cached.reviews,
        ratingCount: cached.ratingCount,
        reviewsTotal: cached.reviewsTotal,
        officialGenres: cached.officialGenres,
        source: cached.source
      });
      return;
    }

    // Primary: Direct IMDb Public GraphQL API (real featured user reviews sorted by IMDb Helpfulness Score)
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5500);
      const query = `query {
        title(id: "${cleanId}") {
          ratingsSummary { aggregateRating voteCount }
          genres { genres { text } }
          reviews(first: 12, sort: { by: HELPFULNESS_SCORE, order: DESC }) {
            total
            edges {
              node {
                id
                author { nickName }
                authorRating
                submissionDate
                spoiler
                summary { originalText }
                text { originalText { plainText } }
                helpfulness { upVotes downVotes }
              }
            }
          }
        }
      }`;

      const gqlRes = await fetch('https://api.graphql.imdb.com/', {
        method: 'POST',
        signal: controller.signal,
        headers: IMDB_GQL_HEADERS,
        body: JSON.stringify({ query })
      });
      clearTimeout(timeout);

      if (gqlRes.ok) {
        const gqlData = (await gqlRes.json()) as {
          data?: {
            title?: {
              ratingsSummary?: { aggregateRating?: number; voteCount?: number };
              genres?: { genres?: Array<{ text?: string }> };
              reviews?: {
                total?: number;
                edges?: Array<{
                  node?: {
                    id?: string;
                    author?: { nickName?: string };
                    authorRating?: number | null;
                    submissionDate?: string;
                    spoiler?: boolean;
                    summary?: { originalText?: string };
                    text?: { originalText?: { plainText?: string } };
                    helpfulness?: { upVotes?: number; downVotes?: number };
                  };
                }>;
              };
            };
          };
        };

        const titleNode = gqlData.data?.title;
        if (titleNode) {
          const officialGenres = normalizeImdbGenresToEs(
            (titleNode.genres?.genres || []).map(g => String(g?.text || ''))
          );
          const edges = titleNode.reviews?.edges || [];
          const parsedReviews: LiveImdbReviewItem[] = [];
          const seenIds = new Set<string>();

          for (const edge of edges) {
            const node = edge?.node;
            if (!node) continue;
            const bodyText = String(node.text?.originalText?.plainText || '').trim();
            if (!bodyText) continue;
            const revId = String(node.id || `imdb-gql-${cleanId}-${parsedReviews.length + 1}`);
            if (seenIds.has(revId)) continue;
            seenIds.add(revId);

            const upVotes = Number(node.helpfulness?.upVotes || 0);
            const downVotes = Number(node.helpfulness?.downVotes || 0);
            const totalVotes = upVotes + downVotes;
            const helpfulLabel =
              totalVotes > 0
                ? `${upVotes.toLocaleString('es-ES')} de ${totalVotes.toLocaleString('es-ES')} usuarios de IMDb encontraron útil esta opinión`
                : 'Opinión destacada de usuario en IMDb';

            const numericRating =
              typeof node.authorRating === 'number' &&
              Number.isFinite(node.authorRating) &&
              node.authorRating > 0
                ? Math.round(node.authorRating)
                : 0;

            parsedReviews.push({
              id: revId,
              author: String(node.author?.nickName || 'Usuario IMDb').trim(),
              date: String(node.submissionDate || '').trim() || 'IMDb',
              rating: numericRating,
              headline:
                String(node.summary?.originalText || '').trim() ||
                `Opinión en IMDb sobre ${title}`,
              body: bodyText,
              helpfulCount: helpfulLabel,
              spoiler: Boolean(node.spoiler)
            });
          }

          // Prefer non-spoiler featured reviews first while preserving IMDb's helpfulness order
          const nonSpoilers = parsedReviews.filter(r => !r.spoiler);
          const spoilers = parsedReviews.filter(r => r.spoiler);
          const orderedReviews = [...nonSpoilers, ...spoilers].slice(0, 8);

          const payload: CachedImdbReviewsPayload = {
            expiresAt: Date.now() + IMDB_REVIEWS_TTL_MS,
            reviews: orderedReviews,
            ratingCount: Number(titleNode.ratingsSummary?.voteCount || 0),
            reviewsTotal: Number(titleNode.reviews?.total || orderedReviews.length),
            officialGenres,
            source: orderedReviews.length > 0 ? 'imdb_live' : 'empty'
          };
          imdbReviewsCache.set(cleanId, payload);

          res.json({
            reviews: payload.reviews,
            ratingCount: payload.ratingCount,
            reviewsTotal: payload.reviewsTotal,
            officialGenres: payload.officialGenres,
            source: payload.source
          });
          return;
        }
      }
    } catch {
      // Fall through to HTML JSON-LD fallback
    }

    // Secondary Fallback: IMDb Title HTML ld+json featured review
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const response = await fetch(`https://www.imdb.com/title/${cleanId}/`, {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:124.0) Gecko/20100101 Firefox/124.0',
          'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8'
        }
      });
      clearTimeout(timeout);

      if (response.ok) {
        const html = await response.text();
        const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
        if (ldMatch && ldMatch[1]) {
          const parsedLd = JSON.parse(ldMatch[1]) as {
            genre?: string | string[];
            review?: {
              author?: { name?: string };
              dateCreated?: string;
              name?: string;
              reviewBody?: string;
              reviewRating?: { ratingValue?: number | string };
            };
            aggregateRating?: {
              ratingValue?: number | string;
              ratingCount?: number;
            };
          };

          if (parsedLd.review && parsedLd.review.reviewBody) {
            const ldGenres = normalizeImdbGenresToEs(
              Array.isArray(parsedLd.genre)
                ? parsedLd.genre
                : parsedLd.genre
                  ? [parsedLd.genre]
                  : []
            );
            const singleRev: LiveImdbReviewItem = {
              id: `imdb-ld-${cleanId}-1`,
              author: parsedLd.review.author?.name || 'Usuario IMDb',
              date: parsedLd.review.dateCreated || 'IMDb',
              rating: Number(parsedLd.review.reviewRating?.ratingValue) || 0,
              headline: parsedLd.review.name || `Opinión destacada en IMDb para ${title}`,
              body: parsedLd.review.reviewBody,
              helpfulCount: 'Opinión destacada en IMDb'
            };
            res.json({
              reviews: [singleRev],
              ratingCount: parsedLd.aggregateRating?.ratingCount || 0,
              reviewsTotal: 1,
              officialGenres: ldGenres,
              source: 'imdb_ldjson'
            });
            return;
          }
        }
      }
    } catch {
      // Honest empty response below
    }

    res.json({
      reviews: [],
      ratingCount: 0,
      reviewsTotal: 0,
      officialGenres: [],
      source: 'empty'
    });
  });

  // =========================================================================
  // EPHEMERAL ONE-TIME TV QR PAIRING (Fire TV Stick <-> Phone Google Sign-In)
  // Zero disk storage · 5-minute TTL · Constant-time pollToken · Single-use
  // =========================================================================
  interface TvAuthSession {
    code: string;
    pollToken: string;
    createdAt: number;
    expiresAt: number;
    status: 'pending' | 'approved';
    idToken?: string | null;
    accessToken?: string | null;
    displayName?: string | null;
    email?: string | null;
  }

  const tvAuthSessions = new Map<string, TvAuthSession>();
  const TV_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  const pruneExpiredTvAuthSessions = () => {
    const now = Date.now();
    for (const [k, s] of tvAuthSessions.entries()) {
      if (s.expiresAt <= now) {
        tvAuthSessions.delete(k);
      }
    }
  };

  const generateTvCode = (): string => {
    const bytes = crypto.randomBytes(6);
    let out = '';
    for (let i = 0; i < 6; i++) {
      out += TV_CODE_ALPHABET[bytes[i] % TV_CODE_ALPHABET.length];
    }
    return out;
  };

  const verifyGoogleTvCredential = async (
    idToken: string | null,
    accessToken: string | null
  ): Promise<{ verified: boolean; email?: string; name?: string }> => {
    const queryParam = idToken
      ? `id_token=${encodeURIComponent(idToken)}`
      : accessToken
      ? `access_token=${encodeURIComponent(accessToken)}`
      : null;
    if (!queryParam) return { verified: false };
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?${queryParam}`, {
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (!r.ok) return { verified: false };
      const info = (await r.json()) as {
        email?: string;
        email_verified?: string | boolean;
        name?: string;
        sub?: string;
        exp?: string | number;
      };
      const expNum = Number(info.exp || 0);
      if (expNum > 0 && expNum * 1000 <= Date.now()) {
        return { verified: false };
      }
      if (!info.sub && !info.email) return { verified: false };
      return {
        verified: true,
        email: typeof info.email === 'string' ? info.email.slice(0, 120) : undefined,
        name: typeof info.name === 'string' ? info.name.slice(0, 80) : undefined
      };
    } catch {
      return { verified: false };
    }
  };

  app.post('/api/tv-auth/session', tvAuthCreateLimiter, (_req: Request, res: Response) => {
    pruneExpiredTvAuthSessions();
    if (tvAuthSessions.size >= 200) {
      const oldestKey = tvAuthSessions.keys().next().value;
      if (oldestKey) tvAuthSessions.delete(oldestKey);
    }

    let code = generateTvCode();
    let attempts = 0;
    while (tvAuthSessions.has(code) && attempts < 10) {
      code = generateTvCode();
      attempts += 1;
    }

    const pollToken = crypto.randomBytes(32).toString('hex');
    const now = Date.now();
    const expiresAt = now + 5 * 60 * 1000;

    tvAuthSessions.set(code, {
      code,
      pollToken,
      createdAt: now,
      expiresAt,
      status: 'pending'
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({ code, pollToken, expiresAt });
  });

  app.post('/api/tv-auth/session/:code/approve', tvAuthApproveLimiter, async (req: Request, res: Response) => {
    pruneExpiredTvAuthSessions();
    const rawCode = String(req.params.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (rawCode.length !== 6) {
      res.status(400).json({ error: 'Código de TV inválido.' });
      return;
    }

    const session = tvAuthSessions.get(rawCode);
    if (!session || session.expiresAt <= Date.now()) {
      tvAuthSessions.delete(rawCode);
      res.status(404).json({ error: 'El código QR expiró. Genera uno nuevo en tu Fire Stick.' });
      return;
    }

    if (session.status === 'approved') {
      res.status(409).json({ error: 'Este código ya fue utilizado.' });
      return;
    }

    const body = (req.body || {}) as {
      idToken?: unknown;
      accessToken?: unknown;
      displayName?: unknown;
      email?: unknown;
    };
    const idToken =
      typeof body.idToken === 'string' && body.idToken.length >= 20 && body.idToken.length <= 8192
        ? body.idToken
        : null;
    const accessToken =
      typeof body.accessToken === 'string' &&
      body.accessToken.length >= 20 &&
      body.accessToken.length <= 8192
        ? body.accessToken
        : null;

    if (!idToken && !accessToken) {
      res.status(400).json({ error: 'No se recibió una credencial válida de Google.' });
      return;
    }

    // Verify Google credential server-side before approving the TV session
    const tokenCheck = await verifyGoogleTvCredential(idToken, accessToken);
    if (!tokenCheck.verified) {
      res.status(401).json({ error: 'Credencial de Google inválida o expirada. Vuelve a iniciar sesión.' });
      return;
    }

    session.status = 'approved';
    session.idToken = idToken;
    session.accessToken = accessToken;
    session.displayName =
      tokenCheck.name ||
      (typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 80) : null);
    session.email =
      tokenCheck.email ||
      (typeof body.email === 'string' ? body.email.trim().slice(0, 120) : null);

    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  app.get('/api/tv-auth/session/:code', tvAuthPollLimiter, (req: Request, res: Response) => {
    pruneExpiredTvAuthSessions();
    const rawCode = String(req.params.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const pollToken = typeof req.query.pollToken === 'string' ? req.query.pollToken.trim() : '';

    if (rawCode.length !== 6 || pollToken.length !== 64) {
      res.status(400).json({ status: 'invalid' });
      return;
    }

    const session = tvAuthSessions.get(rawCode);
    if (!session || session.expiresAt <= Date.now()) {
      tvAuthSessions.delete(rawCode);
      res.status(404).json({ status: 'expired' });
      return;
    }

    const a = Buffer.from(session.pollToken, 'utf8');
    const b = Buffer.from(pollToken, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(403).json({ status: 'forbidden' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    if (session.status !== 'approved') {
      res.json({ status: 'pending', expiresAt: session.expiresAt });
      return;
    }

    // Single-use: immediately wipe credentials from server memory once claimed by the TV
    const payload = {
      status: 'approved' as const,
      idToken: session.idToken || null,
      accessToken: session.accessToken || null,
      displayName: session.displayName || null,
      email: session.email || null
    };
    tvAuthSessions.delete(rawCode);
    res.json(payload);
  });

  // =========================================================================
  // OPEN-SOURCE SKIP INTRO / CREDITS API (TheIntroDB + AniSkip with TTL Cache)
  // =========================================================================
  interface SkipSegmentsPayload {
    intro: { startSec: number; endSec: number } | null;
    recap: { startSec: number; endSec: number } | null;
    creditsStartSec: number | null;
    source: 'theintrodb' | 'aniskip' | 'none';
  }
  const skipSegmentsCache = new Map<string, { expiresAt: number; data: SkipSegmentsPayload }>();
  const malIdCache = new Map<string, { expiresAt: number; malId: number | null }>();

  app.get('/api/media/skip-segments', async (req: Request, res: Response) => {
    const imdbId = String(req.query.imdbId || '').trim().toLowerCase();
    const type = String(req.query.type || 'movie').trim().toLowerCase() === 'series' ? 'series' : 'movie';
    const season = Math.max(1, parseInt(String(req.query.season || '1'), 10) || 1);
    const episode = Math.max(1, parseInt(String(req.query.episode || '1'), 10) || 1);
    const title = String(req.query.title || '').trim().slice(0, 120);
    const isAnime = String(req.query.isAnime || '').trim().toLowerCase() === 'true';

    const emptyResult: SkipSegmentsPayload = {
      intro: null,
      recap: null,
      creditsStartSec: null,
      source: 'none'
    };

    if (!/^tt\d{6,10}$/.test(imdbId) && !title) {
      res.json(emptyResult);
      return;
    }

    const cacheKey = `${imdbId}|${type}|${season}|${episode}|${isAnime ? 'a' : 'n'}`;
    const cached = skipSegmentsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(cached.data);
      return;
    }

    const fetchJsonWithTimeout = async (url: string, timeoutMs = 3500): Promise<unknown | null> => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const resp = await fetch(url, {
          signal: ctrl.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'CineStreamVault/1.0.14'
          }
        });
        if (!resp.ok) return null;
        return await resp.json();
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    let result: SkipSegmentsPayload = { ...emptyResult };

    // 1. Try AniSkip for Anime series first (most comprehensive OP/ED/Recap DB for anime)
    if (isAnime && type === 'series' && title) {
      try {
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

        if (malId && malId > 0) {
          const aniSkip = (await fetchJsonWithTimeout(
            `https://api.aniskip.com/v2/skip-times/${malId}/${episode}?types=op&types=ed&types=recap&episodeLength=0`,
            3000
          )) as {
            found?: boolean;
            results?: Array<{
              skipType?: string;
              interval?: { startTime?: number; endTime?: number };
            }>;
          } | null;

          if (aniSkip?.found && Array.isArray(aniSkip.results)) {
            let intro: { startSec: number; endSec: number } | null = null;
            let recap: { startSec: number; endSec: number } | null = null;
            let creditsStartSec: number | null = null;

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
              }
            }

            if (intro || recap || creditsStartSec !== null) {
              result = { intro, recap, creditsStartSec, source: 'aniskip' };
            }
          }
        }
      } catch {
        // Non-blocking
      }
    }

    // 2. Query TheIntroDB for Movies & TV Series (intros, recaps, exact credits start)
    if (result.source === 'none' && /^tt\d{6,10}$/.test(imdbId)) {
      try {
        const qs = new URLSearchParams({ imdb_id: imdbId });
        if (type === 'series') {
          qs.set('season', String(season));
          qs.set('episode', String(episode));
        }
        const raw = (await fetchJsonWithTimeout(
          `https://api.theintrodb.org/v1/media?${qs.toString()}`,
          3500
        )) as {
          intro?: { start_sec?: number; end_sec?: number; start_ms?: number; end_ms?: number };
          recap?: { start_sec?: number; end_sec?: number; start_ms?: number; end_ms?: number };
          credits?: { start_sec?: number; start_ms?: number };
          outro?: { start_sec?: number; start_ms?: number };
          segments?: Array<{
            type?: string;
            start_sec?: number;
            end_sec?: number;
            start_ms?: number;
            end_ms?: number;
          }>;
        } | null;

        if (raw && typeof raw === 'object') {
          const toSec = (secVal?: number, msVal?: number): number | null => {
            if (typeof secVal === 'number' && Number.isFinite(secVal) && secVal >= 0) {
              return Math.round(secVal);
            }
            if (typeof msVal === 'number' && Number.isFinite(msVal) && msVal >= 0) {
              return Math.round(msVal / 1000);
            }
            return null;
          };

          let intro: { startSec: number; endSec: number } | null = null;
          let recap: { startSec: number; endSec: number } | null = null;
          let creditsStartSec: number | null = null;

          if (raw.intro) {
            const s = toSec(raw.intro.start_sec, raw.intro.start_ms);
            const e = toSec(raw.intro.end_sec, raw.intro.end_ms);
            if (s !== null && e !== null && e > s + 5) intro = { startSec: s, endSec: e };
          }
          if (raw.recap) {
            const s = toSec(raw.recap.start_sec, raw.recap.start_ms);
            const e = toSec(raw.recap.end_sec, raw.recap.end_ms);
            if (s !== null && e !== null && e > s + 5) recap = { startSec: s, endSec: e };
          }
          const directCredits =
            toSec(raw.credits?.start_sec, raw.credits?.start_ms) ??
            toSec(raw.outro?.start_sec, raw.outro?.start_ms);
          if (directCredits !== null && directCredits > 120) {
            creditsStartSec = directCredits;
          }

          if (Array.isArray(raw.segments)) {
            for (const seg of raw.segments) {
              const kind = String(seg.type || '').toLowerCase();
              const s = toSec(seg.start_sec, seg.start_ms);
              const e = toSec(seg.end_sec, seg.end_ms);
              if (kind === 'intro' && !intro && s !== null && e !== null && e > s + 5) {
                intro = { startSec: s, endSec: e };
              } else if (kind === 'recap' && !recap && s !== null && e !== null && e > s + 5) {
                recap = { startSec: s, endSec: e };
              } else if ((kind === 'credits' || kind === 'outro') && creditsStartSec === null && s !== null && s > 120) {
                creditsStartSec = s;
              }
            }
          }

          if (intro || recap || creditsStartSec !== null) {
            result = { intro, recap, creditsStartSec, source: 'theintrodb' };
          }
        }
      } catch {
        // Non-blocking
      }
    }

    if (skipSegmentsCache.size > 400) {
      skipSegmentsCache.clear();
    }
    skipSegmentsCache.set(cacheKey, {
      expiresAt: Date.now() + 6 * 60 * 60 * 1000,
      data: result
    });
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(result);
  });

  // Trakt OAuth 2.0 + Fire TV Device Pairing + History/Watchlist Sync
  const traktLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 30,
    message: 'Demasiadas peticiones a Trakt. Espera un momento antes de reintentar.'
  });
  const extrasLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    max: 60,
    message: 'Límite temporal de consultas de extras alcanzado. Espera un momento.'
  });
  registerTraktRoutes(app, traktLimiter);
  registerMediaExtrasRoutes(app, extrasLimiter);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa'
    });
    // In AI Studio preview HMR WebSockets are disabled; serve Vite's 5 client runtime exports without opening a doomed WebSocket
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {}
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        }
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineStream Vault server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
