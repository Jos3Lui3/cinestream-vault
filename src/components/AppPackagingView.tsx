import React, { useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  Globe,
  HardDriveDownload,
  Package,
  Settings2,
  ShieldCheck,
  Smartphone,
  Tv
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const SHARED_PRODUCTION_URL = 'https://ais-pre-3coe5ggx5anz2xueyjl6mt-468797739242.us-east5.run.app';

export const AppPackagingView: React.FC = () => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isFirefox,
    isNativeAndroid,
    isFireTvApk,
    nativeVersion,
    nativeServerUrl,
    openNativeServerUrlDialog,
    install
  } = usePWAInstall();

  const [copiedUrl, setCopiedUrl] = useState(false);
  const [installFeedback, setInstallFeedback] = useState<string | null>(null);

  const appServerUrl =
    nativeServerUrl ||
    (typeof window !== 'undefined' && window.location.origin.startsWith('http')
      ? window.location.origin
      : SHARED_PRODUCTION_URL);

  const handleCopyServerUrl = async () => {
    try {
      await navigator.clipboard.writeText(appServerUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      setCopiedUrl(false);
    }
  };

  const handleTriggerPwaInstall = async () => {
    const accepted = await install();
    if (accepted) {
      setInstallFeedback('¡La App se instaló en tu pantalla de inicio!');
    } else {
      setInstallFeedback(
        'Puedes instalarla cuando quieras desde el menú del navegador («Añadir a pantalla de inicio»).'
      );
    }
    setTimeout(() => setInstallFeedback(null), 4000);
  };

  const currentModeLabel = isFireTvApk
    ? `APK Nativa Fire TV Stick${nativeVersion ? ` · v${nativeVersion}` : ''}`
    : isNativeAndroid
      ? `APK Nativa Android Móvil${nativeVersion ? ` · v${nativeVersion}` : ''}`
      : isInstalled
        ? 'App Instalada en Pantalla de Inicio (PWA)'
        : 'Navegador Web';

  return (
    <div className="flex flex-col gap-6">
      {/* Current Environment Summary */}
      <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400 flex items-center justify-center shrink-0">
              {isFireTvApk ? (
                <Tv className="w-5 h-5" />
              ) : isNativeAndroid || isInstalled ? (
                <Smartphone className="w-5 h-5" />
              ) : (
                <Package className="w-5 h-5" />
              )}
            </div>
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-amber-400">
                Entorno Actual
              </p>
              <h3 className="font-display text-lg font-bold text-white mt-0.5">
                {currentModeLabel}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
                La misma cuenta de Google sincroniza tu progreso, listas, sagas y deportes en tiempo
                real entre la versión móvil, el Fire Stick y el navegador.
              </p>
            </div>
          </div>

          {isNativeAndroid && (
            <button
              type="button"
              onClick={openNativeServerUrlDialog}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Settings2 className="w-4 h-4" />
              <span>Cambiar URL del Servidor</span>
            </button>
          )}
        </div>

        {/* Copyable App URL for Fire Stick / APK */}
        <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Dirección conectada de La App</span>
            </p>
            <p className="text-xs font-mono text-slate-400 truncate mt-0.5">{appServerUrl}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyServerUrl()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copiedUrl ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span>Enlace Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-amber-400" />
                <span>Copiar Dirección</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* SECTION 1: MOBILE PWA (INSTANT 1-TAP APP) */}
      <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 text-white">
              <Smartphone className="w-5 h-5 text-amber-400 shrink-0" />
              <h3 className="font-display text-lg font-bold">
                1. Instalar en Móvil como App Directa (PWA)
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
              Ideal si quieres abrir La App al instante desde tu pantalla de inicio a pantalla
              completa, sin descargar archivos APK y aprovechando las extensiones de tu navegador
              móvil.
            </p>
          </div>

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void handleTriggerPwaInstall()}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Instalar Ahora en Móvil</span>
            </button>
          )}
        </div>

        {installFeedback && (
          <p className="text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5">
            {installFeedback}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div
            className={`p-4 rounded-xl border ${
              isFirefox
                ? 'bg-amber-500/10 border-amber-400/60'
                : 'bg-slate-950/70 border-slate-800/90'
            }`}
          >
            <p className="text-xs font-bold text-amber-400 mb-1.5">
              Firefox Android (Recomendado)
            </p>
            <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Abre el enlace de La App en Firefox con tu extensión bloqueadora activa.</li>
              <li>Toca el menú de los tres puntos (⋮) y elige «Instalar».</li>
              <li>Se crea el ícono de CineVault a pantalla completa en tu móvil.</li>
            </ol>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800/90">
            <p className="text-xs font-bold text-slate-100 mb-1.5">Chrome / Edge Android</p>
            <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Toca el botón «Instalar Ahora» o el menú (⋮) de Chrome.</li>
              <li>Selecciona «Instalar aplicación» o «Añadir a pantalla de inicio».</li>
              <li>Ábrela directo desde el cajón de apps como aplicación nativa.</li>
            </ol>
          </div>

          <div
            className={`p-4 rounded-xl border ${
              isIOS
                ? 'bg-amber-500/10 border-amber-400/60'
                : 'bg-slate-950/70 border-slate-800/90'
            }`}
          >
            <p className="text-xs font-bold text-slate-100 mb-1.5">iPhone / iPad (Safari)</p>
            <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Abre La App en Safari y toca el botón Compartir.</li>
              <li>Desliza y selecciona «Añadir a la pantalla de inicio».</li>
              <li>Confirma en «Añadir» para usarla sin barras del navegador.</li>
            </ol>
          </div>
        </div>
      </section>

      {/* SECTION 2: UNIVERSAL ANDROID MOBILE + AMAZON FIRE TV STICK APK */}
      <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-5">
        <div>
          <div className="flex items-center gap-2.5 text-white">
            <HardDriveDownload className="w-5 h-5 text-amber-400 shrink-0" />
            <h3 className="font-display text-lg font-bold">
              2. Versión Empaquetada APK (Móvil Android y Fire TV Stick)
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-3xl leading-relaxed">
            El proyecto ya incluye un empaquetador nativo universal que genera un único archivo{' '}
            <strong className="text-slate-200">CineStream-Vault-Android-FireTV.apk</strong> válido
            tanto para teléfonos Android como para Amazon Fire TV Stick.
          </p>
        </div>

        {/* Built-in Native APK Advantages */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 leading-relaxed">
              <p className="font-semibold text-white">Anti-Anuncios Nativo</p>
              <p className="text-slate-400 mt-0.5">
                Bloquea ventanas emergentes y redes de popups desde el motor nativo de Android.
              </p>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 flex items-start gap-2.5">
            <Tv className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 leading-relaxed">
              <p className="font-semibold text-white">Banner y Mando Fire TV</p>
              <p className="text-slate-400 mt-0.5">
                Aparece en «Tus Apps» del Fire Stick y activa el Modo TV automáticamente al abrirse.
              </p>
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/90 flex items-start gap-2.5">
            <Cloud className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300 leading-relaxed">
              <p className="font-semibold text-white">Inicio de Sesión y Sync</p>
              <p className="text-slate-400 mt-0.5">
                Compatible con Google Sign-In y sincronización automática con tu cuenta en la nube.
              </p>
            </div>
          </div>
        </div>

        {/* How to Generate the APK */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-slate-950/80 border border-amber-500/30 flex flex-col gap-2">
            <p className="text-xs font-bold text-amber-400">
              Opción A · Generar APK en la Nube en 1 Clic (Sin instalar nada)
            </p>
            <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>Exporta o sube este proyecto a tu repositorio en GitHub.</li>
              <li>
                Entra en la pestaña <strong>Actions</strong> y selecciona{' '}
                <strong>«Compilar APK Android y Fire TV Stick»</strong>.
              </li>
              <li>
                Pulsa <strong>Run workflow</strong> y en ~2 minutos descarga el archivo listo{' '}
                <strong>CineStream-Vault-Android-FireTV.apk</strong>.
              </li>
            </ol>
          </div>

          <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 flex flex-col gap-2">
            <p className="text-xs font-bold text-slate-100">
              Opción B · Compilar Localmente en Android Studio
            </p>
            <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>
                Descarga el código del proyecto y abre la carpeta{' '}
                <span className="font-mono text-amber-300">android-native</span> en Android Studio.
              </li>
              <li>
                Ejecuta <strong>Build → Build Bundle(s) / APK(s) → Build APK(s)</strong>.
              </li>
              <li>
                El APK generado ya apunta a tu servidor y permite cambiar la URL en cualquier
                momento presionando el botón <strong>Menú (≡)</strong> del mando o desde aquí.
              </li>
            </ol>
          </div>
        </div>

        {/* Installation on Mobile & Fire TV Stick */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-bold text-white flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-amber-400" />
              <span>Cómo instalar el APK en Móvil Android</span>
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pasa el archivo <strong className="text-slate-200">.apk</strong> a tu teléfono,
              tócalo para abrirlo y autoriza «Instalar aplicaciones desconocidas». Al iniciar, entra
              con Google para cargar todo tu historial.
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-bold text-white flex items-center gap-1.5">
              <Tv className="w-4 h-4 text-amber-400" />
              <span>Cómo instalar el APK en Amazon Fire TV Stick</span>
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              Activa <em>Apps de origen desconocido</em> en Mi Fire TV → Opciones para
              desarrolladores y envía el archivo con <strong>Send Files to TV</strong> o descárgalo
              con la app <strong>Downloader</strong>. El botón Atrás del mando navega y cierra el
              reproductor sin salir por accidente.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
