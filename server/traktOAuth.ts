import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';

const TRAKT_API_BASE = 'https://api.trakt.tv';
const TRAKT_AUTH_BASE = 'https://auth.trakt.tv';
const TRAKT_AUTHORIZE_URL = `${TRAKT_AUTH_BASE}/oauth/authorize`;
const TRAKT_TOKEN_URL = `${TRAKT_AUTH_BASE}/oauth/token`;
const TRAKT_DEVICE_CODE_URL = `${TRAKT_AUTH_BASE}/oauth/device/code`;
const TRAKT_DEVICE_TOKEN_URL = `${TRAKT_AUTH_BASE}/oauth/device/token`;

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_SESSIONS = 2000;

export const TRAKT_STATE_COOKIE = 'trakt_oauth_state_nonce';
export const TRAKT_SESSION_COOKIE = 'trakt_oauth_session';

interface PendingStateEntry {
  nonceHash: string;
  codeVerifier: string;
  expiresAt: number;
}

export interface TraktUserSummary {
  username: string;
  name: string;
  avatarUrl: string | null;
  vip: boolean;
}

interface TraktSessionEntry {
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: number;
  sessionExpiresAt: number;
  user: TraktUserSummary | null;
}

interface DeviceCodeEntry {
  deviceCode: string;
  expiresAt: number;
  intervalSec: number;
}

const globalStore = globalThis as typeof globalThis & {
  __traktPendingStates?: Map<string, PendingStateEntry>;
  __traktSessions?: Map<string, TraktSessionEntry>;
  __traktDeviceCodes?: Map<string, DeviceCodeEntry>;
};

const pendingStates = (globalStore.__traktPendingStates ??= new Map());
const sessions = (globalStore.__traktSessions ??= new Map());
const deviceCodes = (globalStore.__traktDeviceCodes ??= new Map());

function getAppUrl(req?: Request): string {
  const envUrl = (process.env['APP_URL'] || '').trim();
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  if (req) {
    const rawHost = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0].trim();
    const rawProto = (req.header('x-forwarded-proto') || (req.secure ? 'https' : 'http')).split(',')[0].trim();
    if (rawHost && /^[a-z0-9.-]+(?::\d+)?$/i.test(rawHost)) {
      const proto = rawProto === 'https' || rawProto === 'http' ? rawProto : 'https';
      return `${proto}://${rawHost}`;
    }
  }
  return 'http://localhost:3000';
}

function getExpectedOrigin(req?: Request): string {
  try {
    return new URL(getAppUrl(req)).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

function isAllowedRequestOrigin(req: Request): boolean {
  const originHeader = req.headers.origin;
  if (!originHeader) return false;
  const expected = getExpectedOrigin(req);
  if (originHeader === expected) return true;
  // Also allow exact host match when running locally or via same-origin proxy
  const forwardedHost = (req.header('x-forwarded-host') || req.header('host') || '').split(',')[0].trim();
  const forwardedProto = (req.header('x-forwarded-proto') || (req.secure ? 'https' : 'http')).split(',')[0].trim();
  if (forwardedHost && originHeader === `${forwardedProto}://${forwardedHost}`) {
    return true;
  }
  return false;
}

function getRedirectUri(req?: Request): string {
  return `${getAppUrl(req)}/auth/callback`;
}

function getTraktCredentials(): { clientId: string; clientSecret: string } {
  return {
    clientId: (process.env['TRAKT_CLIENT_ID'] || '').replace(/\s+/g, ''),
    clientSecret: (process.env['TRAKT_CLIENT_SECRET'] || '').replace(/\s+/g, ''),
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function createOAuthState(): { state: string; nonce: string; codeChallenge: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    codeVerifier,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce, codeChallenge };
}

function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; codeVerifier: string | null } {
  if (!incomingState || !cookieNonce) return { valid: false, codeVerifier: null };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false, codeVerifier: null };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false, codeVerifier: null };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const ok =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return { valid: ok, codeVerifier: ok ? entry.codeVerifier : null };
}

function saveSession(sessionId: string, entry: TraktSessionEntry): void {
  const now = Date.now();
  for (const [key, item] of sessions.entries()) {
    if (item.sessionExpiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, entry);
}

function getSession(sessionId: string | undefined): TraktSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.sessionExpiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

function renderOAuthCallbackHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'trakt' }
    : {
        type: 'OAUTH_AUTH_ERROR',
        provider: 'trakt',
        error: errorMessage || 'Error al vincular con Trakt',
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? '¡Cuenta de Trakt vinculada correctamente! Cerrando esta ventana...'
    : 'No se pudo completar la vinculación con Trakt. Puedes cerrar esta ventana e intentar de nuevo.';

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Trakt OAuth — CineStream Vault</title>
    <style>
      body { background:#07080C; color:#f1f5f9; font-family:system-ui,sans-serif; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:16px; min-height:100vh; margin:0; padding:24px; text-align:center; }
      p { max-width:420px; line-height:1.5; font-size:15px; margin:0; }
      button { background:#F59E0B; color:#090A0F; border:0; border-radius:12px; padding:12px 22px; font-weight:700; font-size:14px; cursor:pointer; }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            var bc = new BroadcastChannel('cinestream_trakt_oauth');
            bc.postMessage(msg);
            bc.close();
          }
        } catch (e) {}
        try {
          localStorage.setItem('cinestream_trakt_oauth_result', JSON.stringify({
            type: msg.type,
            provider: msg.provider,
            error: msg.error || '',
            ts: Date.now()
          }));
        } catch (e) {}
        try {
          if (window.opener) {
            window.opener.postMessage(msg, window.location.origin);
          }
        } catch (e) {}
        try {
          window.close();
        } catch (e) {}
        setTimeout(function () {
          try { window.close(); } catch (e) {}
        }, 250);
      })();
    </script>
    <p>${statusText}</p>
    <button type="button" onclick="window.close()">Volver a La App</button>
  </body>
</html>`;
}

async function fetchTraktApi<T>(
  endpoint: string,
  accessToken: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; timeoutMs?: number } = {}
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const { clientId } = getTraktCredentials();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), options.timeoutMs ?? 8000);
  try {
    const resp = await fetch(`${TRAKT_API_BASE}${endpoint}`, {
      method: options.method || 'GET',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'trakt-api-version': '2',
        'trakt-api-key': clientId,
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'CineStreamVault/1.0.20',
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await resp.text();
    let parsed: T | null = null;
    try {
      parsed = text ? (JSON.parse(text) as T) : null;
    } catch {
      parsed = null;
    }
    return { ok: resp.ok, status: resp.status, data: parsed };
  } catch {
    return { ok: false, status: 500, data: null };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTraktUserProfile(accessToken: string): Promise<TraktUserSummary | null> {
  const result = await fetchTraktApi<{
    user?: {
      username?: string;
      name?: string;
      vip?: boolean;
      images?: { avatar?: { full?: string } };
    };
  }>('/users/settings', accessToken, { timeoutMs: 6000 });

  if (!result.ok || !result.data?.user?.username) return null;
  const u = result.data.user;
  const rawAvatar = u.images?.avatar?.full;
  return {
    username: String(u.username),
    name: String(u.name || u.username),
    avatarUrl: rawAvatar && /^https:\/\//i.test(rawAvatar) ? rawAvatar : null,
    vip: Boolean(u.vip),
  };
}

async function ensureFreshAccessToken(
  sessionId: string,
  session: TraktSessionEntry,
  req?: Request
): Promise<string | null> {
  // Refresh if expiring within 5 minutes
  if (session.tokenExpiresAt > Date.now() + 5 * 60 * 1000) {
    return session.accessToken;
  }
  if (!session.refreshToken) return session.accessToken;

  const { clientId, clientSecret } = getTraktCredentials();
  if (!clientId) return session.accessToken;

  try {
    const refreshBody: Record<string, string> = {
      refresh_token: session.refreshToken,
      client_id: clientId,
      redirect_uri: getRedirectUri(req),
      grant_type: 'refresh_token',
    };
    if (clientSecret) refreshBody.client_secret = clientSecret;

    const resp = await fetch(TRAKT_TOKEN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'CineStreamVault/1.0.20',
      },
      body: JSON.stringify(refreshBody),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) return null;
    session.accessToken = data.access_token;
    session.refreshToken = data.refresh_token || session.refreshToken;
    session.tokenExpiresAt = Date.now() + (Number(data.expires_in) || 7776000) * 1000;
    saveSession(sessionId, session);
    return session.accessToken;
  } catch {
    return null;
  }
}

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

export function registerTraktRoutes(
  app: Express,
  rateLimiter: (req: Request, res: Response, next: () => void) => void
): void {
  // 1. Status endpoint
  app.get('/api/trakt/status', async (req: Request, res: Response) => {
    const { clientId } = getTraktCredentials();
    const configured = Boolean(clientId);
    const sid = req.cookies?.[TRAKT_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    if (!configured || !session) {
      res.json({
        configured,
        connected: false,
        user: null,
        callbackUrl: getRedirectUri(req),
      });
      return;
    }

    if (!session.user) {
      const token = await ensureFreshAccessToken(sid!, session, req);
      if (token) {
        session.user = await fetchTraktUserProfile(token);
      }
    }

    res.json({
      configured,
      connected: true,
      user: session.user,
      callbackUrl: getRedirectUri(req),
    });
  });

  // 2. OAuth Authorization URL with PKCE S256 (Web / Mobile Popup flow)
  app.get('/api/trakt/auth/url', rateLimiter, (req: Request, res: Response) => {
    const { clientId } = getTraktCredentials();
    if (!clientId) {
      res.status(500).json({
        error: 'Falta TRAKT_CLIENT_ID en Settings > Secrets para activar Trakt.',
      });
      return;
    }

    const { state, nonce, codeChallenge } = createOAuthState();
    res.cookie(TRAKT_STATE_COOKIE, nonce, {
      ...STATE_COOKIE_OPTIONS,
      maxAge: STATE_TTL_MS,
    });

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: getRedirectUri(req),
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    res.json({ url: `${TRAKT_AUTHORIZE_URL}?${params.toString()}` });
  });

  // 3. OAuth Callback (both /auth/callback and /auth/callback/)
  app.get(['/auth/callback', '/auth/callback/'], async (req: Request, res: Response) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[TRAKT_STATE_COOKIE] as string | undefined;

    res.clearCookie(TRAKT_STATE_COOKIE, STATE_COOKIE_OPTIONS);

    const stateCheck = consumeOAuthState(state, stateNonce);
    if (error || !code || !stateCheck.valid || !stateCheck.codeVerifier) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Estado OAuth inválido o expirado'));
      return;
    }

    const { clientId, clientSecret } = getTraktCredentials();
    try {
      const tokenPayload: Record<string, string> = {
        code,
        client_id: clientId,
        redirect_uri: getRedirectUri(req),
        grant_type: 'authorization_code',
        code_verifier: stateCheck.codeVerifier,
      };
      if (clientSecret) {
        tokenPayload.client_secret = clientSecret;
      }

      const tokenResp = await fetch(TRAKT_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'CineStreamVault/1.0.20',
        },
        body: JSON.stringify(tokenPayload),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        error_description?: string;
      };

      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || 'No se pudo obtener el token de Trakt');
      }

      const user = await fetchTraktUserProfile(tokenData.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token || null,
        tokenExpiresAt: Date.now() + (Number(tokenData.expires_in) || 7776000) * 1000,
        sessionExpiresAt: Date.now() + SESSION_TTL_MS,
        user,
      });

      res.cookie(TRAKT_SESSION_COOKIE, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: SESSION_TTL_MS,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Trakt OAuth callback error:', err);
      // Avoid 502/503/504 (AI Studio Nginx intercepts them)
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'No se pudo intercambiar el código con Trakt'));
    }
  });

  // 4. Fire TV Stick / TV Device Code Flow (trakt.tv/activate)
  app.post('/api/trakt/device/code', rateLimiter, async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado' });
      return;
    }
    const { clientId } = getTraktCredentials();
    if (!clientId) {
      res.status(500).json({
        error: 'Falta TRAKT_CLIENT_ID en Settings > Secrets para activar Trakt.',
      });
      return;
    }

    try {
      const resp = await fetch(TRAKT_DEVICE_CODE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'CineStreamVault/1.0.20',
        },
        body: JSON.stringify({ client_id: clientId }),
      });
      const data = (await resp.json()) as {
        device_code?: string;
        user_code?: string;
        verification_url?: string;
        expires_in?: number;
        interval?: number;
      };
      if (!resp.ok || !data.device_code || !data.user_code) {
        res.status(500).json({ error: 'No se pudo generar el código de activación de Trakt.' });
        return;
      }

      const now = Date.now();
      for (const [k, v] of deviceCodes.entries()) {
        if (v.expiresAt <= now) deviceCodes.delete(k);
      }
      if (deviceCodes.size > 500) deviceCodes.clear();

      const pollHandle = crypto.randomBytes(20).toString('hex');
      const expiresIn = Math.min(900, Math.max(60, Number(data.expires_in) || 600));
      const intervalSec = Math.min(15, Math.max(5, Number(data.interval) || 5));

      deviceCodes.set(pollHandle, {
        deviceCode: data.device_code,
        expiresAt: now + expiresIn * 1000,
        intervalSec,
      });

      res.json({
        pollHandle,
        userCode: data.user_code,
        verificationUrl: data.verification_url || 'https://trakt.tv/activate',
        expiresIn,
        intervalSec,
      });
    } catch {
      res.status(500).json({ error: 'Error al conectar con Trakt para código de TV.' });
    }
  });

  app.post('/api/trakt/device/poll', async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado' });
      return;
    }
    const pollHandle =
      typeof req.body?.pollHandle === 'string' ? req.body.pollHandle.trim() : '';
    const entry = deviceCodes.get(pollHandle);
    if (!entry || entry.expiresAt <= Date.now()) {
      deviceCodes.delete(pollHandle);
      res.json({ status: 'expired' });
      return;
    }

    const { clientId, clientSecret } = getTraktCredentials();
    try {
      const pollPayload: Record<string, string> = {
        code: entry.deviceCode,
        client_id: clientId,
      };
      if (clientSecret) {
        pollPayload.client_secret = clientSecret;
      }
      const resp = await fetch(TRAKT_DEVICE_TOKEN_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'CineStreamVault/1.0.20',
        },
        body: JSON.stringify(pollPayload),
      });

      if (resp.status === 400) {
        res.json({ status: 'pending' });
        return;
      }
      if (resp.status === 404 || resp.status === 410 || resp.status === 418) {
        deviceCodes.delete(pollHandle);
        res.json({ status: resp.status === 418 ? 'denied' : 'expired' });
        return;
      }
      if (resp.status === 429) {
        res.json({ status: 'slow_down' });
        return;
      }
      if (!resp.ok) {
        res.json({ status: 'pending' });
        return;
      }

      const tokenData = (await resp.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
      };
      if (!tokenData.access_token) {
        res.json({ status: 'pending' });
        return;
      }

      deviceCodes.delete(pollHandle);
      const user = await fetchTraktUserProfile(tokenData.access_token);
      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSession(sessionId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token || null,
        tokenExpiresAt: Date.now() + (Number(tokenData.expires_in) || 7776000) * 1000,
        sessionExpiresAt: Date.now() + SESSION_TTL_MS,
        user,
      });

      res.cookie(TRAKT_SESSION_COOKIE, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: SESSION_TTL_MS,
      });
      res.json({ status: 'approved', user });
    } catch {
      res.json({ status: 'pending' });
    }
  });

  // 5. Logout
  app.post('/api/trakt/logout', (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado' });
      return;
    }
    const sid = req.cookies?.[TRAKT_SESSION_COOKIE] as string | undefined;
    if (sid) sessions.delete(sid);
    res.clearCookie(TRAKT_SESSION_COOKIE, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  // 6. Pull Watchlist + Watched Movies + Watched Series from Trakt
  app.post('/api/trakt/sync/pull', rateLimiter, async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado' });
      return;
    }
    const sid = req.cookies?.[TRAKT_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    if (!sid || !session) {
      res.status(401).json({ error: 'Conecta tu cuenta de Trakt primero.' });
      return;
    }

    const token = await ensureFreshAccessToken(sid, session);
    if (!token) {
      res.status(401).json({ error: 'Tu sesión de Trakt expiró. Vuelve a conectarla.' });
      return;
    }

    type TraktIds = { imdb?: string; tmdb?: number };
    type TraktWatchlistEntry = {
      type?: 'movie' | 'show';
      movie?: { title?: string; year?: number; ids?: TraktIds };
      show?: { title?: string; year?: number; ids?: TraktIds };
    };
    type TraktWatchedMovie = {
      last_watched_at?: string;
      movie?: { title?: string; year?: number; ids?: TraktIds };
    };
    type TraktWatchedShow = {
      last_watched_at?: string;
      show?: { title?: string; year?: number; ids?: TraktIds };
      seasons?: Array<{
        number?: number;
        episodes?: Array<{ number?: number; last_watched_at?: string }>;
      }>;
    };

    const [watchlistRes, moviesRes, showsRes] = await Promise.all([
      fetchTraktApi<TraktWatchlistEntry[]>('/sync/watchlist', token),
      fetchTraktApi<TraktWatchedMovie[]>('/sync/watched/movies', token),
      fetchTraktApi<TraktWatchedShow[]>('/sync/watched/shows', token),
    ]);

    const watchlist: Array<{
      imdbId: string;
      title: string;
      year: string;
      type: 'movie' | 'series';
    }> = [];
    if (watchlistRes.ok && Array.isArray(watchlistRes.data)) {
      for (const entry of watchlistRes.data.slice(0, 150)) {
        const isShow = entry.type === 'show' || Boolean(entry.show);
        const media = isShow ? entry.show : entry.movie;
        const imdbId = (media?.ids?.imdb || '').trim().toLowerCase();
        if (!/^tt\d{6,10}$/.test(imdbId)) continue;
        watchlist.push({
          imdbId,
          title: String(media?.title || imdbId),
          year: media?.year ? String(media.year) : '2024',
          type: isShow ? 'series' : 'movie',
        });
      }
    }

    const watchedMovies: Array<{
      imdbId: string;
      title: string;
      year: string;
      watchedAt: string;
    }> = [];
    if (moviesRes.ok && Array.isArray(moviesRes.data)) {
      for (const entry of moviesRes.data.slice(0, 200)) {
        const imdbId = (entry.movie?.ids?.imdb || '').trim().toLowerCase();
        if (!/^tt\d{6,10}$/.test(imdbId)) continue;
        watchedMovies.push({
          imdbId,
          title: String(entry.movie?.title || imdbId),
          year: entry.movie?.year ? String(entry.movie.year) : '2024',
          watchedAt: entry.last_watched_at || new Date().toISOString(),
        });
      }
    }

    const watchedShows: Array<{
      imdbId: string;
      title: string;
      year: string;
      watchedAt: string;
      episodes: string[]; // "S1E1"
    }> = [];
    if (showsRes.ok && Array.isArray(showsRes.data)) {
      for (const entry of showsRes.data.slice(0, 120)) {
        const imdbId = (entry.show?.ids?.imdb || '').trim().toLowerCase();
        if (!/^tt\d{6,10}$/.test(imdbId)) continue;
        const epKeys: string[] = [];
        for (const season of entry.seasons || []) {
          const sNum = Number(season.number);
          if (!Number.isFinite(sNum) || sNum <= 0) continue;
          for (const ep of season.episodes || []) {
            const eNum = Number(ep.number);
            if (!Number.isFinite(eNum) || eNum <= 0) continue;
            epKeys.push(`S${sNum}E${eNum}`);
          }
        }
        watchedShows.push({
          imdbId,
          title: String(entry.show?.title || imdbId),
          year: entry.show?.year ? String(entry.show.year) : '2024',
          watchedAt: entry.last_watched_at || new Date().toISOString(),
          episodes: epKeys,
        });
      }
    }

    res.json({
      ok: true,
      watchlist,
      watchedMovies,
      watchedShows,
    });
  });

  // 7. Push La App History & Watchlist to Trakt
  app.post('/api/trakt/sync/push', rateLimiter, async (req: Request, res: Response) => {
    if (!isAllowedRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado' });
      return;
    }
    const sid = req.cookies?.[TRAKT_SESSION_COOKIE] as string | undefined;
    const session = getSession(sid);
    if (!sid || !session) {
      res.status(401).json({ error: 'Conecta tu cuenta de Trakt primero.' });
      return;
    }

    const token = await ensureFreshAccessToken(sid, session);
    if (!token) {
      res.status(401).json({ error: 'Tu sesión de Trakt expiró. Vuelve a conectarla.' });
      return;
    }

    const rawMovies = Array.isArray(req.body?.watchedMovieIds) ? req.body.watchedMovieIds : [];
    const rawShows =
      req.body?.watchedEpisodes && typeof req.body.watchedEpisodes === 'object'
        ? (req.body.watchedEpisodes as Record<string, string[]>)
        : {};
    const rawWatchlist = Array.isArray(req.body?.watchlistItems) ? req.body.watchlistItems : [];

    const validMovieIds = rawMovies
      .filter((id: unknown): id is string => typeof id === 'string' && /^tt\d{6,10}$/i.test(id))
      .slice(0, 100)
      .map((id: string) => ({ ids: { imdb: id.toLowerCase() } }));

    const showsPayload: Array<{
      ids: { imdb: string };
      seasons: Array<{ number: number; episodes: Array<{ number: number }> }>;
    }> = [];

    for (const [imdbId, epKeys] of Object.entries(rawShows).slice(0, 60)) {
      if (!/^tt\d{6,10}$/i.test(imdbId) || !Array.isArray(epKeys) || epKeys.length === 0) continue;
      const bySeason = new Map<number, Set<number>>();
      for (const key of epKeys.slice(0, 400)) {
        const m = String(key).match(/^S(\d+)E(\d+)$/i);
        if (!m) continue;
        const s = Number(m[1]);
        const e = Number(m[2]);
        if (s > 0 && e > 0) {
          if (!bySeason.has(s)) bySeason.set(s, new Set());
          bySeason.get(s)!.add(e);
        }
      }
      if (bySeason.size > 0) {
        showsPayload.push({
          ids: { imdb: imdbId.toLowerCase() },
          seasons: Array.from(bySeason.entries()).map(([sNum, eps]) => ({
            number: sNum,
            episodes: Array.from(eps).map(eNum => ({ number: eNum })),
          })),
        });
      }
    }

    const watchlistMovies: Array<{ ids: { imdb: string } }> = [];
    const watchlistShows: Array<{ ids: { imdb: string } }> = [];
    for (const item of rawWatchlist.slice(0, 100)) {
      const imdbId = typeof item?.imdbId === 'string' ? item.imdbId.trim().toLowerCase() : '';
      if (!/^tt\d{6,10}$/.test(imdbId)) continue;
      if (item.type === 'series') {
        watchlistShows.push({ ids: { imdb: imdbId } });
      } else {
        watchlistMovies.push({ ids: { imdb: imdbId } });
      }
    }

    let addedMovies = 0;
    let addedEpisodes = 0;
    let addedWatchlist = 0;

    if (validMovieIds.length > 0 || showsPayload.length > 0) {
      const histRes = await fetchTraktApi<{
        added?: { movies?: number; episodes?: number };
      }>('/sync/history', token, {
        method: 'POST',
        body: {
          movies: validMovieIds,
          shows: showsPayload,
        },
      });
      if (histRes.ok && histRes.data?.added) {
        addedMovies = Number(histRes.data.added.movies || 0);
        addedEpisodes = Number(histRes.data.added.episodes || 0);
      }
    }

    if (watchlistMovies.length > 0 || watchlistShows.length > 0) {
      const wlRes = await fetchTraktApi<{
        added?: { movies?: number; shows?: number };
      }>('/sync/watchlist', token, {
        method: 'POST',
        body: {
          movies: watchlistMovies,
          shows: watchlistShows,
        },
      });
      if (wlRes.ok && wlRes.data?.added) {
        addedWatchlist =
          Number(wlRes.data.added.movies || 0) + Number(wlRes.data.added.shows || 0);
      }
    }

    res.json({
      ok: true,
      addedMovies,
      addedEpisodes,
      addedWatchlist,
    });
  });
}
