import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const WEB_APP_VERSION = '1.0.37';

export interface NativeAndroidBridgeInfo {
  isNativeApp: boolean;
  isFireTv: boolean;
  versionName?: string;
  versionCode?: number;
  serverUrl?: string;
}

declare global {
  interface Window {
    __CINESTREAM_NATIVE_ANDROID__?: NativeAndroidBridgeInfo;
    CineStreamNative?: {
      isNativeApp?: () => boolean;
      isFireTv?: () => boolean;
      getAppVersion?: () => string;
      getVersionCode?: () => number;
      getGithubRepo?: () => string;
      openServerUrlDialog?: () => void;
      tapViewportPoint?: (xRatio: number, yRatio: number) => void;
      setTvPlayerOpen?: (open: boolean) => void;
      setTvPlayerMeta?: (title: string, startSeconds: number) => void;
      setTvSeriesData?: (isSeries: boolean, season: number, episode: number, seasonsJson: string) => void;
      setTvSkipSegments?: (introStartSec: number, introEndSec: number, creditsStartSec: number) => void;
      setTvPostCreditsInfo?: (hasPostCredits: boolean, postCreditsStartSec: number, summary: string) => void;
      setTvEndCreditsSimilars?: (similarsJson: string) => void;
      setMobileFullscreenPrompt?: (promptJson: string) => void;
      setMobileFullscreenSubtitle?: (text: string, sizeMode: string) => void;
      setSubtitleStyle?: (styleJson: string) => void;
      setDynamicAllowedDomains?: (domainsJson: string) => void;
      resetNativePlayerSession?: () => void;
      onNativeSubtitleVtt?: (vttText: string) => void;
      setTvSubtitleOptions?: (optionsJson: string) => void;
      onNativeExternalSubtitleVtt?: (optionId: string, vttText: string) => void;
      checkForAppUpdate?: () => void;
      downloadAndInstallUpdate?: (downloadUrl: string) => void;
      hideKeyboard?: () => void;
      setKeepScreenOn?: (keepOn: boolean) => void;
      setLandscapeFullscreen?: (enabled: boolean) => void;
    };
  }
}

function readNativeBridgeInfo(): NativeAndroidBridgeInfo | null {
  if (typeof window === 'undefined') return null;
  if (window.__CINESTREAM_NATIVE_ANDROID__?.isNativeApp) {
    return window.__CINESTREAM_NATIVE_ANDROID__;
  }
  if (window.CineStreamNative?.isNativeApp?.()) {
    const rawCode = window.CineStreamNative.getVersionCode?.();
    return {
      isNativeApp: true,
      isFireTv: Boolean(window.CineStreamNative.isFireTv?.()),
      versionName: window.CineStreamNative.getAppVersion?.(),
      versionCode: typeof rawCode === 'number' && rawCode > 0 ? rawCode : undefined
    };
  }
  return null;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isFirefox, setIsFirefox] = useState(false);
  const [isAndroidBrowser, setIsAndroidBrowser] = useState(false);
  const [nativeInfo, setNativeInfo] = useState<NativeAndroidBridgeInfo | null>(() =>
    readNativeBridgeInfo()
  );

  useEffect(() => {
    const syncNativeBridge = () => {
      const detected = readNativeBridgeInfo();
      if (detected) {
        setNativeInfo(detected);
        setIsInstalled(true);
      }
    };

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    const detectedNative = readNativeBridgeInfo();
    if (detectedNative) {
      setNativeInfo(detectedNative);
    }
    setIsInstalled(isStandalone || Boolean(detectedNative));

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsFirefox(userAgent.includes('firefox') || userAgent.includes('fxios'));
    setIsAndroidBrowser(userAgent.includes('android'));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('cinestream:native-bridge-ready', syncNativeBridge);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('cinestream:native-bridge-ready', syncNativeBridge);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  const openNativeServerUrlDialog = () => {
    if (typeof window !== 'undefined' && window.CineStreamNative?.openServerUrlDialog) {
      window.CineStreamNative.openServerUrlDialog();
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt) && !nativeInfo?.isNativeApp,
    isInstalled,
    isIOS,
    isFirefox,
    isAndroidBrowser,
    isNativeAndroid: Boolean(nativeInfo?.isNativeApp),
    isFireTvApk: Boolean(nativeInfo?.isFireTv),
    nativeVersion: nativeInfo?.versionName ?? null,
    nativeVersionCode: nativeInfo?.versionCode ?? null,
    nativeServerUrl: nativeInfo?.serverUrl ?? null,
    openNativeServerUrlDialog,
    install
  };
}
