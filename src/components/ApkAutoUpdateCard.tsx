import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, RefreshCw, Sparkles, AlertTriangle } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export interface AppUpdateStatusEvent {
  status:
    | 'idle'
    | 'checking'
    | 'available'
    | 'up_to_date'
    | 'downloading'
    | 'ready_to_install'
    | 'permission_required'
    | 'unconfigured'
    | 'error';
  hasUpdate: boolean;
  currentVersion: string;
  currentVersionCode?: number;
  latestVersion: string;
  downloadUrl: string;
  releaseNotes?: string;
  progress?: number;
  error?: string;
  githubRepo?: string;
}

export function useNativeAppUpdater(autoCheckOnMount: boolean = false) {
  const { isNativeAndroid, nativeVersion } = usePWAInstall();
  const [updateState, setUpdateState] = useState<AppUpdateStatusEvent>({
    status: 'idle',
    hasUpdate: false,
    currentVersion: nativeVersion || '',
    latestVersion: '',
    downloadUrl: '',
    progress: 0
  });

  useEffect(() => {
    if (!isNativeAndroid) return;
    const handleEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<AppUpdateStatusEvent>).detail;
      if (!detail || typeof detail !== 'object') return;
      setUpdateState(prev => ({
        ...prev,
        ...detail,
        latestVersion: detail.latestVersion || prev.latestVersion,
        downloadUrl: detail.downloadUrl || prev.downloadUrl,
        releaseNotes: detail.releaseNotes || prev.releaseNotes
      }));
    };
    window.addEventListener('cinestream:app-update-status', handleEvent);

    let timer: number | undefined;
    if (autoCheckOnMount && window.CineStreamNative?.checkForAppUpdate) {
      timer = window.setTimeout(() => {
        window.CineStreamNative?.checkForAppUpdate?.();
      }, 2800);
    }

    return () => {
      window.removeEventListener('cinestream:app-update-status', handleEvent);
      if (timer) window.clearTimeout(timer);
    };
  }, [isNativeAndroid, autoCheckOnMount]);

  const checkNow = () => {
    if (window.CineStreamNative?.checkForAppUpdate) {
      window.CineStreamNative.checkForAppUpdate();
    }
  };

  const installNow = () => {
    if (updateState.downloadUrl && window.CineStreamNative?.downloadAndInstallUpdate) {
      window.CineStreamNative.downloadAndInstallUpdate(updateState.downloadUrl);
    }
  };

  const supportsInAppUpdater =
    isNativeAndroid &&
    typeof window !== 'undefined' &&
    typeof window.CineStreamNative?.checkForAppUpdate === 'function';

  return {
    supportsInAppUpdater,
    updateState,
    checkNow,
    installNow
  };
}

interface ApkAutoUpdateCardProps {
  compact?: boolean;
}

export const ApkAutoUpdateCard: React.FC<ApkAutoUpdateCardProps> = ({ compact = false }) => {
  const { supportsInAppUpdater, updateState, checkNow, installNow } = useNativeAppUpdater(false);

  if (!supportsInAppUpdater) return null;

  const isBusy = updateState.status === 'checking' || updateState.status === 'downloading';

  return (
    <section
      data-tv-row-section="true"
      className={`bg-[#11141E] border ${
        updateState.hasUpdate ? 'border-amber-500/60' : 'border-slate-800'
      } rounded-2xl ${compact ? 'p-4' : 'p-5'} flex flex-col gap-3.5`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
            {updateState.hasUpdate ? (
              <Sparkles className="w-5 h-5 text-amber-400" />
            ) : (
              <Download className="w-5 h-5 text-amber-400" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-lg font-bold text-white">
              Actualizador Automático (GitHub Releases)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Comprueba, descarga e instala nuevas versiones de la APK directamente desde dentro de La App sin abrir Downloader.
            </p>
          </div>
        </div>
      </div>

      {updateState.status === 'downloading' && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs font-mono text-amber-300">
            <span>Descargando APK v{updateState.latestVersion || 'nueva'}...</span>
            <span>{updateState.progress || 0}%</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-all duration-200"
              style={{ width: `${Math.max(4, updateState.progress || 0)}%` }}
            />
          </div>
        </div>
      )}

      {updateState.status === 'up_to_date' && (
        <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3.5 py-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Ya tienes la última versión instalada (v{updateState.currentVersion}).</span>
        </div>
      )}

      {updateState.status === 'available' && (
        <div className="flex flex-col gap-1 text-xs text-amber-200 bg-amber-500/15 border border-amber-500/40 rounded-xl px-3.5 py-2.5">
          <span className="font-bold text-amber-300">
            ¡Nueva versión disponible: v{updateState.latestVersion}!
          </span>
          {updateState.releaseNotes && (
            <span className="text-slate-300 line-clamp-2">{updateState.releaseNotes}</span>
          )}
        </div>
      )}

      {(updateState.status === 'error' ||
        updateState.status === 'permission_required' ||
        updateState.status === 'unconfigured') &&
        updateState.error && (
          <div className="flex items-center gap-2 text-xs text-amber-200 bg-slate-900 border border-amber-500/35 rounded-xl px-3.5 py-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{updateState.error}</span>
          </div>
        )}

      <div data-tv-row-group="true" className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={isBusy}
          onClick={checkNow}
          className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs sm:text-sm flex items-center gap-2 disabled:opacity-60 transition-colors"
        >
          {updateState.status === 'checking' ? (
            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
          ) : (
            <RefreshCw className="w-4 h-4 text-amber-400" />
          )}
          <span>Buscar actualizaciones</span>
        </button>

        {updateState.hasUpdate && updateState.downloadUrl && (
          <button
            type="button"
            disabled={updateState.status === 'downloading'}
            onClick={installNow}
            className="min-h-[46px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center gap-2 disabled:opacity-60 transition-colors shadow-lg"
          >
            {updateState.status === 'downloading' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>
              {updateState.status === 'downloading'
                ? `Descargando (${updateState.progress || 0}%)`
                : `Actualizar ahora a v${updateState.latestVersion}`}
            </span>
          </button>
        )}
      </div>
    </section>
  );
};
