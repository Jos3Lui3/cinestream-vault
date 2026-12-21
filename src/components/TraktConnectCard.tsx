import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  Tv,
  Upload
} from 'lucide-react';
import QRCode from 'qrcode';

export interface TraktPullResult {
  watchlist: Array<{
    imdbId: string;
    title: string;
    year: string;
    type: 'movie' | 'series';
  }>;
  watchedMovies: Array<{
    imdbId: string;
    title: string;
    year: string;
    watchedAt: string;
  }>;
  watchedShows: Array<{
    imdbId: string;
    title: string;
    year: string;
    watchedAt: string;
    episodes: string[];
  }>;
}

interface TraktStatusResponse {
  configured: boolean;
  connected: boolean;
  user: {
    username: string;
    name: string;
    avatarUrl: string | null;
    vip: boolean;
  } | null;
  callbackUrl?: string;
}

interface TraktConnectCardProps {
  isTvMode?: boolean;
  onPullFromTrakt: (data: TraktPullResult) => Promise<string>;
  getPushPayload: () => {
    watchedMovieIds: string[];
    watchedEpisodes: Record<string, string[]>;
    watchlistItems: Array<{ imdbId: string; type: 'movie' | 'series' }>;
  };
}

export const TraktConnectCard: React.FC<TraktConnectCardProps> = ({
  isTvMode = false,
  onPullFromTrakt,
  getPushPayload
}) => {
  const [status, setStatus] = useState<TraktStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<boolean>(true);
  const [connecting, setConnecting] = useState<boolean>(false);
  const [syncBusy, setSyncBusy] = useState<'pull' | 'push' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCallback, setCopiedCallback] = useState<boolean>(false);
  const [copiedDeviceCode, setCopiedDeviceCode] = useState<boolean>(false);

  const isNativeAndroidApp =
    typeof window !== 'undefined' &&
    Boolean(
      window.__CINESTREAM_NATIVE_ANDROID__?.isNativeApp ||
        window.CineStreamNative?.isNativeApp?.()
    );

  const nativeVersionCode =
    typeof window !== 'undefined'
      ? Number(
          window.__CINESTREAM_NATIVE_ANDROID__?.versionCode ??
            window.CineStreamNative?.getVersionCode?.() ??
            0
        )
      : 0;

  // Fire TV / Device Code pairing state
  const [devicePair, setDevicePair] = useState<{
    pollHandle: string;
    userCode: string;
    verificationUrl: string;
    qrDataUrl: string | null;
  } | null>(null);

  const popupRef = useRef<Window | null>(null);
  const popupPollRef = useRef<number | null>(null);
  const devicePollRef = useRef<number | null>(null);

  const stopPopupPolling = () => {
    if (popupPollRef.current !== null) {
      window.clearInterval(popupPollRef.current);
      popupPollRef.current = null;
    }
  };

  const stopDevicePolling = () => {
    if (devicePollRef.current !== null) {
      window.clearInterval(devicePollRef.current);
      devicePollRef.current = null;
    }
  };

  const refreshStatus = async () => {
    try {
      const res = await fetch('/api/trakt/status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as TraktStatusResponse;
        setStatus(data);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    void refreshStatus();

    const applyOAuthPayload = (payload: { type?: string; provider?: string; error?: string } | null) => {
      if (!payload || payload.provider !== 'trakt') return;
      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        stopPopupPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        setFeedback('¡Cuenta de Trakt conectada con éxito!');
        void refreshStatus();
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        stopPopupPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(payload.error || 'No se pudo completar la vinculación con Trakt.');
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source && event.source !== popupRef.current) return;
      applyOAuthPayload(event.data);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== 'cinestream_trakt_oauth_result' || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as {
          type?: string;
          provider?: string;
          error?: string;
          ts?: number;
        };
        if (parsed.ts && Date.now() - parsed.ts < 60_000) {
          applyOAuthPayload(parsed);
        }
      } catch {
        // Ignore malformed storage value
      }
    };

    const handleNativeOAuthDone = () => {
      stopPopupPolling();
      popupRef.current = null;
      setConnecting(false);
      void refreshStatus();
    };

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('cinestream_trakt_oauth');
        bc.onmessage = ev => applyOAuthPayload(ev.data);
      }
    } catch {
      bc = null;
    }

    window.addEventListener('message', handleMessage);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('cinestream:trakt-oauth-done', handleNativeOAuthDone);
    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('cinestream:trakt-oauth-done', handleNativeOAuthDone);
      try {
        bc?.close();
      } catch {
        // Ignore close error
      }
      stopPopupPolling();
      stopDevicePolling();
    };
  }, []);

  const handlePopupConnect = async () => {
    // In legacy Android APK <= v1.0.19 (versionCode < 21), external OAuth popups outside Google/Firebase were blocked.
    // APK v1.0.22+ (versionCode >= 21) whitelists auth.trakt.tv directly; Fire TV still uses Device Code.
    if (isTvMode || (isNativeAndroidApp && nativeVersionCode > 0 && nativeVersionCode < 21)) {
      await handleStartDeviceCode();
      return;
    }

    setError(null);
    setFeedback(null);
    setConnecting(true);
    try {
      const resp = await fetch('/api/trakt/auth/url', { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'No se pudo iniciar la conexión con Trakt.');
      }

      const openedAt = Date.now();
      const popup = window.open(data.url, 'trakt_oauth_popup', 'width=600,height=720');
      if (!popup) {
        await handleStartDeviceCode();
        return;
      }

      popupRef.current = popup;
      stopPopupPolling();
      popupPollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPopupPolling();
        popupRef.current = null;
        setConnecting(false);
        // If popup was instantly killed (<1.2s) by a WebView/blocker, fall back to activation code cleanly
        if (Date.now() - openedAt < 1200) {
          await handleStartDeviceCode();
          return;
        }
        await refreshStatus();
      }, 600);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Error conectando con Trakt.');
    }
  };

  const handleStartDeviceCode = async () => {
    setError(null);
    setFeedback(null);
    stopDevicePolling();
    setConnecting(true);
    try {
      const resp = await fetch('/api/trakt/device/code', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = (await resp.json()) as {
        pollHandle?: string;
        userCode?: string;
        verificationUrl?: string;
        intervalSec?: number;
        error?: string;
      };
      if (!resp.ok || !data.pollHandle || !data.userCode) {
        throw new Error(data.error || 'No se pudo generar el código de Trakt.');
      }

      let qrDataUrl: string | null = null;
      try {
        qrDataUrl = await QRCode.toDataURL(data.verificationUrl || 'https://trakt.tv/activate', {
          width: 180,
          margin: 1
        });
      } catch {
        qrDataUrl = null;
      }

      setDevicePair({
        pollHandle: data.pollHandle,
        userCode: data.userCode,
        verificationUrl: data.verificationUrl || 'https://trakt.tv/activate',
        qrDataUrl
      });
      setConnecting(false);

      const pollMs = Math.max(5000, (data.intervalSec || 5) * 1000);
      devicePollRef.current = window.setInterval(async () => {
        try {
          const pollResp = await fetch('/api/trakt/device/poll', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pollHandle: data.pollHandle })
          });
          if (!pollResp.ok) return;
          const pollData = (await pollResp.json()) as { status?: string };
          if (pollData.status === 'approved') {
            stopDevicePolling();
            setDevicePair(null);
            setFeedback('¡Cuenta de Trakt vinculada por código con éxito!');
            await refreshStatus();
          } else if (pollData.status === 'expired' || pollData.status === 'denied') {
            stopDevicePolling();
            setDevicePair(null);
            setError('El código expiró o fue cancelado. Genera uno nuevo si deseas vincular.');
          }
        } catch {
          // Retry next interval
        }
      }, pollMs);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Error generando código TV.');
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setFeedback(null);
    try {
      await fetch('/api/trakt/logout', { method: 'POST', credentials: 'include' });
      setStatus(prev => (prev ? { ...prev, connected: false, user: null } : prev));
      setFeedback('Cuenta de Trakt desconectada.');
    } catch {
      setError('No se pudo desconectar Trakt.');
    }
  };

  const handlePull = async () => {
    setError(null);
    setFeedback(null);
    setSyncBusy('pull');
    try {
      const resp = await fetch('/api/trakt/sync/pull', {
        method: 'POST',
        credentials: 'include'
      });
      const data = (await resp.json()) as TraktPullResult & { error?: string };
      if (!resp.ok) throw new Error(data.error || 'No se pudo importar desde Trakt.');
      const summary = await onPullFromTrakt(data);
      setFeedback(summary);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al importar desde Trakt.');
    } finally {
      setSyncBusy(null);
    }
  };

  const handlePush = async () => {
    setError(null);
    setFeedback(null);
    setSyncBusy('push');
    try {
      const payload = getPushPayload();
      const resp = await fetch('/api/trakt/sync/push', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = (await resp.json()) as {
        addedMovies?: number;
        addedEpisodes?: number;
        addedWatchlist?: number;
        error?: string;
      };
      if (!resp.ok) throw new Error(data.error || 'No se pudo enviar tu progreso a Trakt.');
      setFeedback(
        `Sincronizado con Trakt: +${data.addedMovies || 0} películas, +${
          data.addedEpisodes || 0
        } episodios y +${data.addedWatchlist || 0} en lista de pendientes.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al enviar datos a Trakt.');
    } finally {
      setSyncBusy(null);
    }
  };

  const callbackUrl =
    status?.callbackUrl ||
    (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '');

  return (
    <section
      data-tv-row-section="true"
      className="rounded-2xl bg-[#11141E] border border-slate-800/90 p-5 sm:p-6 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-white">
              Sincronización con Trakt.tv
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5 max-w-2xl leading-relaxed">
              {status?.connected && status.user
                ? `Conectado como @${status.user.username}. Importa tu historial y lista de pendientes o sube tu progreso de La App a Trakt.`
                : 'Enlaza tu cuenta de Trakt para traer tus películas vistas, episodios completados y tu Watchlist a La App.'}
            </p>
          </div>
        </div>

        {loadingStatus && <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />}
      </div>

      {feedback && (
        <p className="text-xs font-medium text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-2.5">
          {feedback}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="text-xs font-medium text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-2.5"
        >
          {error}
        </p>
      )}

      {!loadingStatus && status && !status.configured && (
        <div className="rounded-xl bg-slate-950/85 border border-amber-500/30 p-4 flex flex-col gap-2.5 text-xs text-slate-300">
          <p className="font-semibold text-amber-300">
            Solo falta activar tus llaves de Trakt en AI Studio (Settings → Secrets):
          </p>
          <ol className="list-decimal pl-5 space-y-1 text-slate-400">
            <li>
              Crea tu app personal gratuita en{' '}
              <a
                href="https://trakt.tv/oauth/applications"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-300 hover:underline inline-flex items-center gap-1"
              >
                trakt.tv/oauth/applications
                <ExternalLink className="w-3 h-3" />
              </a>{' '}
              y coloca como Redirect URI:
            </li>
          </ol>
          {callbackUrl && (
            <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 font-mono text-[11px] text-amber-200 overflow-x-auto">
              <span className="truncate flex-1">{callbackUrl}</span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(callbackUrl);
                  setCopiedCallback(true);
                  setTimeout(() => setCopiedCallback(false), 1800);
                }}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 shrink-0"
              >
                {copiedCallback ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copiedCallback ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          )}
          <p className="text-slate-400">
            2. Agrega <code className="text-slate-200">TRAKT_CLIENT_ID</code> en Secrets (Trakt usa
            PKCE y no requiere Client Secret) y listo.
          </p>
        </div>
      )}

      {/* Active Fire TV / Device Code Box */}
      {devicePair && (
        <div className="rounded-2xl bg-slate-950 border border-amber-500/45 p-5 flex flex-col sm:flex-row items-center gap-5">
          {devicePair.qrDataUrl && (
            <img
              src={devicePair.qrDataUrl}
              alt="QR para activar Trakt"
              className="w-32 h-32 rounded-xl bg-white p-1.5 shrink-0"
            />
          )}
          <div className="flex flex-col gap-2.5 text-center sm:text-left">
            <p className="text-xs text-slate-400">
              1. Abre <strong className="text-white">{devicePair.verificationUrl}</strong> en Chrome (o escanea el QR) y pega este código:
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3">
              <p className="font-mono text-3xl font-extrabold tracking-[0.22em] text-amber-400">
                {devicePair.userCode}
              </p>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(devicePair.userCode);
                  setCopiedDeviceCode(true);
                  setTimeout(() => setCopiedDeviceCode(false), 2000);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-100 flex items-center gap-1.5"
              >
                {copiedDeviceCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>{copiedDeviceCode ? 'Código copiado' : 'Copiar código'}</span>
              </button>
            </div>
            <p className="text-xs text-slate-400 flex items-center justify-center sm:justify-start gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
              <span>Esperando autorización en Trakt...</span>
            </p>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      {!loadingStatus && status?.configured && (
        <div data-tv-row-group="true" className="flex flex-wrap items-center gap-2.5">
          {status.connected ? (
            <>
              <button
                type="button"
                disabled={syncBusy !== null}
                onClick={handlePull}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap"
              >
                {syncBusy === 'pull' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>Importar de Trakt</span>
              </button>

              <button
                type="button"
                disabled={syncBusy !== null}
                onClick={handlePush}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap"
              >
                {syncBusy === 'push' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Upload className="w-4 h-4 text-amber-400" />
                )}
                <span>Subir mi progreso a Trakt</span>
              </button>

              <button
                type="button"
                onClick={() => void refreshStatus()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Verificar</span>
              </button>

              <button
                type="button"
                onClick={handleDisconnect}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-rose-950/60 border border-slate-800 text-rose-300 text-xs font-semibold flex items-center gap-1.5 ml-auto"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Desconectar</span>
              </button>
            </>
          ) : (
            <>
              {!isTvMode && (
                <button
                  type="button"
                  disabled={connecting}
                  onClick={handlePopupConnect}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap"
                >
                  {connecting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4" />
                  )}
                  <span>Conectar con Trakt</span>
                </button>
              )}

              <button
                type="button"
                disabled={connecting}
                onClick={handleStartDeviceCode}
                className={`min-h-[46px] px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap ${
                  isTvMode
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100'
                }`}
              >
                <Tv className="w-4 h-4" />
                <span>Vincular con Código TV (trakt.tv/activate)</span>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
};
