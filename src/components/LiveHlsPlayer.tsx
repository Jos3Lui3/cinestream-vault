import type HlsType from 'hls.js';
import {
  AlertTriangle,
  Maximize2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

interface LiveHlsPlayerProps {
  title: string;
  subtitle?: string;
  streamUrl: string;
  logo?: string;
  quality?: string;
  onClose?: () => void;
  onTryNextChannel?: () => void;
  onFatalError?: () => void;
}

export const LiveHlsPlayer: React.FC<LiveHlsPlayerProps> = ({
  title,
  subtitle,
  streamUrl,
  logo,
  quality,
  onClose,
  onTryNextChannel,
  onFatalError
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<HlsType | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [detectedQuality, setDetectedQuality] = useState<string>(quality || 'HD');

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !streamUrl) return;

    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);
    setDetectedQuality(quality || 'HD');

    // Always route external HTTPS .m3u8 through our CORS-safe proxy for universal playback
    const proxiedSrc = streamUrl.startsWith('/api/sports/hls')
      ? streamUrl
      : `/api/sports/hls?url=${encodeURIComponent(streamUrl)}`;

    const cleanupHls = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };

    cleanupHls();

    const tryAutoplay = () => {
      if (!video || cancelled) return;
      video.play().catch(() => {
        // If browser blocks unmuted autoplay, mute and play automatically so video starts immediately
        if (!video || cancelled) return;
        video.muted = true;
        setIsMuted(true);
        video.play().catch(() => {});
      });
    };

    const startPlayback = async () => {
      try {
        const { default: Hls } = await import('hls.js');
        if (cancelled) return;

        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 30,
            maxBufferLength: 20,
            manifestLoadingTimeOut: 12000,
            levelLoadingTimeOut: 12000,
            fragLoadingTimeOut: 14000
          });
          hlsRef.current = hls;

          let mediaErrorRecoveries = 0;
          let networkErrorRecoveries = 0;

          hls.loadSource(proxiedSrc);
          hls.attachMedia(video);

          hls.on(Hls.Events.MANIFEST_PARSED, (_evt, data) => {
            if (cancelled) return;
            if (data.levels && data.levels.length > 0) {
              const maxHeight = Math.max(...data.levels.map(l => l.height || 0));
              if (maxHeight >= 1080) setDetectedQuality('1080p');
              else if (maxHeight >= 720) setDetectedQuality('720p');
              else if (maxHeight > 0) setDetectedQuality(`${maxHeight}p`);
            }
            tryAutoplay();
          });

          hls.on(Hls.Events.ERROR, (_evt, data) => {
            if (cancelled || !data.fatal) return;
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkErrorRecoveries < 2) {
              networkErrorRecoveries += 1;
              hls.startLoad();
              return;
            }
            if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaErrorRecoveries < 2) {
              mediaErrorRecoveries += 1;
              hls.recoverMediaError();
              return;
            }
            setIsLoading(false);
            setErrorMsg(
              'Esta señal no está disponible en este momento o tiene restricción regional. Prueba recargar o elige otro canal en vivo.'
            );
            cleanupHls();
            onFatalError?.();
          });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = proxiedSrc;
          tryAutoplay();
        } else {
          setIsLoading(false);
          setErrorMsg('Tu navegador no soporta reproducción directa de señales HLS.');
        }
      } catch {
        if (!cancelled) {
          setIsLoading(false);
          setErrorMsg('No se pudo inicializar el reproductor de video en directo.');
        }
      }
    };

    void startPlayback();

    const onPlaying = () => {
      if (cancelled) return;
      setIsLoading(false);
      setIsPlaying(true);
      setErrorMsg(null);
    };
    const onPause = () => {
      if (!cancelled) setIsPlaying(false);
    };
    const onWaiting = () => {
      if (!cancelled) setIsLoading(true);
    };
    const onVolumeChange = () => {
      if (!cancelled && video) setIsMuted(video.muted || video.volume === 0);
    };

    video.addEventListener('playing', onPlaying);
    video.addEventListener('pause', onPause);
    video.addEventListener('waiting', onWaiting);
    video.addEventListener('volumechange', onVolumeChange);

    return () => {
      cancelled = true;
      video.removeEventListener('playing', onPlaying);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('waiting', onWaiting);
      video.removeEventListener('volumechange', onVolumeChange);
      cleanupHls();
    };
  }, [streamUrl, reloadNonce, quality]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    if (!video.muted && video.volume === 0) {
      video.volume = 1;
    }
    setIsMuted(video.muted);
  };

  const handleFullscreen = () => {
    const target = containerRef.current || videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (target.requestFullscreen) {
      target.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      className="rounded-2xl overflow-hidden border border-emerald-500/40 bg-black shadow-2xl flex flex-col"
    >
      {/* Top Signal Header Bar */}
      <div className="px-4 py-2.5 bg-[#0A0D16] border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {logo ? (
            <img
              src={logo}
              alt={title}
              className="w-7 h-7 rounded-md object-contain bg-slate-900 p-0.5 shrink-0"
            />
          ) : (
            <div className="w-7 h-7 rounded-md bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-mono text-[10px] font-bold flex items-center gap-1 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                EN VIVO
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-[10px] font-bold shrink-0">
                {detectedQuality}
              </span>
              <h4 className="font-display text-xs sm:text-sm font-bold text-white truncate">
                {title}
              </h4>
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-400 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={togglePlay}
            title={isPlaying ? 'Pausar' : 'Reproducir'}
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
          </button>
          <button
            type="button"
            onClick={toggleMute}
            title={isMuted ? 'Activar sonido' : 'Silenciar'}
            className={`p-1.5 rounded-lg border ${
              isMuted
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
            }`}
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setReloadNonce(n => n + 1)}
            title="Recargar señal"
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleFullscreen}
            title="Pantalla completa"
            className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Cerrar reproductor"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-950 border border-slate-700 text-slate-300 hover:text-rose-300"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Native Video Viewport */}
      <div className="relative w-full aspect-video bg-black flex items-center justify-center">
        <video
          ref={videoRef}
          controls
          playsInline
          className="w-full h-full object-contain bg-black"
        />

        {/* Muted autoplay hint pill */}
        {isPlaying && isMuted && !errorMsg && (
          <button
            type="button"
            onClick={toggleMute}
            className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg"
          >
            <VolumeX className="w-3.5 h-3.5" />
            <span>Toca para activar sonido</span>
          </button>
        )}

        {/* Loading overlay */}
        {isLoading && !errorMsg && (
          <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2.5 pointer-events-none">
            <div className="w-9 h-9 rounded-full border-2 border-emerald-500/30 border-t-emerald-400 animate-spin" />
            <span className="text-xs font-medium text-slate-200">
              Conectando señal deportiva en directo...
            </span>
          </div>
        )}

        {/* Error fallback overlay */}
        {errorMsg && (
          <div className="absolute inset-0 bg-[#080A12]/95 flex flex-col items-center justify-center p-6 text-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <p className="text-xs sm:text-sm text-slate-200 max-w-md leading-relaxed">
              {errorMsg}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setReloadNonce(n => n + 1)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reintentar Señal</span>
              </button>
              {onTryNextChannel && (
                <button
                  type="button"
                  onClick={onTryNextChannel}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs"
                >
                  Probar Siguiente Canal
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
