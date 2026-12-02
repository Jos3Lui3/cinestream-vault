import React from 'react';
import { useLongPressHandler } from '../hooks/useLongPress';

interface LongPressCardProps {
  onClick: () => void;
  onLongPress: () => void;
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
  tvRow?: number;
  tvCol?: number;
  tvImdbId?: string;
}

/**
 * Interactive card container that preserves normal click/tap and opens the
 * quick-actions menu when held (~520ms), right-clicked, or invoked via TV Menu key.
 */
export const LongPressCard: React.FC<LongPressCardProps> = ({
  onClick,
  onLongPress,
  className = '',
  children,
  ariaLabel,
  tvRow,
  tvCol,
  tvImdbId
}) => {
  const longPress = useLongPressHandler(onLongPress, 520);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      data-tv-row={tvRow}
      data-tv-col={tvCol}
      data-tv-imdb-id={tvImdbId}
      onClick={onClick}
      onKeyDown={e => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          onLongPress();
        }
      }}
      {...longPress}
      className={`select-none no-touch-callout cursor-pointer ${tvImdbId ? 'tv-focus-card' : ''} ${className}`}
    >
      {children}
    </div>
  );
};
