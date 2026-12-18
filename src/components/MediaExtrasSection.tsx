import React, { useEffect, useState } from 'react';
import {
  Award,
  Clapperboard,
  ExternalLink,
  Film,
  Loader2,
  Mic,
  Music,
  Play,
  ShieldAlert,
  Sparkles,
  X
} from 'lucide-react';
import type { ExtraVideoItem, MediaExtrasPayload } from '../../server/mediaExtrasRouter';
import { MediaItem } from '../data/imdbCatalog';

interface MediaExtrasSectionProps {
  item: MediaItem;
  onExtrasLoaded?: (payload: MediaExtrasPayload | null) => void;
}

type ExtrasTabId = 'making_of' | 'interview' | 'soundtrack';

export const MediaExtrasSection: React.FC<MediaExtrasSectionProps> = ({
  item,
  onExtrasLoaded
}) => {
  const [extras, setExtras] = useState<MediaExtrasPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<ExtrasTabId>('making_of');
  const [playingVideo, setPlayingVideo] = useState<ExtraVideoItem | null>(null);

  useEffect(() => {
    const cleanId = (item.imdbId || '').trim().toLowerCase();
    if (!/^tt\d{6,10}$/.test(cleanId)) {
      setExtras(null);
      setLoading(false);
      onExtrasLoaded?.(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setPlayingVideo(null);

    const qs = new URLSearchParams({
      title: item.title || '',
      year: item.year || '',
      genres: (item.genres || []).join(','),
      imdbRating: item.imdbRating || ''
    });

    fetch(`/api/media/extras/${item.type}/${encodeURIComponent(cleanId)}?${qs.toString()}`, {
      credentials: 'same-origin'
    })
      .then(res => (res.ok ? res.json() : null))
      .then((data: MediaExtrasPayload | null) => {
        if (cancelled) return;
        setExtras(data);
        setLoading(false);
        onExtrasLoaded?.(data);

        // Auto-select the first tab that actually has videos
        if (data) {
          if (data.makingOfVideos.length > 0) setActiveTab('making_of');
          else if (data.interviewVideos.length > 0) setActiveTab('interview');
          else if (data.soundtrackVideos.length > 0) setActiveTab('soundtrack');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExtras(null);
          setLoading(false);
          onExtrasLoaded?.(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [item.imdbId, item.type, item.title, item.year]);

  if (loading) {
    return (
      <div className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-5 flex items-center gap-3 text-xs text-slate-400">
        <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
        <span>Buscando extras disponibles (Making Of, entrevistas, premios y banda sonora)...</span>
      </div>
    );
  }

  if (!extras) return null;

  const hasVideoExtras =
    extras.makingOfVideos.length > 0 ||
    extras.interviewVideos.length > 0 ||
    extras.soundtrackVideos.length > 0;

  const hasMetaExtras =
    extras.scores.length > 1 ||
    Boolean(extras.postCredits) ||
    Boolean(extras.awards) ||
    Boolean(extras.certificate) ||
    extras.parentalNotes.length > 0 ||
    extras.soundtrackLinks.length > 0;

  // Honest rule: if nothing real was found, render nothing at all
  if (!hasVideoExtras && !hasMetaExtras) return null;

  const availableTabs: Array<{
    id: ExtrasTabId;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [];

  if (extras.makingOfVideos.length > 0) {
    availableTabs.push({
      id: 'making_of',
      label: 'Making Of / Detrás de Cámaras',
      count: extras.makingOfVideos.length,
      icon: Clapperboard
    });
  }
  if (extras.interviewVideos.length > 0) {
    availableTabs.push({
      id: 'interview',
      label: 'Entrevistas',
      count: extras.interviewVideos.length,
      icon: Mic
    });
  }
  if (extras.soundtrackVideos.length > 0) {
    availableTabs.push({
      id: 'soundtrack',
      label: 'Banda Sonora (OST)',
      count: extras.soundtrackVideos.length,
      icon: Music
    });
  }

  const activeVideos: ExtraVideoItem[] =
    activeTab === 'making_of'
      ? extras.makingOfVideos
      : activeTab === 'interview'
      ? extras.interviewVideos
      : extras.soundtrackVideos;

  return (
    <div className="bg-[#11141F] border border-slate-800/90 rounded-2xl p-5 flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <h3 className="font-display text-base sm:text-lg font-bold text-white">
              Extras, Premios y Detrás de Cámaras
            </h3>
            <p className="text-xs text-slate-400">
              Contenido verificado disponible para {item.title}
            </p>
          </div>
        </div>
      </div>

      {/* Multi-Score + Certificate + Post-Credits + Awards (Only verified items) */}
      {(extras.scores.length > 1 ||
        extras.awards ||
        extras.postCredits ||
        extras.certificate ||
        extras.parentalNotes.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Multi-Ratings & Awards */}
          {(extras.scores.length > 1 || extras.awards) && (
            <div className="rounded-xl bg-slate-950/75 border border-slate-800/80 p-4 flex flex-col gap-3">
              {extras.scores.length > 1 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-slate-400">
                    Calificaciones combinadas
                  </span>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm font-mono tabular-nums">
                    {extras.scores.map(sc => (
                      <span key={sc.source} className="text-slate-200">
                        <span className="text-slate-400 text-xs">{sc.source}: </span>
                        <strong className="text-amber-400">{sc.value}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {extras.awards && (
                <div
                  className={`flex items-start gap-2.5 ${
                    extras.scores.length > 1 ? 'pt-2.5 border-t border-slate-800/80' : ''
                  }`}
                >
                  <Award className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    {extras.awards.summary && (
                      <p className="font-semibold text-amber-300">{extras.awards.summary}</p>
                    )}
                    {(extras.awards.wins > 0 || extras.awards.nominations > 0) && (
                      <p className="text-slate-300 font-mono tabular-nums">
                        {extras.awards.wins} premios ganados · {extras.awards.nominations}{' '}
                        nominaciones totales
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Post-Credits & Parental Guide */}
          {(extras.postCredits || extras.certificate || extras.parentalNotes.length > 0) && (
            <div className="rounded-xl bg-slate-950/75 border border-slate-800/80 p-4 flex flex-col gap-3">
              {extras.postCredits && (
                <div className="flex items-start gap-2.5">
                  <Film className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-amber-300">Aviso de escena post-créditos</p>
                    <p className="text-slate-200 mt-0.5">{extras.postCredits.summary}</p>
                    {typeof extras.postCredits.startSec === 'number' && extras.postCredits.startSec > 180 && (
                      <p className="text-[11px] font-mono text-amber-300/90 mt-1">
                        Salto directo disponible al llegar a créditos (~
                        {Math.floor(extras.postCredits.startSec / 3600) > 0
                          ? `${Math.floor(extras.postCredits.startSec / 3600)}:${String(
                              Math.floor((extras.postCredits.startSec % 3600) / 60)
                            ).padStart(2, '0')}:${String(Math.floor(extras.postCredits.startSec % 60)).padStart(2, '0')}`
                          : `${Math.floor(extras.postCredits.startSec / 60)}:${String(
                              Math.floor(extras.postCredits.startSec % 60)
                            ).padStart(2, '0')}`}
                        )
                      </p>
                    )}
                  </div>
                </div>
              )}

              {(extras.certificate || extras.parentalNotes.length > 0) && (
                <div
                  className={`flex items-start gap-2.5 ${
                    extras.postCredits ? 'pt-2.5 border-t border-slate-800/80' : ''
                  }`}
                >
                  <ShieldAlert className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                  <div className="text-xs leading-relaxed">
                    <p className="font-semibold text-slate-200">
                      Guía parental{extras.certificate ? ` · Clasificación ${extras.certificate}` : ''}
                    </p>
                    {extras.parentalNotes.length > 0 && (
                      <p className="text-slate-400 mt-0.5">{extras.parentalNotes.join(' · ')}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Inline YouTube Extra Video Player */}
      {playingVideo && (
        <div className="rounded-2xl overflow-hidden border border-amber-500/40 bg-black flex flex-col">
          <div className="px-4 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
            <p className="text-xs sm:text-sm font-semibold text-white truncate">
              {playingVideo.title}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(playingVideo.videoId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-amber-300 flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">YouTube</span>
              </a>
              <button
                type="button"
                onClick={() => setPlayingVideo(null)}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs text-slate-300 flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cerrar video</span>
              </button>
            </div>
          </div>
          <div className="aspect-video w-full bg-black">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(
                playingVideo.videoId
              )}?autoplay=1&rel=0&playsinline=1&fs=1&modestbranding=1`}
              title={playingVideo.title}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
            />
          </div>
        </div>
      )}

      {/* Video Category Tabs & Cards (Only categories with real results) */}
      {availableTabs.length > 0 && (
        <div className="flex flex-col gap-3.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            {availableTabs.map(tab => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>
                    {tab.label} ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {activeVideos.map(video => (
              <button
                key={video.videoId}
                type="button"
                onClick={() => setPlayingVideo(video)}
                className="group rounded-xl overflow-hidden border border-slate-800 hover:border-amber-400/70 bg-slate-950 text-left flex flex-col transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                  <img
                    src={video.thumbnailUrl}
                    alt={video.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-black/35 group-hover:bg-black/20 flex items-center justify-center transition-colors">
                    <span className="w-10 h-10 rounded-full bg-black/75 border border-white/25 flex items-center justify-center text-white">
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </span>
                  </div>
                  {video.duration && (
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono tabular-nums text-white">
                      {video.duration}
                    </span>
                  )}
                </div>
                <div className="p-2.5 flex flex-col gap-1">
                  <p className="text-xs font-semibold text-slate-100 line-clamp-2 group-hover:text-amber-300 leading-snug">
                    {video.title}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{video.channel}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Soundtrack Quick Lookup Links */}
      {extras.soundtrackLinks.length > 0 && (
        <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Music className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Escuchar banda sonora oficial (OST):</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {extras.soundtrackLinks.map(link => (
              <a
                key={link.platform}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-900 border border-slate-800 text-xs font-medium text-slate-200 hover:text-amber-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <span>{link.platform}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
