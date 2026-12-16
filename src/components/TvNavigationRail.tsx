import React from 'react';
import {
  Bookmark,
  Compass,
  Dices,
  Flame,
  Layers,
  QrCode,
  Search,
  Settings,
  Sparkles,
  Trophy,
  Tv,
  User
} from 'lucide-react';
import { CloudUserSummary } from './DeviceSyncView';
import { usePWAInstall, WEB_APP_VERSION } from '../hooks/usePWAInstall';

export type TvNavSection =
  | 'explore'
  | 'search'
  | 'trending'
  | 'anime'
  | 'sports'
  | 'lists'
  | 'sagas'
  | 'settings';

interface TvNavigationRailProps {
  activeSection: TvNavSection;
  activeProfileName: string;
  cloudUser: CloudUserSummary | null;
  onSelectSection: (section: TvNavSection) => void;
  onOpenRoulette?: () => void;
  onOpenQrLink: () => void;
  onExitTvMode?: () => void;
  showExitTvModeButton?: boolean;
}

export const TvNavigationRail: React.FC<TvNavigationRailProps> = ({
  activeSection,
  activeProfileName,
  cloudUser,
  onSelectSection,
  onOpenRoulette,
  onOpenQrLink,
  onExitTvMode,
  showExitTvModeButton = false
}) => {
  const { isNativeAndroid, nativeVersion, nativeVersionCode } = usePWAInstall();
  const versionLabel = isNativeAndroid && nativeVersion
    ? `APK v${nativeVersion}${nativeVersionCode ? ` · #${nativeVersionCode}` : ''}`
    : `Web v${WEB_APP_VERSION}`;

  const navItems: Array<{
    id: TvNavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'explore', label: 'Inicio', icon: Compass },
    { id: 'search', label: 'Buscar IMDb', icon: Search },
    { id: 'trending', label: 'IMDb Top', icon: Flame },
    { id: 'anime', label: 'Anime', icon: Sparkles },
    { id: 'sports', label: 'Deportes', icon: Trophy },
    { id: 'lists', label: 'Mis Listas', icon: Bookmark },
    { id: 'sagas', label: 'Sagas', icon: Layers },
    { id: 'settings', label: 'Ajustes', icon: Settings }
  ];

  return (
    <aside
      data-tv-rail="true"
      aria-label="Menú Principal de TV"
      className="fixed left-0 top-0 bottom-0 z-40 w-[216px] bg-[#0A0C13]/95 border-r border-white/10 px-3.5 py-6 flex flex-col justify-between gap-4 select-none"
    >
      {/* Top Brand + Profile */}
      <div className="flex flex-col gap-5">
        <div className="px-2.5 flex flex-col gap-1">
          <span className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
            CineStream Vault
          </span>
          <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
            <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{activeProfileName}</span>
          </div>
        </div>

        {/* Main Netflix / Prime-Style Vertical Rail Items */}
        <nav className="flex flex-col gap-1.5">
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tv-rail-active={isActive ? 'true' : undefined}
                onClick={() => onSelectSection(item.id)}
                className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-left text-sm font-semibold transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-slate-950' : 'text-amber-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
          {onOpenRoulette && (
            <button
              type="button"
              onClick={onOpenRoulette}
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center gap-3 text-left text-sm font-semibold text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-colors whitespace-nowrap mt-1"
            >
              <Dices className="w-5 h-5 shrink-0 text-amber-400" />
              <span className="truncate">¿Qué vemos hoy?</span>
            </button>
          )}
        </nav>
      </div>

      {/* Bottom Quick Action: QR Account Link (if not connected) + Optional Exit TV Mode */}
      <div className="flex flex-col gap-2 pt-3 border-t border-white/10">
        {!cloudUser ? (
          <button
            type="button"
            onClick={onOpenQrLink}
            className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <QrCode className="w-4 h-4 shrink-0" />
            <span className="truncate">Vincular con QR</span>
          </button>
        ) : (
          <div className="px-2.5 py-1 text-[11px] text-emerald-400 truncate">
            Nube · {cloudUser.email || cloudUser.displayName || 'Conectada'}
          </div>
        )}

        {showExitTvModeButton && onExitTvMode && (
          <button
            type="button"
            onClick={onExitTvMode}
            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Tv className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">Salir Modo TV</span>
          </button>
        )}

        <div className="px-2 pt-1 flex flex-col gap-0.5">
          <p className="text-[11px] font-mono font-bold text-amber-400/90 tracking-tight">
            {versionLabel}
          </p>
          <p className="text-[10px] text-slate-500 leading-snug">
            Atrás: volver al menú · ≡: opciones
          </p>
        </div>
      </div>
    </aside>
  );
};
