import React, { useEffect, useRef, useState } from 'react';
import { Download, Eye, EyeOff, Film, Pause, Play, Volume2 } from 'lucide-react';
import type { MessageMediaMeta } from '../types';
import { formatBytes, formatDuration, triggerDownload } from '../lib/format';
import { getMediaBlob } from '../lib/localDb';

interface MediaBubbleProps {
  media: MessageMediaMeta;
  isMine: boolean;
  progress?: number;
  onOpenLightbox: (media: MessageMediaMeta, blobUrl: string, blob: Blob) => void;
}

export const MediaBubble: React.FC<MediaBubbleProps> = ({
  media,
  isMine,
  progress,
  onOpenLightbox,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [missing, setMissing] = useState(false);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(media.duration || 0);

  const isTransferring = typeof progress === 'number' && progress < 100;

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    if (isTransferring && !media.thumbnail) {
      return;
    }

    getMediaBlob(media.mediaId)
      .then((stored) => {
        if (!active) return;
        if (!stored?.blob) {
          if (!isTransferring) setMissing(true);
          return;
        }
        createdUrl = URL.createObjectURL(stored.blob);
        setBlob(stored.blob);
        setBlobUrl(createdUrl);
        setMissing(false);
      })
      .catch(() => {
        if (active && !isTransferring) setMissing(true);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [media.mediaId, media.thumbnail, isTransferring]);

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (blob) {
      triggerDownload(blob, media.fileName);
    }
  };

  if (media.viewOnce) {
    const label = media.kind === 'video' ? 'Video' : 'Photo';
    if (media.viewed) {
      return (
        <div className="flex min-w-[180px] items-center gap-2 rounded-xl bg-black/[0.06] px-3 py-2 text-xs italic text-[#54656F] dark:bg-white/[0.08] dark:text-[#AEBAC1]">
          <EyeOff className="h-4 w-4 shrink-0" />
          <span>{label} opened</span>
        </div>
      );
    }
    return (
      <button
        type="button"
        disabled={isMine || !blobUrl || isTransferring}
        onClick={() => {
          if (!isMine && blobUrl && blob) onOpenLightbox(media, blobUrl, blob);
        }}
        className="flex min-w-[200px] items-center gap-3 rounded-xl bg-black/[0.06] px-3.5 py-2.5 text-left transition hover:bg-black/[0.1] disabled:cursor-default dark:bg-white/[0.1] dark:hover:bg-white/[0.15]"
      >
        <span className="nc-accent-bg flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
          <Eye className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight">
            {isMine ? `View-once ${label.toLowerCase()} sent` : `View-once ${label.toLowerCase()}`}
          </p>
          <p className="text-[11px] opacity-75">
            {isTransferring ? `Transferring ${progress}%` : isMine ? formatBytes(media.size) : 'Tap to open once'}
          </p>
        </div>
      </button>
    );
  }

  if (media.kind === 'image') {
    const previewSrc = blobUrl || media.thumbnail;
    return (
      <div className="relative overflow-hidden rounded-lg">
        {previewSrc ? (
          <button
            type="button"
            onClick={() => {
              if (blobUrl && blob) onOpenLightbox(media, blobUrl, blob);
            }}
            className="group relative block w-full overflow-hidden rounded-lg bg-[#E5E3DD]/60 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nc-accent)] dark:bg-[#0B141A]/50"
          >
            <img
              src={previewSrc}
              alt={media.fileName}
              referrerPolicy="no-referrer"
              className="max-h-[300px] w-full min-w-[200px] max-w-[320px] object-cover transition duration-200 group-hover:scale-[1.015]"
            />
            {isTransferring && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 text-white">
                <span className="font-mono text-xs font-medium tabular-nums">
                  {progress}%
                </span>
                <div className="mt-1.5 h-1 w-28 overflow-hidden rounded-full bg-white/30">
                  <div
                    className="h-full bg-white transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}
          </button>
        ) : (
          <div className="flex h-40 w-60 flex-col items-center justify-center rounded-lg bg-[#ECEAE4] text-xs text-[#667781] dark:bg-[#0B141A]/40 dark:text-[#8696A0]">
            <span>{missing ? 'Photo not found on device' : 'Loading photo…'}</span>
          </div>
        )}
      </div>
    );
  }

  if (media.kind === 'video') {
    const thumbSrc = media.thumbnail;
    return (
      <div className="relative overflow-hidden rounded-lg">
        <button
          type="button"
          onClick={() => {
            if (blobUrl && blob) onOpenLightbox(media, blobUrl, blob);
          }}
          disabled={!blobUrl || isTransferring}
          className="group relative block w-full min-w-[220px] max-w-[320px] overflow-hidden rounded-lg bg-[#111B21] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008069]"
        >
          {thumbSrc ? (
            <img
              src={thumbSrc}
              alt={media.fileName}
              referrerPolicy="no-referrer"
              className="h-[190px] w-full object-cover opacity-90 transition duration-200 group-hover:scale-[1.02]"
            />
          ) : blobUrl ? (
            <video
              src={blobUrl}
              muted
              playsInline
              preload="metadata"
              className="h-[190px] w-full object-cover opacity-90"
            />
          ) : (
            <div className="flex h-[170px] w-full items-center justify-center bg-[#1A262D] text-[#8696A0]">
              <Film className="h-8 w-8" />
            </div>
          )}

          {/* Scrim + Center Play / Transfer indicator */}
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-t from-black/70 via-black/20 to-black/10">
            {isTransferring ? (
              <div className="flex flex-col items-center text-white">
                <span className="font-mono text-xs font-medium tabular-nums">
                  {progress}%
                </span>
                <div className="mt-1.5 h-1 w-28 overflow-hidden rounded-full bg-white/30">
                  <div
                    className="h-full bg-white transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            ) : missing ? (
              <span className="text-xs font-medium text-white/90">
                Video removed from device
              </span>
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition group-hover:scale-105 group-hover:bg-[#008069]">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </div>
            )}
          </div>

          <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between text-[11px] font-medium text-white/95">
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Film className="h-3 w-3" />
              {formatDuration(media.duration)}
            </span>
            <span className="font-mono tabular-nums">{formatBytes(media.size)}</span>
          </div>
        </button>
      </div>
    );
  }

  // Audio / Voice Note
  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !blobUrl) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const seekPct = audioDuration > 0 ? Math.min(100, (currentTime / audioDuration) * 100) : 0;

  return (
    <div className="flex min-w-[230px] max-w-[300px] items-center gap-2.5 py-1">
      {blobUrl && (
        <audio
          ref={audioRef}
          src={blobUrl}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            if (Number.isFinite(e.currentTarget.duration)) {
              setAudioDuration(e.currentTarget.duration);
            }
          }}
        />
      )}
      <button
        type="button"
        onClick={togglePlay}
        disabled={!blobUrl || isTransferring}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
          isMine
            ? 'bg-[#008069] text-white hover:bg-[#017561] dark:bg-[#00A884] dark:text-[#0B141A]'
            : 'bg-[#111B21]/10 text-[#111B21] hover:bg-[#111B21]/15 dark:bg-white/10 dark:text-[#E9EDEF]'
        }`}
      >
        {playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="ml-0.5 h-4 w-4 fill-current" />
        )}
      </button>

      <div className="flex flex-1 flex-col gap-1.5">
        <div
          className="relative h-1.5 w-full cursor-pointer overflow-hidden rounded-full bg-[#111B21]/15 dark:bg-white/20"
          onClick={(e) => {
            const el = audioRef.current;
            if (!el || !audioDuration) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            el.currentTime = pct * audioDuration;
            setCurrentTime(el.currentTime);
          }}
        >
          <div
            className="h-full rounded-full bg-[#008069] dark:bg-[#00A884]"
            style={{ width: `${isTransferring ? progress : seekPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[#54656F] dark:text-[#AEBAC1]">
          <span className="inline-flex items-center gap-1">
            <Volume2 className="h-3 w-3" />
            {isTransferring ? `${progress}%` : formatDuration(playing ? currentTime : audioDuration)}
          </span>
          <span>{formatBytes(media.size)}</span>
        </div>
      </div>

      {blob && (
        <button
          type="button"
          onClick={handleDownload}
          title="Save audio to device"
          aria-label="Download audio"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#54656F] transition hover:bg-black/5 hover:text-[#111B21] dark:text-[#AEBAC1] dark:hover:bg-white/10"
        >
          <Download className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
