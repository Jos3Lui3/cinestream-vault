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

const TV_ACTIVE_CLASS = 'tv-dpad-active';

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

function syncTvActiveFocusClass(target: HTMLElement | null): void {
  const prevNodes = document.querySelectorAll<HTMLElement>(`.${TV_ACTIVE_CLASS}`);
  for (const node of prevNodes) {
    if (node !== target) {
      node.classList.remove(TV_ACTIVE_CLASS);
    }
  }
  if (target && isTvModeActive() && target !== document.body && target.tagName !== 'IFRAME') {
    target.classList.add(TV_ACTIVE_CLASS);
  }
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

/**
 * Spatial next-element search with vertical band fallback so wide elements (like collapsed Saga rows)
 * and off-center controls (like Anime's "Todos" button vs Search input) NEVER get stuck.
 */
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

  // For ArrowUp / ArrowDown, prefer the nearest vertical band (next row up/down) first
  // so a narrow button at the far left never skips a full-width row right below/above it!
  if (direction === 'ArrowDown' || direction === 'ArrowUp') {
    const verticalCandidates: Array<{ el: HTMLElement; rect: DOMRect; vGap: number; hDist: number }> = [];

    for (const el of candidates) {
      if (el === current || el.contains(current) || current.contains(el)) continue;
      const r = el.getBoundingClientRect();

      if (direction === 'ArrowDown') {
        // Must sit visually below the current element's center (and not on the same horizontal row)
        if (r.top < curRect.bottom - 10 && r.top + r.height / 2 <= curCy + 14) continue;
        const vGap = Math.max(0, r.top - curRect.bottom);
        // Horizontal distance to the nearest point inside [r.left, r.right] (0 if overlapping horizontally!)
        const hDist =
          curCx < r.left ? r.left - curCx : curCx > r.right ? curCx - r.right : 0;
        verticalCandidates.push({ el, rect: r, vGap, hDist });
      } else {
        if (r.bottom > curRect.top + 10 && r.top + r.height / 2 >= curCy - 14) continue;
        const vGap = Math.max(0, curRect.top - r.bottom);
        const hDist =
          curCx < r.left ? r.left - curCx : curCx > r.right ? curCx - r.right : 0;
        verticalCandidates.push({ el, rect: r, vGap, hDist });
      }
    }

    if (verticalCandidates.length === 0) return null;

    // Find the closest vertical row band (within 36px of the minimum vertical gap)
    let minVGap = Number.POSITIVE_INFINITY;
    for (const item of verticalCandidates) {
      if (item.vGap < minVGap) minVGap = item.vGap;
    }

    const nearestRowBand = verticalCandidates.filter(item => item.vGap <= minVGap + 36);
    let bestBandItem = nearestRowBand[0];
    let bestBandScore = Number.POSITIVE_INFINITY;
    for (const item of nearestRowBand) {
      const itemCx = item.rect.left + item.rect.width / 2;
      const centerDelta = Math.abs(itemCx - curCx);
      // Strongly prefer elements that horizontally overlap curCx, then closest center X
      const score = item.hDist * 3 + centerDelta * 0.5 + item.vGap;
      if (score < bestBandScore) {
        bestBandScore = score;
        bestBandItem = item;
      }
    }
    return bestBandItem.el;
  }

  // Horizontal spatial navigation (ArrowLeft / ArrowRight)
  for (const el of candidates) {
    if (el === current || el.contains(current) || current.contains(el)) continue;
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = cx - curCx;
    const dy = cy - curCy;

    // Require strong vertical overlap for Left/Right movement in grids so we stay on the same row
    const sameRowOverlap =
      Math.min(curRect.bottom, r.bottom) - Math.max(curRect.top, r.top) > 6;
    if (!sameRowOverlap && Math.abs(dy) > Math.max(curRect.height, r.height) * 0.65) {
      continue;
    }

    let primary = 0;
    if (direction === 'ArrowRight') {
      if (dx <= 6) continue;
      primary = dx;
    } else {
      if (dx >= -6) continue;
      primary = -dx;
    }

    const score = primary + Math.abs(dy) * 3;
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
    if (parent.scrollWidth > parent.clientWidth + 4) {
      const overflowX = getComputedStyle(parent).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll') {
        return parent;
      }
    }
    parent = parent.parentElement;
  }
  return null;
}

function findVerticalScroller(el: HTMLElement): HTMLElement | null {
  let parent: HTMLElement | null = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    if (parent.scrollHeight > parent.clientHeight + 4) {
      const overflowY = getComputedStyle(parent).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') {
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

  // Always mutate scrollLeft synchronously with scrollBehavior='auto' so Fire OS WebView NEVER freezes
  const prevBehavior = scroller.style.scrollBehavior;
  scroller.style.scrollBehavior = 'auto';
  scroller.scrollLeft = targetLeft;
  scroller.style.scrollBehavior = prevBehavior;
}

/**
 * Deterministic synchronous vertical scroll that works identically on Fire TV Stick WebView,
 * Android WebView, and Desktop without ever relying on flaky smooth scrollIntoView().
 */
function scrollVerticallyToReveal(el: HTMLElement, centerVertically: boolean): void {
  if (el.closest('[data-tv-rail="true"]')) {
    const railScroller = findVerticalScroller(el);
    if (railScroller) {
      const sRect = railScroller.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      if (eRect.top < sRect.top + 16 || eRect.bottom > sRect.bottom - 16) {
        const offsetInside = eRect.top - sRect.top + railScroller.scrollTop;
        const maxTop = Math.max(0, railScroller.scrollHeight - railScroller.clientHeight);
        const targetTop = Math.max(
          0,
          Math.min(maxTop, Math.round(offsetInside - (railScroller.clientHeight - eRect.height) / 2))
        );
        const prevBehavior = railScroller.style.scrollBehavior;
        railScroller.style.scrollBehavior = 'auto';
        railScroller.scrollTop = targetTop;
        railScroller.style.scrollBehavior = prevBehavior;
      }
    }
    return;
  }

  // Prefer scrolling the enclosing row section only if it fits cleanly inside the viewport;
  // otherwise scroll directly to the focused element itself so tall expanded sections (like Sagas)
  // never lock the camera at the top!
  const rowSection = centerVertically
    ? el.closest<HTMLElement>('[data-tv-row-section="true"]')
    : null;
  const targetEl =
    rowSection && rowSection.getBoundingClientRect().height < window.innerHeight * 0.72
      ? rowSection
      : el;

  const vScroller = findVerticalScroller(targetEl);
  if (vScroller) {
    const sRect = vScroller.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();
    const isComfortablyVisible =
      tRect.top >= sRect.top + 28 && tRect.bottom <= sRect.bottom - 28;
    if (!centerVertically && isComfortablyVisible) return;

    const maxTop = Math.max(0, vScroller.scrollHeight - vScroller.clientHeight);
    const offsetInside = tRect.top - sRect.top + vScroller.scrollTop;
    const desiredTop = Math.max(
      0,
      Math.min(maxTop, Math.round(offsetInside - (vScroller.clientHeight - tRect.height) / 2))
    );
    const prevBehavior = vScroller.style.scrollBehavior;
    vScroller.style.scrollBehavior = 'auto';
    vScroller.scrollTop = desiredTop;
    vScroller.style.scrollBehavior = prevBehavior;
    return;
  }

  // Main document window vertical scroll
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const tRect = targetEl.getBoundingClientRect();
  const isComfortablyVisible = tRect.top >= 48 && tRect.bottom <= vh - 48;
  if (!centerVertically && isComfortablyVisible) return;

  const currentScrollY =
    window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;
  const docHeight = Math.max(
    document.documentElement.scrollHeight,
    document.body.scrollHeight
  );
  const maxScrollY = Math.max(0, docHeight - vh);
  const elDocTop = tRect.top + currentScrollY;
  // Aim focused row slightly above dead center (~44% down the TV screen) so titles above remain readable
  const desiredY = Math.max(
    0,
    Math.min(maxScrollY, Math.round(elDocTop - Math.max(48, (vh - tRect.height) * 0.44)))
  );

  const prevHtmlBehavior = document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior = 'auto';
  window.scrollTo(0, desiredY);
  if (document.scrollingElement) {
    document.scrollingElement.scrollTop = desiredY;
  }
  document.documentElement.style.scrollBehavior = prevHtmlBehavior;
}

function focusElementCentered(el: HTMLElement, centerRowVertically: boolean): void {
  el.focus({ preventScroll: true });
  syncTvActiveFocusClass(el);

  const hScroller = !el.closest('[data-tv-rail="true"]') ? findHorizontalScroller(el) : null;
  if (hScroller) {
    centerHorizontallyInScroller(el, hScroller);
  }

  scrollVerticallyToReveal(el, centerRowVertically || !hScroller);

  // One-frame follow-up to guarantee visual alignment after any DOM/image layout adjustment
  window.requestAnimationFrame(() => {
    if (document.activeElement !== el) return;
    if (hScroller && document.body.contains(hScroller)) {
      centerHorizontallyInScroller(el, hScroller);
    }
    const r = el.getBoundingClientRect();
    const vh = window.innerHeight || 720;
    if (r.top < 24 || r.bottom > vh - 24) {
      scrollVerticallyToReveal(el, true);
    }
  });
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
 * - Deterministic synchronous horizontal + vertical viewport scrolling (never stalls on Fire OS WebView)
 * - Unmistakable inset+outer focus ring (.tv-dpad-active) that stays visible even inside overflow-hidden cards
 * - Strict row-by-row transitions on [data-tv-row-group="true"] with full vertical-band fallback for grids & accordions
 * - Instant Back-to-Menu: pressing Back inside a section focuses the SAME active section in the Left Navigation Rail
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
      syncTvActiveFocusClass(el);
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

      // 2. If inside a sub-view (Category "Ver todo"), let Back return to Home first
      const hasSubView = Boolean(document.querySelector('[data-tv-subview="true"]'));
      if (hasSubView) {
        return Boolean(onBack && onBack());
      }

      // 3. Netflix / Prime Video pattern on Fire TV:
      //    If browsing inside Content, pressing Back ONCE jumps straight to the SAME active section in the Left Menu Rail!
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
        activeEl.tagName === 'IFRAME' ||
        !isElementFocusableVisible(activeEl)
      ) {
        e.preventDefault();
        const preferred =
          focusables.find(el => el.dataset.tvAutofocus === 'true') ||
          focusables.find(el => !el.closest('[data-tv-rail="true"]')) ||
          focusables[0];
        focusElementCentered(preferred, true);
        return;
      }

      // If we just escaped a text input, jump spatially from the input's visual coordinates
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
        e.preventDefault();
        return;
      }

      const isInRail = Boolean(activeEl.closest('[data-tv-rail="true"]'));

      // Rail -> Content on ArrowRight (returns to visible remembered item or first visible content item)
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

            // If a non-row-group item (like a CSS poster grid) sits strictly between currentRowGroup and targetGroup,
            // enter that grid instead of jumping right over it!
            if (spatialBetweenOrBeyond && !targetGroup.contains(spatialBetweenOrBeyond)) {
              const spRect = spatialBetweenOrBeyond.getBoundingClientRect();
              const isBetweenDown =
                e.key === 'ArrowDown' &&
                spRect.top >= curGroupRect.bottom - 14 &&
                spRect.bottom <= targetGroupRect.top + 14;
              const isBetweenUp =
                e.key === 'ArrowUp' &&
                spRect.bottom <= curGroupRect.top + 14 &&
                spRect.top >= targetGroupRect.bottom - 14;
              if (isBetweenDown || isBetweenUp) {
                e.preventDefault();
                focusElementCentered(spatialBetweenOrBeyond, true);
                return;
              }
            }

            const targetItems = getVisibleFocusables(targetGroup);
            if (targetItems.length > 0) {
              const curRect = activeEl.getBoundingClientRect();
              const curCx = curRect.left + curRect.width / 2;
              const viewportLeft = scopeRoot === document.body ? 190 : 0;
              const viewportRight = window.innerWidth - 16;

              const visibleInTarget = targetItems.filter(item => {
                const r = item.getBoundingClientRect();
                return r.right > viewportLeft && r.left < viewportRight;
              });
              const pool = visibleInTarget.length > 0 ? visibleInTarget : targetItems;

              let closest = pool[0];
              let minDist = Number.POSITIVE_INFINITY;
              for (const item of pool) {
                const r = item.getBoundingClientRect();
                const dist = Math.abs(r.left + r.width / 2 - curCx);
                if (dist < minDist) {
                  minDist = dist;
                  closest = item;
                }
              }

              e.preventDefault();
              focusElementCentered(closest, true);
              return;
            }
          }

          // No next/previous row-group: fall through cleanly to spatial vertical-band navigation
          if (spatialBetweenOrBeyond) {
            e.preventDefault();
            focusElementCentered(spatialBetweenOrBeyond, true);
            return;
          }

          e.preventDefault();
          return;
        }
      }

      // Fallback spatial navigation for CSS grids / modals without row groups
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
