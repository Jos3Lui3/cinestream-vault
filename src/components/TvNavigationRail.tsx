import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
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
  const versionLabel =
    isNativeAndroid && nativeVersion
      ? `APK v${nativeVersion}${nativeVersionCode ? ` · #${nativeVersionCode}` : ''}`
      : `Web v${WEB_APP_VERSION}`;

  const navRef = useRef<HTMLElement | null>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  const updateScrollHints = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    setCanScrollUp(nav.scrollTop > 6);
    setCanScrollDown(nav.scrollTop + nav.clientHeight < nav.scrollHeight - 6);
  }, []);

  useEffect(() => {
    updateScrollHints();
    const timer = window.setTimeout(updateScrollHints, 120);
    window.addEventListener('resize', updateScrollHints);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', updateScrollHints);
    };
  }, [updateScrollHints, cloudUser, showExitTvModeButton, Boolean(onOpenRoulette)]);

  const ensureNavItemVisible = useCallback(
    (target: EventTarget | null) => {
      const nav = navRef.current;
      if (!nav || !(target instanceof HTMLElement) || !nav.contains(target)) return;
      const navRect = nav.getBoundingClientRect();
      const elRect = target.getBoundingClientRect();
      const margin = 16;

      if (elRect.top < navRect.top + margin || elRect.bottom > navRect.bottom - margin) {
        const offsetInside = elRect.top - navRect.top + nav.scrollTop;
        const maxTop = Math.max(0, nav.scrollHeight - nav.clientHeight);
        const desiredTop = Math.max(
          0,
          Math.min(maxTop, Math.round(offsetInside - (nav.clientHeight - elRect.height) / 2))
        );
        nav.scrollTop = desiredTop;
        updateScrollHints();
      }
    },
    [updateScrollHints]
  );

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
      className="fixed left-0 top-0 bottom-0 z-40 w-[216px] bg-[#0A0C13]/95 border-r border-white/10 px-3.5 py-4 flex flex-col gap-3 select-none overflow-hidden"
    >
      {/* Top Brand + Profile (pinned) */}
      <div className="px-2 flex flex-col gap-0.5 shrink-0">
        <span className="font-display text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
          CineStream Vault
        </span>
        <div className="flex items-center gap-1.5 text-xs text-slate-400 truncate">
          <User className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">{activeProfileName}</span>
        </div>
      </div>

      {/* Scrollable Vertical Rail Items (automatically scrolls on Fire TV D-pad so bottom items like '¿Qué vemos hoy?' are always reachable & centered) */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        {canScrollUp && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-0 h-6 z-10 bg-gradient-to-b from-[#0A0C13] via-[#0A0C13]/85 to-transparent flex items-start justify-center"
          >
            <ChevronUp className="w-3.5 h-3.5 text-amber-400/80" />
          </div>
        )}

        <nav
          ref={navRef}
          onScroll={updateScrollHints}
          onFocus={e => ensureNavItemVisible(e.target)}
          className="flex-1 min-h-0 overflow-y-auto scrollbar-none flex flex-col gap-1.5 py-1.5 px-1 -mx-1"
        >
          {navItems.map(item => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tv-rail-active={isActive ? 'true' : undefined}
                onClick={() => onSelectSection(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-left text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 ${isActive ? 'text-slate-950' : 'text-amber-400'}`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          {onOpenRoulette && (
            <button
              type="button"
              onClick={onOpenRoulette}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl flex items-center gap-3 text-left text-sm font-semibold text-amber-300 bg-amber-500/12 hover:bg-amber-500/20 border border-amber-500/35 transition-colors whitespace-nowrap shrink-0 mt-0.5"
            >
              <Dices className="w-5 h-5 shrink-0 text-amber-400" />
              <span className="truncate">¿Qué vemos hoy?</span>
            </button>
          )}

          {!cloudUser && (
            <button
              type="button"
              onClick={onOpenQrLink}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-2.5 transition-colors whitespace-nowrap shrink-0 mt-1"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span className="truncate">Vincular con QR</span>
            </button>
          )}

          {showExitTvModeButton && onExitTvMode && (
            <button
              type="button"
              onClick={onExitTvMode}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Tv className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="truncate">Salir Modo TV</span>
            </button>
          )}
        </nav>

        {canScrollDown && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 right-0 h-7 z-10 bg-gradient-to-t from-[#0A0C13] via-[#0A0C13]/90 to-transparent flex items-end justify-center pb-0.5"
          >
            <ChevronDown className="w-3.5 h-3.5 text-amber-400/90" />
          </div>
        )}
      </div>

      {/* Compact Pinned Footer: Cloud status + Version + Remote Hint */}
      <div className="flex flex-col gap-1 pt-2.5 border-t border-white/10 shrink-0">
        {cloudUser && (
          <div className="px-2 text-[11px] text-emerald-400 truncate">
            Nube · {cloudUser.email || cloudUser.displayName || 'Conectada'}
          </div>
        )}

        <div className="px-2 flex flex-col gap-0.5">
          <p className="text-[11px] font-mono font-bold text-amber-400/90 tracking-tight">
            {versionLabel}
          </p>
          <p className="text-[10px] text-slate-500 leading-snug">
            Atrás: menú · ≡: opciones
          </p>
        </div>
      </div>
    </aside>
  );
};
