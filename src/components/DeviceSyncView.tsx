import React, { useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Download,
  KeyRound,
  Laptop,
  Loader2,
  Lock,
  LockOpen,
  LogOut,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tv,
  Upload
} from 'lucide-react';
import { UserVaultAccount } from '../../server';
import { isInsideNativeAndroidApk } from '../firebase';
import { TraktConnectCard, TraktPullResult } from './TraktConnectCard';

export interface CloudUserSummary {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
  emailVerified: boolean;
}

interface DeviceSyncViewProps {
  account: UserVaultAccount;
  currentDeviceName: string;
  currentPlatform: 'Fire Stick TV' | 'Android' | 'Web Desktop';
  isTvMode: boolean;
  // Firebase Cloud Sync props
  cloudUser: CloudUserSummary | null;
  isAuthReady: boolean;
  isCloudSyncing: boolean;
  lastCloudSyncAt: string | null;
  customSagasCount: number;
  profilesCount: number;
  cloudError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onForceFirebaseSync: () => Promise<string | null>;
  onOpenTvQrAuth?: () => void;
  // Legacy / Optional E2EE TV Pairing props
  isE2eeUnlocked: boolean;
  e2eeVersion: number;
  lastE2eeSyncAt: string | null;
  syncedSportsCount: number;
  syncedAnimeDomain: string;
  onToggleTvMode: () => void;
  onChangeDeviceProfile: (name: string, platform: 'Fire Stick TV' | 'Android' | 'Web Desktop') => void;
  onUnlockOrPairE2ee: (params: {
    vaultId?: string;
    displayName?: string;
    secret: string;
    pairingCode?: string;
  }) => Promise<string | null>;
  onLockE2eeSession: () => void;
  onForceCloudSync: () => Promise<string | null>;
  onImportBackupJson: (parsed: Partial<UserVaultAccount>) => Promise<void>;
  onPullFromTrakt?: (data: TraktPullResult) => Promise<string>;
  getTraktPushPayload?: () => {
    watchedMovieIds: string[];
    watchedEpisodes: Record<string, string[]>;
    watchlistItems: Array<{ imdbId: string; type: 'movie' | 'series' }>;
  };
}

export const DeviceSyncView: React.FC<DeviceSyncViewProps> = ({
  account,
  currentDeviceName,
  currentPlatform,
  isTvMode,
  cloudUser,
  isAuthReady,
  isCloudSyncing,
  lastCloudSyncAt,
  customSagasCount,
  profilesCount,
  cloudError,
  onGoogleSignIn,
  onGoogleSignOut,
  onForceFirebaseSync,
  onOpenTvQrAuth,
  isE2eeUnlocked,
  e2eeVersion,
  lastE2eeSyncAt,
  syncedSportsCount,
  syncedAnimeDomain,
  onToggleTvMode,
  onChangeDeviceProfile,
  onUnlockOrPairE2ee,
  onLockE2eeSession,
  onForceCloudSync,
  onImportBackupJson,
  onPullFromTrakt,
  getTraktPushPayload
}) => {
  const [vaultIdInput, setVaultIdInput] = useState(account.accountKey);
  const [displayNameInput, setDisplayNameInput] = useState(account.displayName);
  const [secretInput, setSecretInput] = useState('');
  const [pairingCodeInput, setPairingCodeInput] = useState('');
  const [pairingSecretInput, setPairingSecretInput] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isGoogleBusy, setIsGoogleBusy] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    if (secretInput.trim().length < 4) {
      setErrorMsg('Introduce una clave o PIN de al menos 4 caracteres para cifrar tu bóveda.');
      return;
    }
    setIsSyncing(true);
    const err = await onUnlockOrPairE2ee({
      vaultId: vaultIdInput,
      displayName: displayNameInput,
      secret: secretInput.trim()
    });
    setIsSyncing(false);
    if (err) {
      setErrorMsg(err);
    } else {
      setSecretInput('');
      setFeedbackMsg(
        'Bóveda cifrada AES-256-GCM desbloqueada y sincronizada entre tus dispositivos.'
      );
    }
  };

  const handlePairingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedbackMsg(null);
    if (!/^\d{6}$/.test(pairingCodeInput.trim())) {
      setErrorMsg('Introduce el código TV de 6 dígitos de tu dispositivo principal.');
      return;
    }
    if (pairingSecretInput.trim().length < 4) {
      setErrorMsg(
        'Introduce también tu clave/PIN secreto para descifrar localmente tus datos en este dispositivo.'
      );
      return;
    }
    setIsSyncing(true);
    const err = await onUnlockOrPairE2ee({
      pairingCode: pairingCodeInput.trim(),
      secret: pairingSecretInput.trim()
    });
    setIsSyncing(false);
    if (err) {
      setErrorMsg(err);
    } else {
      setPairingCodeInput('');
      setPairingSecretInput('');
      setFeedbackMsg(
        'Dispositivo vinculado con éxito: tus datos fueron descifrados localmente y quedan sincronizados.'
      );
    }
  };

  const handleExportJson = () => {
    const safeExport = { ...account, pinCode: '' };
    const payload = JSON.stringify(safeExport, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cinestream-vault-${account.accountKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        await onImportBackupJson(parsed);
        setFeedbackMsg('Respaldo local importado correctamente.');
      } catch {
        setErrorMsg('El archivo seleccionado no es un respaldo JSON válido.');
      }
    };
    reader.readAsText(file);
  };

  const progressCount = Object.keys(account.watchProgress || {}).length;
  const totalListItems = account.customLists.reduce((acc, l) => acc + l.itemIds.length, 0);

  return (
    <div className="flex flex-col gap-7">
      {/* PRIMARY BANNER: REAL-TIME FIREBASE CLOUD SYNC WITH GOOGLE */}
      <div
        className={`rounded-2xl p-5 sm:p-6 border flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${
          cloudUser
            ? 'bg-gradient-to-br from-[#0F1B18] via-[#11141E] to-[#11141E] border-emerald-500/45 shadow-xl shadow-emerald-950/20'
            : 'bg-gradient-to-br from-[#171410] via-[#11141E] to-[#11141E] border-amber-500/40'
        }`}
      >
        <div className="max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums mb-2">
            {cloudUser ? (
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-1.5">
                <Cloud className="w-3.5 h-3.5" />
                <span>NUBE ACTIVA · SINCRONIZACIÓN EN TIEMPO REAL</span>
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1.5">
                <CloudOff className="w-3.5 h-3.5" />
                <span>SINCRONIZACIÓN EN LA NUBE DISPONIBLE</span>
              </span>
            )}
          </div>

          <h2 className="font-display text-2xl font-bold text-slate-100">
            {cloudUser
              ? `Cuenta Conectada: ${cloudUser.displayName || cloudUser.email}`
              : 'Sincronización Automática en la Nube'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
            {cloudUser ? (
              <>
                Tu sesión de Google ({cloudUser.email}) mantiene sincronizados en tiempo real tus{' '}
                <strong>películas y series en progreso</strong>, <strong>listas IMDb</strong>,{' '}
                <strong>sagas agregadas</strong>, <strong>fuentes de deportes</strong>,{' '}
                <strong>perfiles</strong> y <strong>preferencias de subtítulos</strong> entre tu
                móvil, Fire Stick y computadora.
              </>
            ) : (
              <>
                Inicia sesión con tu cuenta de Google en 1 toque para guardar y sincronizar
                automáticamente todo tu contenido entre tu teléfono Android, Fire Stick TV y PC sin
                perder nada al reinstalar o cambiar de equipo.
              </>
            )}
          </p>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-300 font-mono tabular-nums mt-4">
            <span>{progressCount} en progreso</span>
            <span aria-hidden="true">·</span>
            <span>
              {account.customLists.length} listas ({totalListItems} títulos)
            </span>
            <span aria-hidden="true">·</span>
            <span>{customSagasCount} sagas añadidas</span>
            <span aria-hidden="true">·</span>
            <span>{syncedSportsCount} fuentes deportes</span>
            <span aria-hidden="true">·</span>
            <span>{profilesCount} perfiles</span>
          </div>

          {cloudUser && lastCloudSyncAt && (
            <p className="text-[11px] font-mono text-emerald-400/90 mt-2">
              Última sincronización en la nube:{' '}
              {new Date(lastCloudSyncAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
              })}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isAuthReady ? (
            <div className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Verificando sesión...</span>
            </div>
          ) : cloudUser ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  setErrorMsg(null);
                  setFeedbackMsg(null);
                  setIsGoogleBusy(true);
                  const err = await onForceFirebaseSync();
                  setIsGoogleBusy(false);
                  if (err) {
                    setErrorMsg(err);
                  } else {
                    setFeedbackMsg(
                      'Todos tus datos (progreso, listas, sagas, perfiles y deportes) se sincronizaron en la nube.'
                    );
                  }
                }}
                disabled={isGoogleBusy || isCloudSyncing}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isGoogleBusy || isCloudSyncing ? 'animate-spin' : ''}`}
                />
                <span>Sincronizar Todo Ahora</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  setIsGoogleBusy(true);
                  await onGoogleSignOut();
                  setIsGoogleBusy(false);
                  setFeedbackMsg(
                    'Sesión de Google cerrada. Tus datos siguen guardados en la nube y localmente.'
                  );
                }}
                disabled={isGoogleBusy}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400" />
                <span>Cerrar Sesión</span>
              </button>
            </>
          ) : (
            <>
              {onOpenTvQrAuth && (
                <button
                  type="button"
                  data-tv-autofocus={isTvMode ? 'true' : undefined}
                  onClick={onOpenTvQrAuth}
                  className={`min-h-[46px] px-5 py-2.5 rounded-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg transition-colors whitespace-nowrap shrink-0 ${
                    isTvMode
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-amber-200'
                  }`}
                >
                  <QrCode className="w-4 h-4" />
                  <span>Vincular TV con Código QR</span>
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  setErrorMsg(null);
                  setFeedbackMsg(null);
                  setIsGoogleBusy(true);
                  const isNativeApk = isInsideNativeAndroidApk();
                  try {
                    await onGoogleSignIn();
                    if (isNativeApk) {
                      setFeedbackMsg('Abriendo Google para iniciar sesión...');
                    } else {
                      setFeedbackMsg(
                        '¡Cuenta de Google conectada! La sincronización automática en la nube ya está activa.'
                      );
                    }
                  } catch (err: unknown) {
                    const code =
                      typeof err === 'object' && err !== null && 'code' in err
                        ? String((err as { code?: string }).code || '')
                        : '';
                    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
                      setErrorMsg('Se cerró la ventana de Google antes de terminar el inicio de sesión.');
                    } else if (code === 'auth/unauthorized-domain') {
                      setErrorMsg(
                        'Este dominio aún no está autorizado en Firebase Authentication (auth/unauthorized-domain).'
                      );
                    } else if (code === 'auth/network-request-failed') {
                      setErrorMsg('Sin conexión estable para conectar con Google. Revisa tu Wi-Fi o datos.');
                    } else {
                      setErrorMsg(
                        `No se pudo completar el inicio de sesión con Google${code ? ` (${code})` : ''}. Inténtalo de nuevo.`
                      );
                    }
                    setIsGoogleBusy(false);
                  } finally {
                    if (!isNativeApk) {
                      setIsGoogleBusy(false);
                    }
                  }
                }}
                disabled={isGoogleBusy}
                className={`min-h-[46px] px-5 py-2.5 rounded-xl font-extrabold text-xs sm:text-sm flex items-center gap-2 shadow-lg transition-colors whitespace-nowrap shrink-0 ${
                  isTvMode
                    ? 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {isGoogleBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
                <span>
                  {isGoogleBusy ? 'Conectando...' : 'Iniciar Sesión con Google y Sincronizar'}
                </span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleTvMode}
            className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              isTvMode
                ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                : 'bg-slate-900 border-slate-800 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <Tv className="w-4 h-4 text-amber-400" />
            <span>Modo TV: {isTvMode ? 'Activo' : 'Normal'}</span>
          </button>
        </div>
      </div>

      {/* Optional E2EE Secondary Status Strip */}
      {isE2eeUnlocked && (
        <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 font-mono text-slate-300">
            <Lock className="w-3.5 h-3.5 text-emerald-400" />
            <span>
              Respaldo Cifrado E2EE v{Math.max(1, e2eeVersion)} activo · Código TV:{' '}
              <strong className="text-amber-400">{account.pairingCode}</strong>
            </span>
            {lastE2eeSyncAt && (
              <span className="text-slate-500">
                ({new Date(lastE2eeSyncAt).toLocaleTimeString()})
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                setErrorMsg(null);
                setIsSyncing(true);
                const err = await onForceCloudSync();
                setIsSyncing(false);
                if (err) setErrorMsg(err);
                else setFeedbackMsg('Respaldo cifrado E2EE actualizado.');
              }}
              disabled={isSyncing}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-semibold"
            >
              Sincronizar E2EE
            </button>
            <button
              type="button"
              onClick={() => {
                onLockE2eeSession();
                setFeedbackMsg('Sesión cifrada E2EE bloqueada en este dispositivo.');
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300"
            >
              Bloquear E2EE
            </button>
          </div>
        </div>
      )}

      {feedbackMsg && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-emerald-400 hover:underline shrink-0"
          >
            Cerrar
          </button>
        </div>
      )}

      {(errorMsg || cloudError) && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-200">
          {errorMsg || cloudError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* Right 5 Cols FIRST on mobile: Unlock / Create E2EE Vault & TV Pairing */}
        <div className="lg:col-span-5 lg:order-2 flex flex-col gap-6">
          {/* Primary E2EE Vault Unlock / Activation Form */}
          <form
            onSubmit={handleAccountSubmit}
            className="bg-[#11141E] border border-amber-500/40 rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <h3 className="font-display text-base font-bold text-white">
                {isE2eeUnlocked
                  ? 'Cambiar Bóveda o Clave Cifrada'
                  : 'Activar / Desbloquear Sync Cifrado E2EE'}
              </h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Usa el mismo <strong>ID de Bóveda</strong> y la misma <strong>Clave/PIN</strong> en tu móvil Android, Fire TV Stick y PC. Tu clave nunca se guarda en disco ni se envía al servidor.
            </p>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="sync-account-key" className="text-xs font-medium text-slate-300">
                ID de Bóveda (ej: mi-cine-privado)
              </label>
              <input
                id="sync-account-key"
                type="text"
                value={vaultIdInput}
                onChange={e => setVaultIdInput(e.target.value)}
                required
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm font-mono text-slate-100"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="sync-display-name" className="text-xs font-medium text-slate-300">
                Nombre de tu Perfil / Sala
              </label>
              <input
                id="sync-display-name"
                type="text"
                value={displayNameInput}
                onChange={e => setDisplayNameInput(e.target.value)}
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-100"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="sync-pin-code" className="text-xs font-medium text-slate-300">
                Clave Secreta / PIN de Cifrado (mín. 4 caracteres)
              </label>
              <input
                id="sync-pin-code"
                type="password"
                value={secretInput}
                onChange={e => setSecretInput(e.target.value)}
                placeholder="Introduce tu clave o PIN privado..."
                required
                minLength={4}
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm font-mono text-slate-100 placeholder:text-slate-500"
              />
            </div>

            <button
              type="submit"
              disabled={isSyncing}
              className="min-h-[46px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-2 transition-colors mt-1"
            >
              <Lock className="w-4 h-4" />
              <span>
                {isSyncing
                  ? 'Cifrando y sincronizando...'
                  : isE2eeUnlocked
                  ? 'Cambiar y Sincronizar Bóveda'
                  : 'Desbloquear y Activar Sync E2EE'}
              </span>
            </button>
          </form>

          {/* Quick 6-Digit Fire Stick Remote Pairing (Still requires PIN to decrypt!) */}
          <form
            onSubmit={handlePairingSubmit}
            className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 sm:p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-amber-400" />
                <h3 className="font-display text-base font-semibold text-slate-100">
                  Vincular Otro Dispositivo (Código TV)
                </h3>
              </div>
              {isE2eeUnlocked && (
                <span className="font-mono text-sm font-bold text-amber-400 tabular-nums shrink-0">
                  {account.pairingCode}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              En tu Fire Stick o segundo teléfono, introduce el código de 6 dígitos junto con tu Clave/PIN. Sin tu Clave/PIN el código por sí solo no puede descifrar nada.
            </p>
            <div className="flex flex-col gap-2.5">
              <input
                type="text"
                maxLength={6}
                value={pairingCodeInput}
                onChange={e => setPairingCodeInput(e.target.value.replace(/\D/g, ''))}
                placeholder="Código TV de 6 dígitos (ej. 749204)"
                className="min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm font-mono tabular-nums text-slate-100 placeholder:text-slate-500"
              />
              <div className="flex gap-2">
                <input
                  type="password"
                  value={pairingSecretInput}
                  onChange={e => setPairingSecretInput(e.target.value)}
                  placeholder="Tu Clave/PIN de descifrado"
                  className="flex-1 min-h-[44px] px-3.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm font-mono text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={isSyncing}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-white text-slate-950 font-bold text-xs transition-colors whitespace-nowrap shrink-0"
                >
                  Vincular
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Left 7 Cols: Connected Devices, Active Profile & Local Backup */}
        <div className="lg:col-span-7 lg:order-1 flex flex-col gap-6">
          <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 sm:p-6 flex flex-col gap-5">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-100">
                Perfil de Este Dispositivo ({currentDeviceName})
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Selecciona el tipo de equipo para identificarlo en tu lista de dispositivos sincronizados.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    name: 'Fire TV Stick 4K Max (Sala)',
                    platform: 'Fire Stick TV' as const,
                    desc: 'Navegación D-Pad y pantalla grande',
                    icon: Tv
                  },
                  {
                    name: 'Firefox Android (Anti-Ad)',
                    platform: 'Android' as const,
                    desc: 'Móvil Android táctil con Firefox',
                    icon: Smartphone
                  },
                  {
                    name: 'Navegador Desktop Principal',
                    platform: 'Web Desktop' as const,
                    desc: 'Gestión en ordenador',
                    icon: Laptop
                  }
                ]
              ).map(preset => {
                const IconComp = preset.icon;
                const isSelected = currentPlatform === preset.platform;
                return (
                  <button
                    key={preset.platform}
                    type="button"
                    onClick={() => onChangeDeviceProfile(preset.name, preset.platform)}
                    className={`p-4 rounded-xl border text-left transition-colors flex flex-col justify-between gap-3 ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-500 text-slate-100'
                        : 'bg-slate-950/70 hover:bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <IconComp className="w-5 h-5 text-amber-400" />
                      {isSelected && (
                        <span className="text-[11px] font-mono text-amber-400 font-semibold">
                          En uso
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="font-display text-sm font-semibold text-slate-100">
                        {preset.platform}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1 leading-normal">
                        {preset.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Synced Devices List */}
            <div className="pt-4 border-t border-slate-800/80 flex flex-col gap-3">
              <span className="text-xs font-semibold text-slate-300">
                Dispositivos Sincronizados en tu Bóveda ({account.devices.length})
              </span>
              <div className="divide-y divide-slate-800/70 border border-slate-800/80 rounded-xl overflow-hidden bg-slate-950/60">
                {account.devices.map(dev => (
                  <div
                    key={dev.id}
                    className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {dev.platform === 'Fire Stick TV' ? (
                        <Tv className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : dev.platform === 'Android' ? (
                        <Smartphone className="w-4 h-4 text-amber-400 shrink-0" />
                      ) : (
                        <Laptop className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="font-medium text-slate-200 truncate">{dev.name}</p>
                        <p className="text-[11px] text-slate-400">{dev.platform}</p>
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                      {new Date(dev.lastSyncAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Portable Backup Export / Import */}
          <div className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Copia de Seguridad Portátil (JSON sin claves)
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Descarga o restaura tus listas IMDb, dominios y progreso en un archivo local.
              </p>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleExportJson}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                <span>Exportar</span>
              </button>
              <label className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0">
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                <span>Importar</span>
                <input
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>
          {/* Trakt.tv Official Sync Card */}
          {onPullFromTrakt && getTraktPushPayload && (
            <TraktConnectCard
              isTvMode={isTvMode}
              onPullFromTrakt={onPullFromTrakt}
              getPushPayload={getTraktPushPayload}
            />
          )}
        </div>
      </div>
    </div>
  );
};
