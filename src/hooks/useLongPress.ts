import React, { useRef } from 'react';

interface LongPressHandlers {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onClickCapture: (e: React.MouseEvent) => void;
}

/**
 * Scroll-safe long-press & right-click hook for Touch, Mouse, and Fire Stick TV.
 * Cancels cleanly if the user scrolls (>10px movement) and swallows the trailing click
 * immediately after a long press triggers the action menu.
 */
export function useLongPressHandler(
  onLongPress: () => void,
  delayMs = 520
): LongPressHandlers {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredRef = useRef<boolean>(false);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const clearNativeSelection = () => {
    try {
      window.getSelection()?.removeAllRanges();
      window.requestAnimationFrame(() => {
        window.getSelection()?.removeAllRanges();
      });
    } catch {
      // Ignore selection error
    }
  };

  const fireLongPress = () => {
    clearNativeSelection();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(15);
      }
    } catch {
      // Ignore vibrate error
    }
    onLongPress();
  };

  return {
    onPointerDown: (e: React.PointerEvent) => {
      // Only primary mouse button or touch/pen
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      triggeredRef.current = false;
      startPosRef.current = { x: e.clientX, y: e.clientY };
      clearTimer();
      timerRef.current = window.setTimeout(() => {
        triggeredRef.current = true;
        fireLongPress();
      }, delayMs);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!startPosRef.current || timerRef.current === null) return;
      const dx = Math.abs(e.clientX - startPosRef.current.x);
      const dy = Math.abs(e.clientY - startPosRef.current.y);
      if (dx > 10 || dy > 10) {
        clearTimer();
      }
    },
    onPointerUp: () => {
      clearTimer();
      startPosRef.current = null;
    },
    onPointerCancel: () => {
      clearTimer();
      startPosRef.current = null;
    },
    onPointerLeave: () => {
      clearTimer();
      startPosRef.current = null;
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimer();
      triggeredRef.current = true;
      fireLongPress();
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (triggeredRef.current) {
        e.preventDefault();
        e.stopPropagation();
        triggeredRef.current = false;
      }
    }
  };
}
