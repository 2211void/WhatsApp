import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Download, Film, Image as ImageIcon, Mic } from 'lucide-react';
import type { StoredMediaBlob } from '../types';
import { formatBytes, formatDuration, triggerDownload } from '../lib/format';
import { IOS_EASE, IOS_SNAP } from '../lib/motion';
import type { LightboxItem } from './MediaLightbox';

interface MediaGalleryPanelProps {
  mediaItems: StoredMediaBlob[];
  onOpenLightbox: (item: LightboxItem) => void;
}

type GalleryFilter = 'all' | 'image' | 'video' | 'audio';

export const MediaGalleryPanel: React.FC<MediaGalleryPanelProps> = ({
  mediaItems,
  onOpenLightbox,
}) => {
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [urls, setUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    const created: Record<string, string> = {};
    for (const item of mediaItems) {
      if (item.kind === 'image' && item.blob) {
        created[item.mediaId] = URL.createObjectURL(item.blob);
      }
    }
    setUrls(created);
    return () => {
      for (const u of Object.values(created)) {
        URL.revokeObjectURL(u);
      }
    };
  }, [mediaItems]);

  const filtered = mediaItems.filter((m) => filter === 'all' || m.kind === filter);

  const openItem = (item: StoredMediaBlob) => {
    const url = urls[item.mediaId] || URL.createObjectURL(item.blob);
    onOpenLightbox({
      media: {
        mediaId: item.mediaId,
        kind: item.kind,
        mimeType: item.mimeType,
        fileName: item.fileName,
        size: item.size,
        width: item.width,
        height: item.height,
        duration: item.duration,
        thumbnail: item.thumbnail,
      },
      blobUrl: url,
      blob: item.blob,
      messageId: item.messageId,
    });
  };

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#111B21]">
      <div className="border-b border-[#E5E3DD] px-4 py-3 dark:border-[#202C33]">
        <div className="relative flex items-center rounded-xl bg-[#F4F3EE] p-1 dark:bg-[#202C33]">
          {([
            ['all', 'All'],
            ['image', 'Photos'],
            ['video', 'Videos'],
            ['audio', 'Audio'],
          ] as Array<[GalleryFilter, string]>).map(([key, label]) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`relative z-10 min-h-[34px] flex-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors ${
                  active
                    ? 'text-[#111B21] dark:text-[#E9EDEF]'
                    : 'text-[#54656F] hover:text-[#111B21] dark:text-[#8696A0] dark:hover:text-[#E9EDEF]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="gallery-segment-pill"
                    transition={IOS_SNAP}
                    className="absolute inset-0 -z-10 rounded-lg bg-white shadow-[0_1px_4px_rgba(17,27,33,0.08)] dark:bg-[#111B21]"
                  />
                )}
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="thin-scroll flex-1 overflow-y-auto p-3">
        <AnimatePresence mode="wait">
          {filtered.length === 0 ? (
            <motion.div
              key={`empty-${filter}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: IOS_EASE }}
              className="flex flex-col items-center justify-center px-6 py-16 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F3EE] text-[#667781] dark:bg-[#202C33] dark:text-[#8696A0]">
                {filter === 'video' ? (
                  <Film className="h-5 w-5" />
                ) : filter === 'audio' ? (
                  <Mic className="h-5 w-5" />
                ) : (
                  <ImageIcon className="h-5 w-5" />
                )}
              </div>
              <p className="mt-3 text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                No {filter === 'all' ? 'media' : `${filter}s`} saved yet
              </p>
              <p className="mt-1 max-w-[240px] text-xs leading-relaxed text-[#667781] dark:text-[#8696A0]">
                Photos, videos, and voice notes shared in any chat appear here and stay strictly on your device.
              </p>
            </motion.div>
          ) : filter === 'audio' ? (
            <motion.div
              key="list-audio"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: IOS_EASE }}
              className="divide-y divide-[#ECEAE4] dark:divide-[#202C33]"
            >
              {filtered.map((item) => (
                <motion.div
                  key={item.mediaId}
                  whileTap={{ scale: 0.985 }}
                  className="flex min-h-[60px] items-center gap-3 py-2.5 px-1"
                >
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#008069]/10 text-[#008069] dark:bg-[#00A884]/15 dark:text-[#00A884]"
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                      {item.fileName}
                    </p>
                    <p className="font-mono text-xs tabular-nums text-[#667781] dark:text-[#8696A0]">
                      {formatDuration(item.duration)} · {formatBytes(item.size)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerDownload(item.blob, item.fileName)}
                    aria-label="Download audio"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#54656F] hover:bg-[#F4F3EE] dark:text-[#AEBAC1] dark:hover:bg-[#202C33]"
                  >
                    <Download className="h-4 w-4" />
                  </button>
                </motion.div>
              ))}
            </motion.div>
          ) : (
            <motion.div
              key={`grid-${filter}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: IOS_EASE }}
              className="grid grid-cols-3 gap-1.5"
            >
              {filtered.map((item, idx) => {
                if (item.kind === 'audio') {
                  return (
                    <motion.button
                      key={item.mediaId}
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: Math.min(idx * 0.02, 0.16), ...IOS_SNAP }}
                      whileTap={{ scale: 0.94 }}
                      type="button"
                      onClick={() => openItem(item)}
                      className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl bg-[#F4F3EE] p-2 text-[#54656F] transition hover:bg-[#ECEAE4] dark:bg-[#202C33] dark:text-[#AEBAC1]"
                    >
                      <Mic className="h-5 w-5 text-[#008069] dark:text-[#00A884]" />
                      <span className="font-mono text-[10px] tabular-nums">
                        {formatDuration(item.duration)}
                      </span>
                    </motion.button>
                  );
                }
                const src =
                  item.kind === 'image' ? urls[item.mediaId] || item.thumbnail : item.thumbnail;
                return (
                  <motion.button
                    key={item.mediaId}
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: Math.min(idx * 0.02, 0.16), ...IOS_SNAP }}
                    whileTap={{ scale: 0.94 }}
                    type="button"
                    onClick={() => openItem(item)}
                    className="group relative aspect-square overflow-hidden rounded-xl bg-[#ECEAE4] dark:bg-[#202C33]"
                  >
                    {src ? (
                      <img
                        src={src}
                        alt={item.fileName}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition duration-300 ease-out group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#667781]">
                        <Film className="h-5 w-5" />
                      </div>
                    )}
                    {item.kind === 'video' && (
                      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/75 to-transparent px-1.5 pb-1 pt-4 font-mono text-[10px] tabular-nums text-white">
                        <Film className="h-3 w-3" />
                        <span>{formatDuration(item.duration)}</span>
                      </div>
                    )}
                  </motion.button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
