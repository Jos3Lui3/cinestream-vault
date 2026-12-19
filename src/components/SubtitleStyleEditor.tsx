import React from 'react';
import { Palette, RotateCcw, Sparkles } from 'lucide-react';
import {
  DEFAULT_SUBTITLE_APPEARANCE,
  SUBTITLE_STYLE_PRESETS,
  SubtitleAppearance,
  SubtitleBgStyle,
  SubtitleEdgeStyle,
  SubtitleFontFamily,
  SubtitleFontSize,
  SubtitlePosition,
  SubtitleTextColor
} from '../utils/i18n';

export const SUBTITLE_TEXT_COLOR_OPTIONS: Array<{
  id: SubtitleTextColor;
  label: string;
  hex: string;
  className: string;
}> = [
  { id: 'white', label: 'Blanco', hex: '#FFFFFF', className: 'text-white' },
  { id: 'yellow', label: 'Amarillo', hex: '#FDE047', className: 'text-yellow-300' },
  { id: 'amber', label: 'Ámbar', hex: '#FBBF24', className: 'text-amber-300' },
  { id: 'cyan', label: 'Cian', hex: '#67E8F9', className: 'text-cyan-300' },
  { id: 'green', label: 'Verde', hex: '#86EFAC', className: 'text-emerald-300' }
];

export const SUBTITLE_BG_OPTIONS: Array<{
  id: SubtitleBgStyle;
  label: string;
  className: string;
}> = [
  { id: 'dark', label: 'Oscuro (80%)', className: 'bg-black/80 px-4 py-2 rounded-lg shadow-2xl' },
  { id: 'solid', label: 'Sólido (96%)', className: 'bg-black/95 px-4 py-2 rounded-lg shadow-2xl' },
  { id: 'subtle', label: 'Suave (45%)', className: 'bg-black/45 px-4 py-2 rounded-lg backdrop-blur-[2px]' },
  { id: 'none', label: 'Sin fondo', className: 'bg-transparent px-2 py-1' }
];

export const SUBTITLE_FONT_OPTIONS: Array<{
  id: SubtitleFontFamily;
  label: string;
  className: string;
}> = [
  { id: 'sans', label: 'Moderna', className: 'font-sans' },
  { id: 'serif', label: 'Clásica', className: 'font-serif' },
  { id: 'mono', label: 'Mono', className: 'font-mono' }
];

export const SUBTITLE_EDGE_OPTIONS: Array<{
  id: SubtitleEdgeStyle;
  label: string;
}> = [
  { id: 'shadow', label: 'Sombra' },
  { id: 'outline', label: 'Borde fuerte' },
  { id: 'none', label: 'Sin borde' }
];

export const SUBTITLE_POSITION_OPTIONS: Array<{
  id: SubtitlePosition;
  label: string;
}> = [
  { id: 'bottom', label: 'Abajo' },
  { id: 'raised', label: 'Elevado' },
  { id: 'top', label: 'Arriba' }
];

export const SUBTITLE_SIZE_OPTIONS: Array<{
  id: SubtitleFontSize;
  label: string;
  shortLabel: string;
}> = [
  { id: 'normal', label: 'Normal', shortLabel: 'A' },
  { id: 'large', label: 'Grande', shortLabel: 'A+' },
  { id: 'tv', label: 'TV Gigante', shortLabel: 'TV' }
];

export function getSubtitleOverlayPresentation(
  appearance: SubtitleAppearance,
  isPreview = false
): {
  wrapperClassName: string;
  boxClassName: string;
  textShadow?: string;
} {
  const colorMeta =
    SUBTITLE_TEXT_COLOR_OPTIONS.find(c => c.id === appearance.textColor) ||
    SUBTITLE_TEXT_COLOR_OPTIONS[0];
  const bgMeta =
    SUBTITLE_BG_OPTIONS.find(b => b.id === appearance.bgStyle) || SUBTITLE_BG_OPTIONS[0];
  const fontMeta =
    SUBTITLE_FONT_OPTIONS.find(f => f.id === appearance.fontFamily) || SUBTITLE_FONT_OPTIONS[0];

  const sizeClass = isPreview
    ? appearance.fontSize === 'tv'
      ? 'text-lg sm:text-2xl leading-snug'
      : appearance.fontSize === 'large'
      ? 'text-sm sm:text-lg leading-snug'
      : 'text-xs sm:text-sm leading-normal'
    : appearance.fontSize === 'tv'
    ? 'text-xl sm:text-3xl leading-snug'
    : appearance.fontSize === 'large'
    ? 'text-base sm:text-xl leading-snug'
    : 'text-sm sm:text-base leading-normal';

  const positionClass = isPreview
    ? appearance.position === 'top'
      ? 'top-3'
      : appearance.position === 'raised'
      ? 'bottom-9'
      : 'bottom-3'
    : appearance.position === 'top'
    ? 'top-5'
    : appearance.position === 'raised'
    ? 'bottom-24'
    : 'bottom-14';

  const textShadow =
    appearance.edgeStyle === 'outline'
      ? '-1.5px -1.5px 0 #000, 1.5px -1.5px 0 #000, -1.5px 1.5px 0 #000, 1.5px 1.5px 0 #000, 0 2px 6px rgba(0,0,0,0.95)'
      : appearance.edgeStyle === 'shadow'
      ? '0 2px 6px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)'
      : undefined;

  return {
    wrapperClassName: `absolute ${positionClass} left-3 right-3 z-10 flex justify-center pointer-events-none`,
    boxClassName: `max-w-3xl text-center font-semibold whitespace-pre-line ${colorMeta.className} ${bgMeta.className} ${fontMeta.className} ${sizeClass}`,
    textShadow
  };
}

interface SubtitleStyleEditorProps {
  value: SubtitleAppearance;
  onChange: (next: SubtitleAppearance) => void;
  compact?: boolean;
  isTvMode?: boolean;
}

export const SubtitleStyleEditor: React.FC<SubtitleStyleEditorProps> = ({
  value,
  onChange,
  compact = false,
  isTvMode = false
}) => {
  const preview = getSubtitleOverlayPresentation(value, true);

  const patch = (partial: Partial<SubtitleAppearance>) => {
    onChange({ ...value, ...partial });
  };

  const isPresetActive = (preset: SubtitleAppearance) =>
    preset.fontSize === value.fontSize &&
    preset.textColor === value.textColor &&
    preset.bgStyle === value.bgStyle &&
    preset.fontFamily === value.fontFamily &&
    preset.edgeStyle === value.edgeStyle &&
    preset.position === value.position;

  const btnSizeClass = isTvMode
    ? 'min-h-[44px] px-3.5 py-2 text-xs sm:text-sm'
    : compact
    ? 'min-h-[32px] px-2.5 py-1 text-[11px]'
    : 'min-h-[36px] px-3 py-1.5 text-xs';

  return (
    <div className={`flex flex-col ${compact ? 'gap-3' : 'gap-4'}`}>
      {/* Header + Reset */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Palette className="w-4 h-4 text-amber-400 shrink-0" />
          <span className={`${compact ? 'text-xs' : 'text-sm'} font-semibold text-slate-100`}>
            Editor visual de subtítulos
          </span>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_SUBTITLE_APPEARANCE })}
          className="text-[11px] text-slate-400 hover:text-amber-300 flex items-center gap-1 transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Restablecer</span>
        </button>
      </div>

      {/* Live Cinema Preview */}
      <div
        className={`relative w-full ${
          compact ? 'h-28 sm:h-32' : 'h-36 sm:h-44'
        } rounded-xl overflow-hidden border border-slate-800 bg-gradient-to-br from-slate-900 via-indigo-950/60 to-slate-950`}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.16),_transparent_60%),radial-gradient(ellipse_at_bottom_right,_rgba(56,189,248,0.14),_transparent_55%)]"
        />
        <span className="absolute top-2 left-2.5 text-[10px] font-mono uppercase tracking-wider text-slate-400/80">
          Vista previa en vivo
        </span>
        <div className={preview.wrapperClassName}>
          <div
            className={preview.boxClassName}
            style={preview.textShadow ? { textShadow: preview.textShadow } : undefined}
          >
            {'— ¿Viste eso en el horizonte?\n— Esto apenas comienza.'}
          </div>
        </div>
      </div>

      {/* 1-Tap Cinema Presets */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
          <Sparkles className="w-3 h-3 text-amber-400" />
          <span>Estilos rápidos</span>
        </span>
        <div
          data-tv-row-group={isTvMode ? 'true' : undefined}
          className="flex flex-wrap items-center gap-1.5"
        >
          {SUBTITLE_STYLE_PRESETS.map(preset => {
            const active = isPresetActive(preset.style);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ ...preset.style })}
                className={`${btnSizeClass} rounded-lg border font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-900/90 text-slate-200 border-slate-800 hover:border-slate-700'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Fine Controls Grid */}
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-2' : 'md:grid-cols-2'} gap-3`}>
        {/* Text Color */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">Color de letra</span>
          <div
            data-tv-row-group={isTvMode ? 'true' : undefined}
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBTITLE_TEXT_COLOR_OPTIONS.map(opt => {
              const active = value.textColor === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ textColor: opt.id })}
                  className={`${btnSizeClass} rounded-lg border font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                    style={{ backgroundColor: opt.hex }}
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Background Opacity */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">Fondo</span>
          <div
            data-tv-row-group={isTvMode ? 'true' : undefined}
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBTITLE_BG_OPTIONS.map(opt => {
              const active = value.bgStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ bgStyle: opt.id })}
                  className={`${btnSizeClass} rounded-lg border font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Size */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">Tamaño</span>
          <div
            data-tv-row-group={isTvMode ? 'true' : undefined}
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBTITLE_SIZE_OPTIONS.map(opt => {
              const active = value.fontSize === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ fontSize: opt.id })}
                  className={`${btnSizeClass} rounded-lg border font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Position */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">Posición en pantalla</span>
          <div
            data-tv-row-group={isTvMode ? 'true' : undefined}
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBTITLE_POSITION_OPTIONS.map(opt => {
              const active = value.position === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ position: opt.id })}
                  className={`${btnSizeClass} rounded-lg border font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Family */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">Tipografía</span>
          <div
            data-tv-row-group={isTvMode ? 'true' : undefined}
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBTITLE_FONT_OPTIONS.map(opt => {
              const active = value.fontFamily === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ fontFamily: opt.id })}
                  className={`${btnSizeClass} ${opt.className} rounded-lg border font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Edge / Shadow */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-400">Sombra / Contorno</span>
          <div
            data-tv-row-group={isTvMode ? 'true' : undefined}
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBTITLE_EDGE_OPTIONS.map(opt => {
              const active = value.edgeStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ edgeStyle: opt.id })}
                  className={`${btnSizeClass} rounded-lg border font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900/90 text-slate-300 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
