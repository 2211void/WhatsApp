import React, { useEffect } from 'react';
import { AnimatePresence, motion, useMotionValue, useTransform } from 'framer-motion';
import { Download, Trash2, X } from 'lucide-react';
import type { MessageMediaMeta } from '../types';
import { formatBytes, formatDuration, triggerDownload } from '../lib/format';
import { IOS_EASE, IOS_ICON_TAP, IOS_SHEET_SPRING } from '../lib/motion';

export interface LightboxItem {
  media: MessageMediaMeta;
  blobUrl: string;
  blob: Blob;
  messageId?: string;
}

interface MediaLightboxProps {
  item: LightboxItem | null;
  onClose: () => void;
  onDelete?: (item: LightboxItem) => void;
}

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  item,
  onClose,
  onDelete,
}) => {
  const dragY = useMotionValue(0);
  const bgOpacity = useTransform(dragY, [-240, 0, 240], [0.4, 0.96, 0.4]);
  const mediaScale = useTransform(dragY, [-240, 0, 240], [0.88, 1, 0.88]);

  useEffect(() => {
    dragY.set(0);
  }, [item, dragY]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: IOS_EASE }}
          className="fixed inset-0 z-50 flex flex-col text-white"
          role="dialog"
          aria-modal="true"
          onClick={onClose}
        >
          {/* Reactive backdrop */}
          <motion.div
            className="absolute inset-0 bg-[#0B141A] backdrop-blur-xl"
            style={{ opacity: bgOpacity }}
          />

          {/* Top toolbar */}
          <motion.div
            initial={{ y: -16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -12, opacity: 0 }}
            transition={{ duration: 0.22, ease: IOS_EASE }}
            className="relative z-10 flex shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-[#0B141A]/50 px-4 py-3 backdrop-blur-md sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {item.media.fileName}
              </p>
              <p className="mt-0.5 flex items-center gap-2 font-mono text-xs tabular-nums text-white/65">
                <span>{formatBytes(item.media.size)}</span>
                {item.media.width && item.media.height && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.media.width}×{item.media.height}
                    </span>
                  </>
                )}
                {item.media.duration ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatDuration(item.media.duration)}</span>
                  </>
                ) : null}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {item.media.viewOnce ? (
                <span className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium text-white/90">
                  View once
                </span>
              ) : (
                <motion.button
                  whileTap={IOS_ICON_TAP}
                  type="button"
                  onClick={() => triggerDownload(item.blob, item.media.fileName)}
                  className="flex h-10 items-center gap-2 rounded-xl bg-white/12 px-3.5 text-xs font-medium text-white transition hover:bg-white/20"
                >
                  <Download className="h-4 w-4" />
                  <span className="hidden sm:inline">Save to device</span>
                </motion.button>
              )}
              {onDelete && (
                <motion.button
                  whileTap={IOS_ICON_TAP}
                  type="button"
                  onClick={() => onDelete(item)}
                  aria-label="Delete from device"
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-white/80 transition hover:bg-[#B42318]/80 hover:text-white"
                >
                  <Trash2 className="h-4 w-4" />
                </motion.button>
              )}
              <motion.button
                whileTap={IOS_ICON_TAP}
                type="button"
                onClick={onClose}
                aria-label="Close viewer"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-5 w-5" />
              </motion.button>
            </div>
          </motion.div>

          {/* Media stage with iOS swipe-to-dismiss */}
          <div
            className="relative z-10 flex min-h-0 flex-1 items-center justify-center p-4 sm:p-8"
            onClick={(e) => {
              if (e.target === e.currentTarget) onClose();
            }}
          >
            <motion.div
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={0.65}
              onDragEnd={(_, info) => {
                if (Math.abs(info.offset.y) > 120 || Math.abs(info.velocity.y) > 650) {
                  onClose();
                }
              }}
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.88, opacity: 0 }}
              transition={IOS_SHEET_SPRING}
              style={{ y: dragY, scale: mediaScale }}
              className="flex max-h-full max-w-full cursor-grab items-center justify-center active:cursor-grabbing"
              onClick={(e) => e.stopPropagation()}
            >
              {item.media.kind === 'image' ? (
                <img
                  src={item.blobUrl}
                  alt={item.media.fileName}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="max-h-[82dvh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
                />
              ) : item.media.kind === 'video' ? (
                <video
                  src={item.blobUrl}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[82dvh] max-w-[92vw] rounded-2xl bg-black shadow-2xl"
                />
              ) : (
                <audio src={item.blobUrl} controls autoPlay className="w-[320px] max-w-full" />
              )}
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
