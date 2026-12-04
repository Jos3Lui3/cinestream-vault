import React, { useEffect, useState } from 'react';

interface ClearLogoTitleProps {
  imdbId?: string;
  title: string;
  className?: string;
  logoClassName?: string;
  style?: React.CSSProperties;
  as?: 'h1' | 'h2';
  onClick?: () => void;
  align?: 'center' | 'left';
}

// Tracks IMDb IDs known to lack a transparent ClearLogo during this session to avoid repeated 404 image requests
const missingLogoIds = new Set<string>();

export const ClearLogoTitle: React.FC<ClearLogoTitleProps> = React.memo(
  ({
    imdbId,
    title,
    className = '',
    logoClassName = 'max-h-20 sm:max-h-28 max-w-[280px] sm:max-w-[420px]',
    style,
    as = 'h1',
    onClick,
    align = 'center'
  }) => {
    const cleanId = (imdbId || '').trim().toLowerCase();
    const isValidImdb = /^tt\d{6,10}$/.test(cleanId);
    const [failed, setFailed] = useState<boolean>(() => !isValidImdb || missingLogoIds.has(cleanId));
    const [loaded, setLoaded] = useState<boolean>(false);

    useEffect(() => {
      const shouldFail = !isValidImdb || missingLogoIds.has(cleanId);
      setFailed(shouldFail);
      setLoaded(false);
    }, [cleanId, isValidImdb]);

    const logoUrl = isValidImdb ? `https://images.metahub.space/logo/medium/${cleanId}/img` : '';
    const HeadingTag = as;

    if (!failed && logoUrl) {
      return (
        <div
          onClick={onClick}
          className={`relative flex flex-col ${
            align === 'center' ? 'items-center text-center' : 'items-start text-left'
          } ${onClick ? 'cursor-pointer' : ''}`}
        >
          <img
            src={logoUrl}
            alt={title}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={e => {
              const img = e.currentTarget;
              // Guard against 1x1 transparent placeholder responses
              if (img.naturalWidth < 24 || img.naturalHeight < 12) {
                missingLogoIds.add(cleanId);
                setFailed(true);
              } else {
                setLoaded(true);
              }
            }}
            onError={() => {
              missingLogoIds.add(cleanId);
              setFailed(true);
            }}
            className={`w-auto object-contain select-none drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)] transition-opacity duration-200 ${logoClassName} ${
              loaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {!loaded && (
            <HeadingTag className={`${className} absolute inset-0 flex items-center justify-center`} style={style}>
              {title}
            </HeadingTag>
          )}
        </div>
      );
    }

    return (
      <HeadingTag onClick={onClick} className={className} style={style}>
        {title}
      </HeadingTag>
    );
  }
);

ClearLogoTitle.displayName = 'ClearLogoTitle';
