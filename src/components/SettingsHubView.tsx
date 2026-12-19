import React, { useEffect, useState } from 'react';
import {
  Captions,
  Check,
  Cloud,
  Database,
  Globe,
  History,
  KeyRound,
  Languages,
  Lock,
  LogOut,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scale,
  Server,
  Shield,
  Smartphone,
  Trash2,
  Tv,
  User,
  Users
} from 'lucide-react';
import { AdShieldMode, DomainMirror, UserVaultAccount } from '../../server';
import {
  DEFAULT_UI_PREFERENCES,
  SUBTITLE_LANGUAGE_PRESETS,
  SubtitleAppearance,
  SubtitleFontSize,
  UI_LANGUAGE_OPTIONS,
  UI_STRINGS,
  UiLanguage,
  UserUiPreferences
} from '../utils/i18n';
import { LocalUserProfile, PROFILE_AVATAR_STYLES } from '../utils/profiles';
import { AppPackagingView } from './AppPackagingView';
import { ApkAutoUpdateCard } from './ApkAutoUpdateCard';
import { CloudUserSummary, DeviceSyncView } from './DeviceSyncView';
import { DomainManagerView } from './DomainManagerView';
import { PWAInstallButton } from './PWAInstallButton';
import { SubtitleStyleEditor } from './SubtitleStyleEditor';
import { TraktConnectCard, TraktPullResult } from './TraktConnectCard';
import { usePWAInstall, WEB_APP_VERSION } from '../hooks/usePWAInstall';
import { APP_CHANGELOG } from '../data/changelog';

export type SettingsSubTab = 'general' | 'profiles' | 'sync' | 'app' | 'domains' | 'changelog' | 'data';

interface SettingsHubViewProps {
  initialSection?: SettingsSubTab;
  uiPrefs: UserUiPreferences;
  onUpdateUiPrefs: (next: UserUiPreferences) => void;
  // TV Mode & Legal
  isTvMode: boolean;
  onToggleTvMode: () => void;
  onOpenLegalModal: () => void;
  // Watch progress cleanup
  watchProgressCount: number;
  onClearWatchProgress: () => void;
  // Domain Manager props
  mirrors: DomainMirror[];
  activeDomain: string;
  autoUpdateEnabled: boolean;
  lastGlobalProbeAt: string;
  adShieldLevel: AdShieldMode;
  onSelectDomain: (domain: string) => Promise<void>;
  onToggleAutoUpdate: (enabled: boolean) => Promise<void>;
  onProbeAllDomains: () => Promise<void>;
  onAddCustomDomain: (domain: string, notes: string, setAsActive: boolean) => Promise<void>;
  onChangeAdShield: (level: AdShieldMode) => void;
  // Sync E2EE props
  account: UserVaultAccount;
  currentDeviceName: string;
  currentPlatform: 'Fire Stick TV' | 'Android' | 'Web Desktop';
  isE2eeUnlocked: boolean;
  e2eeVersion: number;
  lastE2eeSyncAt: string | null;
  syncedSportsCount: number;
  syncedAnimeDomain: string;
  onChangeDeviceProfile: (
    name: string,
    platform: 'Fire Stick TV' | 'Android' | 'Web Desktop'
  ) => void;
  onUnlockOrPairE2ee: (params: {
    vaultId?: string;
    displayName?: string;
    secret: string;
    pairingCode?: string;
  }) => Promise<string | null>;
  onLockE2eeSession: () => void;
  onForceCloudSync: () => Promise<string | null>;
  onImportBackupJson: (parsed: Partial<UserVaultAccount>) => Promise<void>;
  onUpdateAnimeBackupDomain: (newDomain: string) => void;
  // Firebase Cloud Sync props
  cloudUser: CloudUserSummary | null;
  isAuthReady: boolean;
  isCloudSyncing: boolean;
  lastCloudSyncAt: string | null;
  customSagasCount: number;
  cloudError: string | null;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onForceFirebaseSync: () => Promise<string | null>;
  onOpenTvQrAuth?: () => void;
  // Local Profiles & PIN Lock props
  profiles: LocalUserProfile[];
  activeProfileId: string;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (params: {
    name: string;
    avatarColor: LocalUserProfile['avatarColor'];
    isKidsMode: boolean;
    pin?: string;
  }) => Promise<void>;
  onUpdateProfilePin: (profileId: string, newPin: string | null) => Promise<void>;
  onToggleProfileKidsMode: (profileId: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onLockCurrentProfile: () => void;
  onPullFromTrakt?: (data: TraktPullResult) => Promise<string>;
  getTraktPushPayload?: () => {
    watchedMovieIds: string[];
    watchedEpisodes: Record<string, string[]>;
    watchlistItems: Array<{ imdbId: string; type: 'movie' | 'series' }>;
  };
}

export const SettingsHubView: React.FC<SettingsHubViewProps> = ({
  initialSection = 'general',
  uiPrefs,
  onUpdateUiPrefs,
  isTvMode,
  onToggleTvMode,
  onOpenLegalModal,
  watchProgressCount,
  onClearWatchProgress,
  mirrors,
  activeDomain,
  autoUpdateEnabled,
  lastGlobalProbeAt,
  adShieldLevel,
  onSelectDomain,
  onToggleAutoUpdate,
  onProbeAllDomains,
  onAddCustomDomain,
  onChangeAdShield,
  account,
  currentDeviceName,
  currentPlatform,
  isE2eeUnlocked,
  e2eeVersion,
  lastE2eeSyncAt,
  syncedSportsCount,
  syncedAnimeDomain,
  onChangeDeviceProfile,
  onUnlockOrPairE2ee,
  onLockE2eeSession,
  onForceCloudSync,
  onImportBackupJson,
  onUpdateAnimeBackupDomain,
  cloudUser,
  isAuthReady,
  isCloudSyncing,
  lastCloudSyncAt,
  customSagasCount,
  cloudError,
  onGoogleSignIn,
  onGoogleSignOut,
  onForceFirebaseSync,
  onOpenTvQrAuth,
  profiles,
  activeProfileId,
  onSwitchProfile,
  onCreateProfile,
  onUpdateProfilePin,
  onToggleProfileKidsMode,
  onDeleteProfile,
  onLockCurrentProfile,
  onPullFromTrakt,
  getTraktPushPayload
}) => {
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSection);
  const { isNativeAndroid, nativeVersion, nativeVersionCode } = usePWAInstall();
  const versionSummary = isNativeAndroid && nativeVersion
    ? `APK v${nativeVersion}${nativeVersionCode ? ` (código ${nativeVersionCode})` : ''} · Web v${WEB_APP_VERSION}`
    : `Web v${WEB_APP_VERSION}`;
  const [animeDomainDraft, setAnimeDomainDraft] = useState<string>(syncedAnimeDomain);
  const [animeDomainSaved, setAnimeDomainSaved] = useState<boolean>(false);
  const [confirmClearHistory, setConfirmClearHistory] = useState<boolean>(false);
  const [newProfileName, setNewProfileName] = useState<string>('');
  const [newProfileColor, setNewProfileColor] =
    useState<LocalUserProfile['avatarColor']>('teal');
  const [newProfileKids, setNewProfileKids] = useState<boolean>(false);
  const [newProfilePin, setNewProfilePin] = useState<string>('');
  const [editingPinProfileId, setEditingPinProfileId] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState<string>('');
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);
  const [expandedChangelogVersion, setExpandedChangelogVersion] = useState<string>(
    APP_CHANGELOG[0]?.version || '1.0.8'
  );

  useEffect(() => {
    setSubTab(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setAnimeDomainDraft(syncedAnimeDomain);
  }, [syncedAnimeDomain]);

  const t = UI_STRINGS[uiPrefs.uiLanguage].settings;

  const handleSelectUiLanguage = (lang: UiLanguage) => {
    onUpdateUiPrefs({
      ...uiPrefs,
      uiLanguage: lang
    });
  };

  const handleQuickToggleEsEn = () => {
    const nextLang: UiLanguage = uiPrefs.uiLanguage === 'es' ? 'en' : 'es';
    onUpdateUiPrefs({
      ...uiPrefs,
      uiLanguage: nextLang
    });
  };

  const handleSelectSubtitlePreset = (language: string, dsLang: string) => {
    onUpdateUiPrefs({
      ...uiPrefs,
      subtitleLanguage: language,
      subtitleDsLang: dsLang
    });
  };

  const handleSelectSubtitleFontSize = (size: SubtitleFontSize) => {
    onUpdateUiPrefs({
      ...uiPrefs,
      subtitleFontSize: size,
      subtitleStyle: {
        ...uiPrefs.subtitleStyle,
        fontSize: size
      }
    });
  };

  const handleUpdateSubtitleStyle = (nextStyle: SubtitleAppearance) => {
    onUpdateUiPrefs({
      ...uiPrefs,
      subtitleFontSize: nextStyle.fontSize,
      subtitleStyle: nextStyle
    });
  };

  const handleSaveAnimeDomain = (e: React.FormEvent) => {
    e.preventDefault();
    let cleaned = animeDomainDraft.trim().replace(/\/+$/, '');
    if (!cleaned) return;
    if (!/^https?:\/\//i.test(cleaned)) {
      cleaned = `https://${cleaned}`;
    }
    onUpdateAnimeBackupDomain(cleaned);
    setAnimeDomainSaved(true);
    setTimeout(() => setAnimeDomainSaved(false), 2200);
  };

  const SUB_TABS: Array<{
    id: SettingsSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'general', label: t.tabs.general, icon: Languages },
    { id: 'profiles', label: 'Perfiles y PIN', icon: Users },
    { id: 'sync', label: t.tabs.sync, icon: Lock },
    { id: 'app', label: 'App / APK', icon: Smartphone },
    { id: 'domains', label: t.tabs.domains, icon: Server },
    { id: 'changelog', label: 'Cambios', icon: History },
    { id: 'data', label: t.tabs.data, icon: Database }
  ];

  const handleCreateProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = newProfileName.trim();
    if (!cleanedName) return;
    const cleanedPin = newProfilePin.replace(/\D/g, '').slice(0, 4);
    if (newProfilePin.trim().length > 0 && cleanedPin.length !== 4) {
      setProfileFeedback('El PIN opcional debe tener exactamente 4 números.');
      return;
    }
    await onCreateProfile({
      name: cleanedName,
      avatarColor: newProfileColor,
      isKidsMode: newProfileKids,
      pin: cleanedPin.length === 4 ? cleanedPin : undefined
    });
    setNewProfileName('');
    setNewProfilePin('');
    setNewProfileKids(false);
    setProfileFeedback(`Perfil «${cleanedName}» creado correctamente.`);
    setTimeout(() => setProfileFeedback(null), 2600);
  };

  const handleSaveEditedPin = async (profileId: string) => {
    const cleaned = pinDraft.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4) {
      setProfileFeedback('Introduce 4 números para activar el PIN.');
      return;
    }
    await onUpdateProfilePin(profileId, cleaned);
    setEditingPinProfileId(null);
    setPinDraft('');
    setProfileFeedback('PIN de 4 dígitos guardado.');
    setTimeout(() => setProfileFeedback(null), 2400);
  };

  // DEDICATED STREAMLINED FIRE TV SETTINGS (Zero clutter; advanced tools stay on Android Phone)
  if (isTvMode) {
    return (
      <div className="flex flex-col gap-6 max-w-4xl">
        <div className="pb-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Icono actual de La App"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-2xl object-cover border border-amber-500/40 shadow-lg shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-2xl font-bold text-white tracking-tight">
                Ajustes de Fire TV
              </h2>
              <p className="text-sm text-slate-400 mt-0.5">
                Solo lo esencial para tu televisor. Las opciones avanzadas se configuran desde tu teléfono Android y se sincronizan solas.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              title="Evolución de La App: icono original → diseño actual"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900/90 border border-slate-800"
            >
              <img
                src="/pwa-512x512-original.png"
                alt="Icono original v1"
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-md object-cover opacity-80"
              />
              <span className="text-[10px] font-mono text-slate-500">→</span>
              <img
                src="/pwa-192x192.png"
                alt="Icono actual"
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-md object-cover border border-amber-500/40"
              />
            </div>
            <span className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono text-xs font-bold whitespace-nowrap">
              {versionSummary}
            </span>
          </div>
        </div>

        {/* Block 1: Cuenta Google y Vinculación por QR */}
        <section
          data-tv-row-section="true"
          className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <Cloud className="w-6 h-6 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold text-white">
                  {cloudUser ? `Cuenta Conectada: ${cloudUser.email || cloudUser.displayName}` : 'Vincular Cuenta de Google'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {cloudUser
                    ? 'Tus listas, progreso de Continuar Viendo y perfiles se sincronizan en tiempo real.'
                    : 'Escanea el código QR con tu teléfono para conectar tu cuenta sin escribir con el control.'}
                </p>
              </div>
            </div>
          </div>

          <div data-tv-row-group="true" className="flex flex-wrap items-center gap-3">
            {cloudUser ? (
              <>
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={() => void onForceFirebaseSync()}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm flex items-center gap-2"
                >
                  <RefreshCw className={`w-4 h-4 ${isCloudSyncing ? 'animate-spin' : ''}`} />
                  <span>Sincronizar Ahora</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onGoogleSignOut()}
                  className="min-h-[48px] px-5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-semibold text-sm flex items-center gap-2"
                >
                  <LogOut className="w-4 h-4 text-rose-400" />
                  <span>Cerrar Sesión</span>
                </button>
              </>
            ) : (
              onOpenTvQrAuth && (
                <button
                  type="button"
                  data-tv-autofocus="true"
                  onClick={onOpenTvQrAuth}
                  className="min-h-[50px] px-6 py-3 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-sm flex items-center gap-2.5"
                >
                  <QrCode className="w-5 h-5" />
                  <span>Vincular TV con Código QR</span>
                </button>
              )
            )}
          </div>
        </section>

        {/* Block 1B: Vinculación con Trakt.tv (Código TV trakt.tv/activate) */}
        {onPullFromTrakt && getTraktPushPayload && (
          <TraktConnectCard
            isTvMode
            onPullFromTrakt={onPullFromTrakt}
            getPushPayload={getTraktPushPayload}
          />
        )}

        {/* Block 2: Perfiles */}
        <section
          data-tv-row-section="true"
          className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-center gap-2.5 text-white">
            <Users className="w-5 h-5 text-amber-400" />
            <h3 className="font-display text-lg font-bold">Cambiar de Perfil</h3>
          </div>
          <div data-tv-row-group="true" className="flex flex-wrap items-center gap-3">
            {profiles.map(profile => {
              const isActive = profile.id === activeProfileId;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => onSwitchProfile(profile.id)}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl border text-sm font-bold flex items-center gap-2 ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 border-slate-700 text-slate-200'
                  }`}
                >
                  <User className="w-4 h-4" />
                  <span>{profile.name}</span>
                  {isActive && <span>✓</span>}
                </button>
              );
            })}
          </div>
        </section>

        {/* Block 3: Idioma y Subtítulos */}
        <section
          data-tv-row-section="true"
          className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-center gap-2.5 text-white">
            <Captions className="w-5 h-5 text-amber-400" />
            <h3 className="font-display text-lg font-bold">Idioma y Subtítulos</h3>
          </div>
          <div data-tv-row-group="true" className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleQuickToggleEsEn}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white font-semibold text-sm flex items-center gap-2"
            >
              <Globe className="w-4 h-4 text-amber-400" />
              <span>Idioma App: {uiPrefs.uiLanguage === 'es' ? 'Español' : 'English'}</span>
            </button>
            {(
              [
                { id: 'normal', label: 'Subtítulos: Normal' },
                { id: 'large', label: 'Subtítulos: Grande' },
                { id: 'tv', label: 'Subtítulos: TV Gigante' }
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectSubtitleFontSize(opt.id)}
                className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold ${
                  uiPrefs.subtitleFontSize === opt.id
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-slate-900 border-slate-700 text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="pt-3 border-t border-slate-800/80">
            <SubtitleStyleEditor
              value={uiPrefs.subtitleStyle}
              onChange={handleUpdateSubtitleStyle}
              isTvMode
            />
          </div>
        </section>

        {/* Block 4: 1-Tap Server Switch (No technical clutter) */}
        <section
          data-tv-row-section="true"
          className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-center gap-2.5 text-white">
            <Server className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="font-display text-lg font-bold">Servidor de Video</h3>
              <p className="text-xs text-slate-400">
                Servidor actual: <span className="font-mono text-amber-300">{activeDomain}</span>
              </p>
            </div>
          </div>
          <div data-tv-row-group="true" className="flex flex-wrap items-center gap-3">
            {mirrors.slice(0, 4).map(m => {
              const isCurrent = m.domain === activeDomain;
              return (
                <button
                  key={m.domain}
                  type="button"
                  onClick={() => void onSelectDomain(m.domain)}
                  className={`min-h-[48px] px-5 py-2.5 rounded-xl border text-sm font-mono font-bold ${
                    isCurrent
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 border-slate-700 text-slate-200'
                  }`}
                >
                  {m.domain} {isCurrent ? '✓' : ''}
                </button>
              );
            })}
          </div>
        </section>

        {/* Block 4B: Actualizador Automático APK desde GitHub Releases (solo visible dentro de APK v1.0.14+) */}
        <ApkAutoUpdateCard compact />

        {/* Block 5: Registro de Cambios (Progreso de Versiones) */}
        <section
          data-tv-row-section="true"
          className="bg-[#11141E] border border-slate-800 rounded-2xl p-5 flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-white">
              <History className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <h3 className="font-display text-lg font-bold">Registro de Cambios</h3>
                <p className="text-xs text-slate-400">
                  Selecciona una versión para revisar las mejoras incorporadas en La App.
                </p>
              </div>
            </div>
          </div>

          <div data-tv-row-group="true" className="flex flex-wrap items-center gap-2.5">
            {APP_CHANGELOG.map(entry => {
              const isSelected = expandedChangelogVersion === entry.version;
              return (
                <button
                  key={entry.version}
                  type="button"
                  onClick={() => setExpandedChangelogVersion(entry.version)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-mono font-bold transition-colors ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 border-slate-700 text-slate-200'
                  }`}
                >
                  v{entry.version}{' '}
                  {entry.channel === 'web'
                    ? '(Web)'
                    : `(APK #${entry.versionCode})`}
                  {entry.isCurrent ? ' · Actual' : ''}
                </button>
              );
            })}
          </div>

          {(() => {
            const activeEntry =
              APP_CHANGELOG.find(e => e.version === expandedChangelogVersion) || APP_CHANGELOG[0];
            if (!activeEntry) return null;
            const isWebUpdate = activeEntry.channel === 'web';
            return (
              <div className="rounded-xl bg-slate-950/80 border border-slate-800/90 p-4 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display text-base font-bold text-white">
                      v{activeEntry.version} — {activeEntry.title}
                    </p>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border ${
                        isWebUpdate
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {isWebUpdate ? 'Actualización Web · Sin recompilar APK' : 'APK Nativa'}
                    </span>
                  </div>
                  <span className="text-xs font-mono text-amber-300">
                    {isWebUpdate
                      ? `Base APK #${activeEntry.versionCode} · ${activeEntry.date}`
                      : `Código ${activeEntry.versionCode} · ${activeEntry.date}`}
                  </span>
                </div>
                <ul className="space-y-1.5 text-sm text-slate-300 leading-relaxed list-disc pl-5">
                  {activeEntry.highlights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            );
          })()}
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-7">
      {/* Header & Clean Segmented Sub-Tab Navigation */}
      <div className="flex flex-col gap-5 pb-5 border-b border-slate-800/80">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {t.pageTitle}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
            {t.pageSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          {SUB_TABS.map(tab => {
            const Icon = tab.icon;
            const isActive = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                  isActive
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-[#11141E] hover:bg-slate-900 text-slate-300 border border-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* SUB-TAB 1: GENERAL, UI TRANSLATION, SUBTITLES & TV MODE */}
      {subTab === 'general' && (
        <div className="flex flex-col gap-8">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-slate-900/75 border border-slate-800/90 text-xs">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl bg-slate-950/90 border border-slate-800">
                <img
                  src="/pwa-512x512-original.png"
                  alt="Icono original de La App"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover opacity-85"
                />
                <span className="text-[11px] font-mono text-slate-500">→</span>
                <img
                  src="/pwa-192x192.png"
                  alt="Icono actual de La App"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover border border-amber-500/40"
                />
              </div>
              <div>
                <p className="text-slate-200 font-semibold">La App · Origen → Actual</p>
                <p className="text-[11px] text-slate-400">Evolución del emblema y versión instalada</p>
              </div>
            </div>
            <span className="font-mono font-bold text-amber-400">{versionSummary}</span>
          </div>

          {/* 1. Translate User Interface */}
          <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2.5 text-white">
                  <Languages className="w-5 h-5 text-amber-400 shrink-0" />
                  <h3 className="font-display text-lg font-bold">{t.uiLangTitle}</h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                  {t.uiLangDesc}
                </p>
              </div>

              <button
                type="button"
                onClick={handleQuickToggleEsEn}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
              >
                <Globe className="w-4 h-4" />
                <span>{t.quickTranslateBtn}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {UI_LANGUAGE_OPTIONS.map(opt => {
                const isSelected = uiPrefs.uiLanguage === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => handleSelectUiLanguage(opt.code)}
                    className={`min-h-[56px] px-4 py-3 rounded-xl border text-left flex items-center justify-between transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 text-white'
                        : 'bg-slate-950/70 hover:bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div>
                      <p className="text-sm font-semibold">{opt.nativeLabel}</p>
                      <p className="text-xs text-slate-400 font-mono uppercase">{opt.code}</p>
                    </div>
                    {isSelected && <Check className="w-5 h-5 text-amber-400 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Default Subtitle Language & External Subtitle Size */}
          <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-5">
            <div>
              <div className="flex items-center gap-2.5 text-white">
                <Captions className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="font-display text-lg font-bold">{t.subTitle}</h3>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
                {t.subDesc}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {SUBTITLE_LANGUAGE_PRESETS.map(preset => {
                const isSelected = uiPrefs.subtitleLanguage === preset.language;
                return (
                  <button
                    key={preset.language}
                    type="button"
                    onClick={() => handleSelectSubtitlePreset(preset.language, preset.dsLang)}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400 text-white'
                        : 'bg-slate-950/70 hover:bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="text-xs sm:text-sm font-medium truncate">
                      {preset.language}
                    </span>
                    <span className="text-[11px] font-mono text-amber-400 shrink-0">
                      {preset.shortCode}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* External Subtitle Font Size */}
            <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs sm:text-sm font-medium text-slate-200">
                {t.subSizeLabel}
              </span>
              <div className="flex items-center gap-1.5 p-1 bg-slate-950 border border-slate-800 rounded-xl w-fit">
                {(
                  [
                    { id: 'normal', label: t.subSizeNormal },
                    { id: 'large', label: t.subSizeLarge },
                    { id: 'tv', label: t.subSizeTv }
                  ] as const
                ).map(sizeOpt => (
                  <button
                    key={sizeOpt.id}
                    type="button"
                    onClick={() => handleSelectSubtitleFontSize(sizeOpt.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      uiPrefs.subtitleFontSize === sizeOpt.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {sizeOpt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Full Visual Subtitle Appearance Editor (Web, Android Mobile & Fire TV) */}
            <div className="pt-4 border-t border-slate-800/80">
              <SubtitleStyleEditor
                value={uiPrefs.subtitleStyle}
                onChange={handleUpdateSubtitleStyle}
              />
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">{t.subHonestNote}</p>
          </section>

          {/* 3. Fire Stick TV Mode & Install PWA */}
          <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="max-w-xl">
              <div className="flex items-center gap-2.5 text-white">
                <Tv className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="font-display text-lg font-bold">{t.tvSectionTitle}</h3>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                {t.tvSectionDesc}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onToggleTvMode}
                className={`min-h-[44px] px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                  isTvMode
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100'
                }`}
              >
                <Tv className="w-4 h-4" />
                <span>{isTvMode ? t.tvModeToggleOn : t.tvModeToggleOff}</span>
              </button>
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setSubTab('app')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 font-semibold text-xs sm:text-sm flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Smartphone className="w-4 h-4" />
                <span>Instalar APK / Fire Stick</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 1B: LOCAL PROFILES & PIN LOCK (FIRE STICK / SHARED TV) */}
      {subTab === 'profiles' && (
        <div className="flex flex-col gap-6">
          <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-white">
                  <Users className="w-5 h-5 text-amber-400" />
                  <h3 className="font-display text-lg font-bold">
                    Perfiles Locales y Bloqueo con PIN
                  </h3>
                </div>
                <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl leading-relaxed">
                  Ideal para la TV de la sala o Fire Stick compartido: cada perfil guarda sus propias listas, progreso de «Continuar Viendo» y capítulos vistos, con opción de PIN de 4 dígitos y filtro infantil.
                </p>
              </div>

              {profiles.find(p => p.id === activeProfileId)?.pinHash && (
                <button
                  type="button"
                  onClick={onLockCurrentProfile}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Lock className="w-4 h-4" />
                  <span>Bloquear Pantalla Ahora</span>
                </button>
              )}
            </div>

            {profileFeedback && (
              <p className="text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5">
                {profileFeedback}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profiles.map(profile => {
                const isActive = profile.id === activeProfileId;
                const style =
                  PROFILE_AVATAR_STYLES[profile.avatarColor] || PROFILE_AVATAR_STYLES.amber;
                const isEditingPin = editingPinProfileId === profile.id;

                return (
                  <div
                    key={profile.id}
                    className={`p-4 rounded-2xl border flex flex-col gap-3.5 transition-colors ${
                      isActive
                        ? 'bg-amber-500/10 border-amber-400/70'
                        : 'bg-slate-950/75 border-slate-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-12 h-12 rounded-xl ${style.bg} ${style.text} flex items-center justify-center shrink-0`}
                        >
                          <User className="w-6 h-6" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-display text-base font-bold text-white truncate">
                              {profile.name}
                            </p>
                            {isActive && (
                              <span className="text-[11px] font-mono font-semibold text-amber-400">
                                · Activo
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-400 mt-0.5">
                            <span>{profile.pinHash ? 'PIN activo' : 'Sin PIN'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{profile.isKidsMode ? 'Modo Infantil' : 'Catálogo Completo'}</span>
                          </div>
                        </div>
                      </div>

                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => onSwitchProfile(profile.id)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs whitespace-nowrap shrink-0"
                        >
                          Cambiar
                        </button>
                      )}
                    </div>

                    {isEditingPin ? (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={pinDraft}
                          onChange={e => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                          placeholder="PIN (4 dígitos)"
                          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white font-mono tracking-widest"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveEditedPin(profile.id)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPinProfileId(null);
                            setPinDraft('');
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-900 text-slate-300 text-xs"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-800/80">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPinProfileId(profile.id);
                            setPinDraft('');
                          }}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-200 flex items-center gap-1.5"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                          <span>{profile.pinHash ? 'Cambiar PIN' : 'Poner PIN'}</span>
                        </button>

                        {profile.pinHash && (
                          <button
                            type="button"
                            onClick={() => void onUpdateProfilePin(profile.id, null)}
                            className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-400 hover:text-white"
                          >
                            Quitar PIN
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onToggleProfileKidsMode(profile.id)}
                          className={`min-h-[36px] px-3 py-1 rounded-lg border text-xs flex items-center gap-1.5 ${
                            profile.isKidsMode
                              ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-200'
                              : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-slate-300'
                          }`}
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>{profile.isKidsMode ? 'Filtro Infantil: Sí' : 'Filtro Infantil: No'}</span>
                        </button>

                        {profiles.length > 1 && profile.id !== 'profile-main' && (
                          <button
                            type="button"
                            onClick={() => onDeleteProfile(profile.id)}
                            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-rose-950/70 border border-slate-800 text-xs text-slate-400 hover:text-rose-200 flex items-center gap-1 ml-auto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Create New Local Profile Form */}
          <form
            onSubmit={handleCreateProfileSubmit}
            className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-4"
          >
            <div className="flex items-center gap-2 text-white">
              <Plus className="w-5 h-5 text-amber-400" />
              <h3 className="font-display text-base font-bold">Añadir Nuevo Perfil</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="new-profile-name" className="text-xs font-medium text-slate-300">
                  Nombre del Perfil
                </label>
                <input
                  id="new-profile-name"
                  type="text"
                  value={newProfileName}
                  onChange={e => setNewProfileName(e.target.value)}
                  placeholder="Ej. Sala / Niños / Invitado"
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="new-profile-pin" className="text-xs font-medium text-slate-300">
                  PIN de 4 dígitos (Opcional)
                </label>
                <input
                  id="new-profile-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newProfilePin}
                  onChange={e => setNewProfilePin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Ej. 2468"
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white font-mono tracking-widest"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-medium text-slate-300">Color y Filtro</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {(
                    Object.keys(PROFILE_AVATAR_STYLES) as Array<LocalUserProfile['avatarColor']>
                  ).map(colorKey => (
                    <button
                      key={colorKey}
                      type="button"
                      onClick={() => setNewProfileColor(colorKey)}
                      aria-label={PROFILE_AVATAR_STYLES[colorKey].label}
                      className={`w-8 h-8 rounded-full ${PROFILE_AVATAR_STYLES[colorKey].bg} ${
                        newProfileColor === colorKey ? 'ring-2 ring-white ring-offset-2 ring-offset-[#11141E]' : ''
                      }`}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => setNewProfileKids(prev => !prev)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-semibold ${
                      newProfileKids
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                        : 'bg-slate-950 border-slate-800 text-slate-300'
                    }`}
                  >
                    {newProfileKids ? 'Infantil: Sí' : 'Infantil: No'}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Crear Perfil</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SUB-TAB 2: ZERO-KNOWLEDGE E2EE MULTI-DEVICE SYNC */}
      {subTab === 'sync' && (
        <DeviceSyncView
          account={account}
          currentDeviceName={currentDeviceName}
          currentPlatform={currentPlatform}
          isTvMode={isTvMode}
          cloudUser={cloudUser}
          isAuthReady={isAuthReady}
          isCloudSyncing={isCloudSyncing}
          lastCloudSyncAt={lastCloudSyncAt}
          customSagasCount={customSagasCount}
          profilesCount={profiles.length}
          cloudError={cloudError}
          onGoogleSignIn={onGoogleSignIn}
          onGoogleSignOut={onGoogleSignOut}
          onForceFirebaseSync={onForceFirebaseSync}
          onOpenTvQrAuth={onOpenTvQrAuth}
          isE2eeUnlocked={isE2eeUnlocked}
          e2eeVersion={e2eeVersion}
          lastE2eeSyncAt={lastE2eeSyncAt}
          syncedSportsCount={syncedSportsCount}
          syncedAnimeDomain={syncedAnimeDomain}
          onToggleTvMode={onToggleTvMode}
          onChangeDeviceProfile={onChangeDeviceProfile}
          onUnlockOrPairE2ee={onUnlockOrPairE2ee}
          onLockE2eeSession={onLockE2eeSession}
          onForceCloudSync={onForceCloudSync}
          onImportBackupJson={onImportBackupJson}
          onPullFromTrakt={onPullFromTrakt}
          getTraktPushPayload={getTraktPushPayload}
        />
      )}

      {/* SUB-TAB 2B: MOBILE PWA & ANDROID / FIRE TV STICK APK PACKAGING */}
      {subTab === 'app' && (
        <div className="flex flex-col gap-6">
          <ApkAutoUpdateCard />
          <AppPackagingView />
        </div>
      )}

      {/* SUB-TAB 3: EL SITIO DOMAINS, ANTI-AD & BACKUP SOURCES */}
      {subTab === 'domains' && (
        <div className="flex flex-col gap-7">
          <DomainManagerView
            mirrors={mirrors}
            activeDomain={activeDomain}
            autoUpdateEnabled={autoUpdateEnabled}
            lastGlobalProbeAt={lastGlobalProbeAt}
            adShieldLevel={adShieldLevel}
            onSelectDomain={onSelectDomain}
            onToggleAutoUpdate={onToggleAutoUpdate}
            onProbeAllDomains={onProbeAllDomains}
            onAddCustomDomain={onAddCustomDomain}
            onChangeAdShield={onChangeAdShield}
          />

          {/* Anime External Backup Domain Manager */}
          <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-4">
            <div>
              <h3 className="font-display text-lg font-bold text-white">{t.animeBackupTitle}</h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.animeBackupDesc}</p>
            </div>
            <form
              onSubmit={handleSaveAnimeDomain}
              className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 max-w-2xl"
            >
              <input
                type="text"
                value={animeDomainDraft}
                onChange={e => setAnimeDomainDraft(e.target.value)}
                placeholder="https://animeav1.com"
                className="flex-1 min-h-[44px] px-4 py-2 bg-slate-950 border border-slate-800 rounded-xl text-xs sm:text-sm text-white font-mono"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                <span>{animeDomainSaved ? t.savedFeedback : t.saveDomain}</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {/* SUB-TAB 3B: VERSION CHANGELOG / HISTORIAL DE CAMBIOS */}
      {subTab === 'changelog' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 rounded-2xl bg-[#11141E] border border-slate-800/90">
            <div className="flex items-center gap-3">
              <History className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  Registro de Cambios de La App
                </h3>
                <p className="text-xs sm:text-sm text-slate-400">
                  Historial completo de avances, correcciones y nuevas funciones por versión.
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 font-mono text-xs font-bold">
              {versionSummary}
            </span>
          </div>

          <div className="flex flex-col gap-4">
            {APP_CHANGELOG.map(entry => (
              <section
                key={entry.version}
                className={`rounded-2xl border p-5 sm:p-6 flex flex-col gap-3.5 ${
                  entry.isCurrent
                    ? 'bg-[#11141E] border-amber-500/50'
                    : 'bg-[#11141E]/85 border-slate-800/90'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`px-2.5 py-1 rounded-lg font-mono text-xs font-bold ${
                        entry.isCurrent
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-900 text-slate-200 border border-slate-700'
                      }`}
                    >
                      v{entry.version}
                      {entry.channel === 'web'
                        ? ` (Web · APK #${entry.versionCode})`
                        : ` (código ${entry.versionCode})`}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border ${
                        entry.channel === 'web'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      {entry.channel === 'web' ? 'Web · Solo Publicar' : 'APK Nativa'}
                    </span>
                    <h4 className="font-display text-base sm:text-lg font-bold text-white">
                      {entry.title}
                    </h4>
                  </div>
                  <span className="text-xs font-mono text-slate-400">{entry.date}</span>
                </div>

                <ul className="space-y-2 text-xs sm:text-sm text-slate-300 leading-relaxed list-disc pl-5">
                  {entry.highlights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: LOCAL DATA MANAGEMENT & LEGAL DISCLAIMER */}
      {subTab === 'data' && (
        <div className="flex flex-col gap-6">
          <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col gap-5">
            <div>
              <h3 className="font-display text-lg font-bold text-white">{t.dataTitle}</h3>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.dataDesc}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!confirmClearHistory ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(true)}
                  disabled={watchProgressCount === 0}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 border border-slate-700 text-rose-300 font-semibold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-rose-400"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>
                    {t.clearProgressBtn} ({watchProgressCount})
                  </span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearWatchProgress();
                      setConfirmClearHistory(false);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t.clearProgressConfirm}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearHistory(false)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-xs sm:text-sm font-semibold"
                  >
                    {t.cancel}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => onUpdateUiPrefs(DEFAULT_UI_PREFERENCES)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400"
              >
                <RotateCcw className="w-4 h-4 text-amber-400" />
                <span>{t.resetPrefsBtn}</span>
              </button>
            </div>
          </section>

          <section className="bg-[#11141E] border border-slate-800/90 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-white">
                <Scale className="w-5 h-5 text-amber-400 shrink-0" />
                <h3 className="font-display text-lg font-bold">{t.legalBtn}</h3>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">{t.legalDesc}</p>
            </div>

            <button
              type="button"
              onClick={onOpenLegalModal}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white"
            >
              {t.legalBtn}
            </button>
          </section>
        </div>
      )}
    </div>
  );
};
