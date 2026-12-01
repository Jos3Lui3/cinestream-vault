import { useEffect } from 'react';

interface UseTvDpadNavigationOptions {
  enabled?: boolean;
  onBack?: () => boolean;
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
    const score = primary + secondary * 2.4;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

/**
 * Global Fire Stick / Android TV / Keyboard D-Pad spatial navigation across all tabs & modals.
 * Respects text inputs and lets specialized grids (like AnimeHubView's data-tv-row/col) handle themselves.
 */
export function useTvDpadNavigation({ enabled = true, onBack }: UseTvDpadNavigationOptions): void {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;

      // Fire Stick Remote Back / BrowserBack / Backspace outside inputs
      if (e.key === 'Backspace' || e.key === 'BrowserBack' || e.key === 'GoBack') {
        if (isTypingElement(activeEl)) return;
        if (onBack && onBack()) {
          e.preventDefault();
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

      if (!activeEl || !scopeRoot.contains(activeEl) || activeEl === document.body) {
        e.preventDefault();
        focusables[0].focus({ preventScroll: false });
        focusables[0].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
        return;
      }

      const nextTarget = findSpatialNext(activeEl, focusables, e.key);
      if (nextTarget) {
        e.preventDefault();
        nextTarget.focus({ preventScroll: false });
        nextTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, onBack]);
}
