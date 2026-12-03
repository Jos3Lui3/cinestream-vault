import { useEffect, useRef } from 'react';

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

function isTvModeActive(): boolean {
  return Boolean(document.querySelector('[data-tv-mode="true"]'));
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

function isElementFocusableVisible(el: HTMLElement): boolean {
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
}

function getVisibleFocusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isElementFocusableVisible
  );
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
    if (el === current || el.contains(current) || current.contains(el)) continue;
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

    const score = primary + secondary * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }

  return best;
}

function findHorizontalScroller(el: HTMLElement): HTMLElement | null {
  let parent: HTMLElement | null = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    if (parent.scrollWidth > parent.clientWidth + 8) {
      const overflowX = getComputedStyle(parent).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return parent;
      }
    }
    parent = parent.parentElement;
  }
  return null;
}

function centerHorizontallyInScroller(el: HTMLElement, scroller: HTMLElement): void {
  const scrollerRect = scroller.getBoundingClientRect();
  const elRect = el.getBoundingClientRect();
  const maxScroll = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
  const elOffsetInside = elRect.left - scrollerRect.left + scroller.scrollLeft;
  const targetLeft = Math.max(
    0,
    Math.min(maxScroll, Math.round(elOffsetInside - (scroller.clientWidth - elRect.width) / 2))
  );

  // Override CSS `scroll-smooth` synchronously so older Fire OS WebView never stalls at the right edge
  const prevBehavior = scroller.style.scrollBehavior;
  scroller.style.scrollBehavior = 'auto';
  scroller.scrollLeft = targetLeft;
  scroller.style.scrollBehavior = prevBehavior;
}

function focusElementCentered(el: HTMLElement, centerRowVertically: boolean): void {
  el.focus({ preventScroll: true });

  const hScroller = !el.closest('[data-tv-rail="true"]') ? findHorizontalScroller(el) : null;
  if (hScroller) {
    centerHorizontallyInScroller(el, hScroller);
  }

  if (!centerRowVertically && hScroller) {
    // Moving Left/Right inside a carousel: keep the vertical viewport rock-steady and let exact scrollLeft drive the strip
    return;
  }

  const rowSection = centerRowVertically
    ? el.closest<HTMLElement>('[data-tv-row-section="true"], [data-tv-row-group="true"]')
    : null;

  try {
    if (rowSection && !el.closest('[data-tv-rail="true"]')) {
      rowSection.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      if (hScroller) {
        centerHorizontallyInScroller(el, hScroller);
      }
    } else if (!hScroller) {
      el.scrollIntoView({
        block: centerRowVertically ? 'center' : 'nearest',
        inline: 'nearest',
        behavior: 'smooth'
      });
    }
  } catch {
    if (!hScroller) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }
}

function focusActiveRailButton(): boolean {
  const railEl = document.querySelector<HTMLElement>('[data-tv-rail="true"]');
  if (!railEl) return false;
  const activeRailBtn =
    railEl.querySelector<HTMLElement>('[data-tv-rail-active="true"]') ||
    railEl.querySelector<HTMLElement>('button:not([disabled])');
  if (!activeRailBtn) return false;
  focusElementCentered(activeRailBtn, false);
  return true;
}

/**
 * Global Fire Stick / Android TV / Keyboard D-Pad navigation engine:
 * - Strict row-by-row transitions on [data-tv-row-group="true"] (no erratic jumping or clipped titles)
 * - Instant Back-to-Menu: pressing Back inside a section jumps immediately to the Left Navigation Rail
 * - Restores focus cleanly when modals close
 */
export function useTvDpadNavigation({
  enabled = true,
  onBack,
  onMenu
}: UseTvDpadNavigationOptions): void {
  const lastContentFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const rememberFocus = (el: HTMLElement) => {
      if (
        !el.closest('[data-tv-rail="true"]') &&
        !el.closest('[role="dialog"]') &&
        !el.closest('[data-tv-modal="true"]')
      ) {
        lastContentFocusRef.current = el;
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target !== document.body) {
        rememberFocus(target);
      }
    };

    const dismissActiveInput = (el: HTMLElement) => {
      el.blur();
      try {
        window.CineStreamNative?.hideKeyboard?.();
      } catch {
        // Ignore bridge absence
      }
    };

    const performBack = (): boolean => {
      const scopeRoot = getActiveScopeRoot();
      const activeEl = document.activeElement as HTMLElement | null;
      const isModalOpen = scopeRoot !== document.body;

      // 0. If currently trapped inside a text input on Fire TV, pressing Back first leaves the text box cleanly
      if (isTvModeActive() && isTypingElement(activeEl) && activeEl) {
        dismissActiveInput(activeEl);
        const focusables = getVisibleFocusables(scopeRoot).filter(el => !isTypingElement(el));
        const nextBtn =
          focusables.find(el => el.dataset.tvAutofocus === 'true') ||
          focusables.find(el => !el.closest('[data-tv-rail="true"]')) ||
          focusables[0];
        if (nextBtn) {
          focusElementCentered(nextBtn, true);
          return true;
        }
      }

      // 1. If a modal/player/sheet is open, close it via onBack and restore focus to the last content card
      if (isModalOpen) {
        const closed = Boolean(onBack && onBack());
        if (closed) {
          requestAnimationFrame(() => {
            const prev = lastContentFocusRef.current;
            if (prev && document.body.contains(prev) && isElementFocusableVisible(prev)) {
              focusElementCentered(prev, true);
            }
          });
        }
        return closed;
      }

      // 2. If inside a sub-view (Category "Ver todo" or Sagas), let Back return to Home first
      const hasSubView = Boolean(document.querySelector('[data-tv-subview="true"]'));
      if (hasSubView) {
        return Boolean(onBack && onBack());
      }

      // 3. Netflix / Prime Video pattern on Fire TV:
      //    If browsing inside Content, pressing Back ONCE jumps straight to the Left Menu Rail!
      if (isTvModeActive() && (!activeEl || !activeEl.closest('[data-tv-rail="true"]'))) {
        if (focusActiveRailButton()) {
          return true;
        }
      }

      // 4. Already in the Left Menu Rail (or mobile/web): delegate to onBack (returns to Inicio or exits)
      return Boolean(onBack && onBack());
    };

    const handleNativeBack = () => {
      if (performBack()) {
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

      if (
        e.key === 'Escape' ||
        e.key === 'Backspace' ||
        e.key === 'BrowserBack' ||
        e.key === 'GoBack'
      ) {
        if (isTypingElement(activeEl) && e.key === 'Backspace') return;
        if (performBack()) {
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

      if (activeEl?.closest('[data-lightbox-active="true"]')) return;

      // Allow Fire TV D-pad to ESCAPE text boxes effortlessly!
      // ArrowUp / ArrowDown ALWAYS exit the text box to browse results/cards above or below;
      // ArrowLeft at start of text (or empty) and ArrowRight at end of text (or empty) also escape cleanly.
      let exitedTypingElement = false;
      if (isTypingElement(activeEl) && activeEl) {
        const isInputOrTextarea =
          activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA';
        const inputEl = isInputOrTextarea
          ? (activeEl as HTMLInputElement | HTMLTextAreaElement)
          : null;
        const valLen = inputEl?.value?.length ?? 0;
        const caretStart = inputEl?.selectionStart ?? 0;
        const caretEnd = inputEl?.selectionEnd ?? valLen;

        const shouldEscapeInput =
          e.key === 'ArrowDown' ||
          e.key === 'ArrowUp' ||
          !isInputOrTextarea ||
          (e.key === 'ArrowLeft' && (valLen === 0 || (caretStart === 0 && caretEnd === 0))) ||
          (e.key === 'ArrowRight' && (valLen === 0 || (caretStart === valLen && caretEnd === valLen)));

        if (!shouldEscapeInput) {
          return;
        }
        dismissActiveInput(activeEl);
        exitedTypingElement = true;
      }

      const scopeRoot = getActiveScopeRoot();
      const focusables = getVisibleFocusables(scopeRoot);
      if (focusables.length === 0) return;

      // Recover focus if lost, on body, outside active modal scope, or trapped on an iframe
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
        focusElementCentered(preferred, true);
        return;
      }

      // If we just escaped a text input with ArrowUp/ArrowDown/ArrowLeft/ArrowRight,
      // jump spatially from the input's visual coordinates directly to the nearest button/card!
      if (exitedTypingElement) {
        const nonInputCandidates =
          scopeRoot === document.body
            ? focusables.filter(el => el !== activeEl && !el.closest('[data-tv-rail="true"]'))
            : focusables.filter(el => el !== activeEl);
        const nextFromInput = findSpatialNext(activeEl, nonInputCandidates, e.key);
        if (nextFromInput) {
          e.preventDefault();
          focusElementCentered(nextFromInput, e.key === 'ArrowUp' || e.key === 'ArrowDown');
          return;
        }
        if (e.key === 'ArrowLeft' && scopeRoot === document.body && focusActiveRailButton()) {
          e.preventDefault();
          return;
        }
        if (e.key === 'ArrowDown' && nonInputCandidates.length > 0) {
          const inputBottom = activeEl.getBoundingClientRect().bottom;
          const below = nonInputCandidates.find(
            el => el.getBoundingClientRect().top >= inputBottom - 8
          );
          if (below) {
            e.preventDefault();
            focusElementCentered(below, true);
            return;
          }
        }
        e.preventDefault();
        return;
      }

      const isInRail = Boolean(activeEl.closest('[data-tv-rail="true"]'));

      // Rail -> Content on ArrowRight (returns to remembered item or first content item)
      if (isInRail && e.key === 'ArrowRight') {
        const contentItems = focusables.filter(el => !el.closest('[data-tv-rail="true"]'));
        if (contentItems.length > 0) {
          e.preventDefault();
          const remembered = lastContentFocusRef.current;
          const preferred =
            (remembered && contentItems.includes(remembered) ? remembered : null) ||
            contentItems.find(el => el.dataset.tvAutofocus === 'true') ||
            contentItems[0];
          focusElementCentered(preferred, true);
          return;
        }
      }

      // Vertical navigation strictly inside Left Rail
      if (isInRail && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const railItems = focusables.filter(el => Boolean(el.closest('[data-tv-rail="true"]')));
        const curIdx = railItems.indexOf(activeEl);
        const nextIdx = e.key === 'ArrowDown' ? curIdx + 1 : curIdx - 1;
        if (nextIdx >= 0 && nextIdx < railItems.length) {
          e.preventDefault();
          focusElementCentered(railItems[nextIdx], false);
        }
        return;
      }

      // STRICT ROW-GROUP NAVIGATION (Netflix / Prime Video feel)
      const currentRowGroup = activeEl.closest<HTMLElement>('[data-tv-row-group="true"]');
      if (currentRowGroup) {
        const rowItems = getVisibleFocusables(currentRowGroup);
        const curIdx = rowItems.indexOf(activeEl);

        if (e.key === 'ArrowRight') {
          if (curIdx >= 0 && curIdx + 1 < rowItems.length) {
            e.preventDefault();
            focusElementCentered(rowItems[curIdx + 1], false);
          }
          return;
        }

        if (e.key === 'ArrowLeft') {
          if (curIdx > 0) {
            e.preventDefault();
            focusElementCentered(rowItems[curIdx - 1], false);
            return;
          }
          // At card #1 of a row -> jump cleanly into Left Menu Rail
          if (scopeRoot === document.body && focusActiveRailButton()) {
            e.preventDefault();
          }
          return;
        }

        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const allRowGroups = Array.from(
            scopeRoot.querySelectorAll<HTMLElement>('[data-tv-row-group="true"]')
          ).filter(group => {
            if (group.closest('[data-tv-rail="true"]')) return false;
            return getVisibleFocusables(group).length > 0;
          });

          const groupIdx = allRowGroups.indexOf(currentRowGroup);
          const targetGroupIdx = e.key === 'ArrowDown' ? groupIdx + 1 : groupIdx - 1;

          // Check whether there is a closer non-row-group element (like a CSS grid of cards or Cargar más button)
          // strictly between the current row group and the next row group (or after the last row group).
          const curGroupRect = currentRowGroup.getBoundingClientRect();
          const outsideCandidates = focusables.filter(
            el =>
              !currentRowGroup.contains(el) &&
              (scopeRoot !== document.body || !el.closest('[data-tv-rail="true"]'))
          );
          const spatialBetweenOrBeyond = findSpatialNext(activeEl, outsideCandidates, e.key);

          if (targetGroupIdx >= 0 && targetGroupIdx < allRowGroups.length) {
            const targetGroup = allRowGroups[targetGroupIdx];
            const targetGroupRect = targetGroup.getBoundingClientRect();

            // If a grid item sits strictly between currentRowGroup and targetGroup, jump to that grid item instead of skipping over it!
            if (spatialBetweenOrBeyond && !targetGroup.contains(spatialBetweenOrBeyond)) {
              const spRect = spatialBetweenOrBeyond.getBoundingClientRect();
              const isBetweenDown =
                e.key === 'ArrowDown' &&
                spRect.top >= curGroupRect.bottom - 12 &&
                spRect.bottom <= targetGroupRect.top + 12;
              const isBetweenUp =
                e.key === 'ArrowUp' &&
                spRect.bottom <= curGroupRect.top + 12 &&
                spRect.top >= targetGroupRect.bottom - 12;
              if (isBetweenDown || isBetweenUp) {
                e.preventDefault();
                focusElementCentered(spatialBetweenOrBeyond, true);
                return;
              }
            }

            const targetItems = getVisibleFocusables(targetGroup);
            if (targetItems.length > 0) {
              // Pick the card in the target row closest horizontally to current card (preferring visible cards)
              const curRect = activeEl.getBoundingClientRect();
              const curCx = curRect.left + curRect.width / 2;
              const viewportLeft = 200;
              const viewportRight = window.innerWidth - 20;

              const visibleInTarget = targetItems.filter(item => {
                const r = item.getBoundingClientRect();
                return r.right > viewportLeft && r.left < viewportRight;
              });
              const pool = visibleInTarget.length > 0 ? visibleInTarget : targetItems;

              let closest = pool[0];
              let minDx = Number.POSITIVE_INFINITY;
              for (const item of pool) {
                const r = item.getBoundingClientRect();
                const dist = Math.abs(r.left + r.width / 2 - curCx);
                if (dist < minDx) {
                  minDx = dist;
                  closest = item;
                }
              }

              e.preventDefault();
              focusElementCentered(closest, true);
              return;
            }
          }

          // No next/previous row-group: fall through to spatial navigation so grids/buttons below a filter bar are ALWAYS reachable!
          if (spatialBetweenOrBeyond) {
            e.preventDefault();
            focusElementCentered(spatialBetweenOrBeyond, true);
            return;
          }

          e.preventDefault();
          return;
        }
      }

      // Fallback spatial navigation for grids/dialogs without row groups
      const contentCandidates =
        scopeRoot === document.body
          ? focusables.filter(el => !el.closest('[data-tv-rail="true"]'))
          : focusables;

      const nextInContent = findSpatialNext(activeEl, contentCandidates, e.key);
      if (nextInContent) {
        e.preventDefault();
        focusElementCentered(nextInContent, e.key === 'ArrowUp' || e.key === 'ArrowDown');
        return;
      }

      // Left edge in grid views -> jump cleanly to Left Menu Rail
      if (!isInRail && e.key === 'ArrowLeft' && scopeRoot === document.body) {
        if (focusActiveRailButton()) {
          e.preventDefault();
        }
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('cinestream:tv-back', handleNativeBack);
    window.addEventListener('cinestream:tv-menu-key', handleNativeMenu);
    return () => {
      document.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('cinestream:tv-back', handleNativeBack);
      window.removeEventListener('cinestream:tv-menu-key', handleNativeMenu);
    };
  }, [enabled, onBack, onMenu]);
}
