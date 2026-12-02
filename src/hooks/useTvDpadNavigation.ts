import { useEffect } from 'react';

interface UseTvDpadNavigationOptions {
  enabled?: boolean;
  onBack?: () => boolean;
  onMenu?: (focusedElement: HTMLElement | null) => boolean;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

function isTypingElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return false;
}

function getActiveScopeRoot(): HTMLElement {
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [data-tv-modal="true"]')
  ).filter(el => {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  if (dialogs.length > 0) {
    return dialogs[dialogs.length - 1];
  }
  return document.body;
}

function getVisibleFocusables(root: HTMLElement): HTMLElement[] {
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return nodes.filter(el => {
    if (el.tagName === 'IFRAME') return false;
    if (el.closest('[data-tv-skip-focus="true"]')) return false;
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) return false;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none' || style.pointerEvents === 'none') {
      return false;
    }
    return true;
  });
}

function findSpatialNext(
  current: HTMLElement,
  candidates: HTMLElement[],
  direction: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight'
): HTMLElement | null {
  const curRect = current.getBoundingClientRect();
  const curCx = curRect.left + curRect.width / 2;
  const curCy = curRect.top + curRect.height / 2;

  let best: HTMLElement | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const el of candidates) {
    if (el === current) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - curCx;
    const dy = cy - curCy;

    let primary = 0;
    let secondary = 0;

    if (direction === 'ArrowRight') {
      if (dx <= 6) continue;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowLeft') {
      if (dx >= -6) continue;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'ArrowDown') {
      if (dy <= 6) continue;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === 'ArrowUp') {
      if (dy >= -6) continue;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    // Strongly prefer elements aligned on the same row/column axis
    const score = primary + secondary * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

function focusElementSmooth(el: HTMLElement): void {
  el.focus({ preventScroll: false });
  try {
    el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  } catch {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}

/**
 * Global Fire Stick / Android TV / Keyboard D-Pad spatial navigation across all tabs, rail & modals.
 * Respects text inputs, handles Netflix-style Left Rail <-> Content Row transitions,
 * and listens to native Fire TV Back & Menu remote events.
 */
export function useTvDpadNavigation({
  enabled = true,
  onBack,
  onMenu
}: UseTvDpadNavigationOptions): void {
  useEffect(() => {
    if (!enabled) return;

    const handleNativeBack = () => {
      if (onBack && onBack()) {
        (window as Window & { __cinestreamBackHandled?: boolean }).__cinestreamBackHandled = true;
      }
    };

    const handleNativeMenu = () => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (onMenu) {
        onMenu(activeEl);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;

      // Fire Stick Remote Back / Escape / Backspace outside inputs
      if (
        e.key === 'Escape' ||
        e.key === 'Backspace' ||
        e.key === 'BrowserBack' ||
        e.key === 'GoBack'
      ) {
        if (isTypingElement(activeEl) && e.key === 'Backspace') return;
        if (onBack && onBack()) {
          e.preventDefault();
          (window as Window & { __cinestreamBackHandled?: boolean }).__cinestreamBackHandled = true;
        }
        return;
      }

      if (
        e.key !== 'ArrowUp' &&
        e.key !== 'ArrowDown' &&
        e.key !== 'ArrowLeft' &&
        e.key !== 'ArrowRight'
      ) {
        return;
      }

      // Let inputs/textareas/selects keep native arrow behavior
      if (isTypingElement(activeEl)) return;

      // Let AnimeHubView's dedicated row/col TV grid handle itself when focused inside it
      if (activeEl?.closest('[data-tv-row][data-tv-col]')) return;

      // Let lightbox viewers handle left/right photo switching
      if (activeEl?.closest('[data-lightbox-active="true"]')) return;

      const scopeRoot = getActiveScopeRoot();
      const focusables = getVisibleFocusables(scopeRoot);
      if (focusables.length === 0) return;

      // If focus is lost, on body, or trapped on an iframe, focus the preferred primary target
      if (
        !activeEl ||
        !scopeRoot.contains(activeEl) ||
        activeEl === document.body ||
        activeEl.tagName === 'IFRAME'
      ) {
        e.preventDefault();
        const preferred =
          focusables.find(el => el.dataset.tvAutofocus === 'true') ||
          focusables.find(el => !el.closest('[data-tv-rail="true"]')) ||
          focusables[0];
        focusElementSmooth(preferred);
        return;
      }

      const isInRail = Boolean(activeEl.closest('[data-tv-rail="true"]'));

      // Netflix-style Rail -> Content transition on ArrowRight
      if (isInRail && e.key === 'ArrowRight') {
        const contentItems = focusables.filter(el => !el.closest('[data-tv-rail="true"]'));
        if (contentItems.length > 0) {
          e.preventDefault();
          const preferred =
            contentItems.find(el => el.dataset.tvAutofocus === 'true') ||
            findSpatialNext(activeEl, contentItems, 'ArrowRight') ||
            contentItems[0];
          focusElementSmooth(preferred);
          return;
        }
      }

      // Stay vertically inside Rail on ArrowUp/ArrowDown
      if (isInRail && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const railItems = focusables.filter(el => Boolean(el.closest('[data-tv-rail="true"]')));
        const nextRail = findSpatialNext(activeEl, railItems, e.key);
        if (nextRail) {
          e.preventDefault();
          focusElementSmooth(nextRail);
        }
        return;
      }

      // Inside Content: try moving within Content first so horizontal rows feel crisp
      const contentCandidates =
        scopeRoot === document.body
          ? focusables.filter(el => !el.closest('[data-tv-rail="true"]'))
          : focusables;

      const nextInContent = findSpatialNext(activeEl, contentCandidates, e.key);
      if (nextInContent) {
        e.preventDefault();
        focusElementSmooth(nextInContent);
        return;
      }

      // Netflix-style Content Left Edge -> Jump smoothly back to Active Rail Item on ArrowLeft
      if (!isInRail && e.key === 'ArrowLeft' && scopeRoot === document.body) {
        const railEl = document.querySelector<HTMLElement>('[data-tv-rail="true"]');
        if (railEl) {
          const activeRailBtn =
            railEl.querySelector<HTMLElement>('[data-tv-rail-active="true"]') ||
            railEl.querySelector<HTMLElement>('button:not([disabled])');
          if (activeRailBtn) {
            e.preventDefault();
            focusElementSmooth(activeRailBtn);
            return;
          }
        }
      }

      // Fallback spatial check across all focusables in scope
      const fallbackNext = findSpatialNext(activeEl, focusables, e.key);
      if (fallbackNext) {
        e.preventDefault();
        focusElementSmooth(fallbackNext);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('cinestream:tv-back', handleNativeBack);
    window.addEventListener('cinestream:tv-menu-key', handleNativeMenu);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('cinestream:tv-back', handleNativeBack);
      window.removeEventListener('cinestream:tv-menu-key', handleNativeMenu);
    };
  }, [enabled, onBack, onMenu]);
}
