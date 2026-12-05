import React, { useState } from 'react';
import { Film, Tv } from 'lucide-react';
import { MediaItem } from '../data/imdbCatalog';

interface MediaPosterProps {
  item: MediaItem;
  className?: string;
  aspectClass?: string;
  showTvBadge?: boolean;
  hideBottomScrim?: boolean;
}

const TONE_GRADIENTS: Record<MediaItem['accentTone'], string> = {
  amber: 'from-[#2A1908] via-[#130E0A] to-[#090A0F]',
  teal: 'from-[#09272C] via-[#0B161C] to-[#090A0F]',
  crimson: 'from-[#2D0D14] via-[#160B10] to-[#090A0F]',
  indigo: 'from-[#131836] via-[#0C1021] to-[#090A0F]',
  emerald: 'from-[#0A261A] via-[#0A1512] to-[#090A0F]',
  slate: 'from-[#1E2430] via-[#11151E] to-[#090A0F]'
};

const TONE_ACCENT_STROKE: Record<MediaItem['accentTone'], string> = {
  amber: '#F59E0B',
  teal: '#14B8A6',
  crimson: '#F43F5E',
  indigo: '#6366F1',
  emerald: '#10B981',
  slate: '#94A3B8'
};

// Verified official IMDb CDN poster overrides for titles whose upstream metahub.space image is mismatched
export const VERIFIED_POSTER_OVERRIDES: Record<string, string> = {
  tt0185906:
    'https://m.media-amazon.com/images/M/MV5BYjdlNGJlYjQtMDU2Mi00ZjA1LWEwYzgtYzlmNDM5MmE1ZGUwXkEyXkFqcGc@._V1_UX600_.jpg'
};

export const MediaPoster: React.FC<MediaPosterProps> = React.memo(
  ({
    item,
    className = '',
    aspectClass = 'aspect-[2/3]',
    showTvBadge = false,
    hideBottomScrim = false
  }) => {
    const [imgError, setImgError] = useState(false);

    const normalizedId = (item.imdbId || '').trim().toLowerCase();
    const verifiedOverride = VERIFIED_POSTER_OVERRIDES[normalizedId];

    // Automatic official IMDb poster URL resolution via Cinemeta Metahub if posterUrl is empty
    const resolvedPosterUrl =
      verifiedOverride ||
      item.posterUrl ||
      (/^tt\d{6,10}$/i.test(item.imdbId)
        ? `https://images.metahub.space/poster/medium/${item.imdbId}/img`
        : '');

    const showImage = Boolean(resolvedPosterUrl) && !imgError;
    const gradient = TONE_GRADIENTS[item.accentTone || 'amber'];
    const strokeColor = TONE_ACCENT_STROKE[item.accentTone || 'amber'];

    return (
      <div
        className={`relative overflow-hidden bg-[#12151F] select-none ${aspectClass} ${className}`}
      >
        {showImage ? (
          <img
            src={resolvedPosterUrl}
            alt={`Póster de ${item.title}`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.04]"
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${gradient} p-4 flex flex-col justify-between relative`}
          >
            <svg
              className="absolute inset-0 w-full h-full opacity-25 pointer-events-none"
              viewBox="0 0 240 320"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle
                cx="190"
                cy="60"
                r="85"
                stroke={strokeColor}
                strokeWidth="1"
                strokeDasharray="4 6"
              />
              <circle cx="190" cy="60" r="45" stroke={strokeColor} strokeWidth="0.75" />
              <line x1="0" y1="230" x2="240" y2="140" stroke={strokeColor} strokeWidth="0.75" />
              <line x1="24" y1="0" x2="24" y2="320" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            </svg>

            <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
              <span>{item.imdbId}</span>
              <span>{item.year}</span>
            </div>

            <div className="relative z-10 my-auto py-2">
              <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center mb-2 text-amber-400">
                {item.type === 'series' ? (
                  <Tv className="w-4 h-4" />
                ) : (
                  <Film className="w-4 h-4" />
                )}
              </div>
              <p className="font-display text-base font-bold text-slate-100 leading-snug line-clamp-3">
                {item.title}
              </p>
            </div>

            <div className="relative z-10 flex items-center gap-1.5 text-xs text-slate-300 font-mono tabular-nums">
              <span className="text-amber-400 font-semibold">★ {item.imdbRating}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{item.genres[0] || 'Cine'}</span>
            </div>
          </div>
        )}

        {/* Live El Sitio stream quality badge (1080p / 720p / CAM / DVD) in top-left corner */}
        {item.streamQuality && (() => {
          const q = item.streamQuality.trim().toUpperCase();
          const isCam = q.includes('CAM') || q.includes('TS');
          const isFullHd = q.includes('1080') || q.includes('4K') || q.includes('UHD');
          const isHd = q.includes('720') || q === 'HD';
          const badgeCls = isCam
            ? 'bg-orange-600/95 border-orange-300/60 text-white'
            : isFullHd
              ? 'bg-emerald-600/90 border-emerald-300/50 text-white'
              : isHd
                ? 'bg-sky-600/90 border-sky-300/50 text-white'
                : 'bg-slate-900/90 border-slate-500/50 text-slate-100';
          return (
            <div
              className={`absolute top-2 left-2 z-10 px-1.5 py-0.5 rounded border text-[10px] font-mono font-extrabold tracking-tight shadow-md ${badgeCls}`}
            >
              {q}
            </div>
          );
        })()}

        {/* Subtle TV circle indicator in top-right corner like Flix Vision screenshots */}
        {showTvBadge && item.type === 'series' && (
          <div className="absolute top-2.5 right-2.5 z-10 w-7 h-7 rounded-full bg-indigo-950/85 border border-indigo-400/30 backdrop-blur-sm flex items-center justify-center text-[11px] font-bold text-white shadow-md">
            tv
          </div>
        )}

        {!hideBottomScrim && (
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
        )}
      </div>
    );
  },
  (prev, next) =>
    prev.item.imdbId === next.item.imdbId &&
    prev.item.posterUrl === next.item.posterUrl &&
    prev.item.title === next.item.title &&
    prev.item.streamQuality === next.item.streamQuality &&
    prev.showTvBadge === next.showTvBadge &&
    prev.aspectClass === next.aspectClass &&
    prev.hideBottomScrim === next.hideBottomScrim &&
    prev.className === next.className
);

MediaPoster.displayName = 'MediaPoster';
