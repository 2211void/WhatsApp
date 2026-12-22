import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MessageSquare, Trash2, X } from 'lucide-react';
import { QUICK_VIBES, type PeerPresence, type PeerVibe } from '../types';
import { IOS_EASE, IOS_SHEET_SPRING, IOS_SNAP, IOS_TAP } from '../lib/motion';
import { Avatar } from './Avatar';

interface VibeEditorModalProps {
  open: boolean;
  currentVibe?: PeerVibe;
  onSave: (vibe?: PeerVibe) => void;
  onClose: () => void;
}

const VIBE_EMOJIS = ['⚡', '☕', '🎧', '📸', '🎮', '🌙', '🔥', '😎', '🌿', '✈️', '💻', '🎉'];

export const VibeEditorModal: React.FC<VibeEditorModalProps> = ({
  open,
  currentVibe,
  onSave,
  onClose,
}) => {
  const [emoji, setEmoji] = useState(currentVibe?.emoji || '⚡');
  const [text, setText] = useState(currentVibe?.text || '');

  useEffect(() => {
    if (open) {
      setEmoji(currentVibe?.emoji || '⚡');
      setText(currentVibe?.text || '');
    }
  }, [open, currentVibe]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: IOS_EASE }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#0B141A]/50 backdrop-blur-[4px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 48, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 36, opacity: 0, scale: 0.96 }}
            transition={IOS_SHEET_SPRING}
            className="w-full max-w-[400px] rounded-t-3xl bg-white/95 p-6 shadow-2xl backdrop-blur-xl sm:rounded-3xl dark:bg-[#182229]/95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D9D6CE] sm:hidden dark:bg-[#3A4A54]" />
            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                Share a live status
              </h2>
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F3EE] text-[#54656F] dark:bg-[#2A3942] dark:text-[#AEBAC1]"
              >
                <X className="h-4.5 w-4.5" />
              </motion.button>
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {VIBE_EMOJIS.map((e) => (
                <motion.button
                  key={e}
                  whileTap={{ scale: 0.82 }}
                  type="button"
                  onClick={() => setEmoji(e)}
                  className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg transition ${
                    emoji === e
                      ? 'nc-accent-soft ring-2 ring-[var(--nc-accent)]'
                      : 'bg-[#F4F3EE] hover:bg-[#ECEAE4] dark:bg-[#202C33]'
                  }`}
                >
                  {e}
                </motion.button>
              ))}
            </div>

            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="What are you up to right now?"
              maxLength={50}
              className="mt-4 h-11 w-full rounded-2xl border border-[#D9D6CE] bg-[#FAF9F6] px-4 text-sm text-[#111B21] placeholder:text-[#8696A0] focus:border-[var(--nc-accent)] focus:outline-none dark:border-[#2A3942] dark:bg-[#0B141A] dark:text-[#E9EDEF]"
            />

            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_VIBES.map((v) => (
                <button
                  key={v.text}
                  type="button"
                  onClick={() => {
                    setEmoji(v.emoji);
                    setText(v.text);
                  }}
                  className="rounded-xl bg-[#F4F3EE] px-2.5 py-1.5 text-xs font-medium text-[#54656F] transition hover:bg-[#ECEAE4] dark:bg-[#202C33] dark:text-[#AEBAC1] dark:hover:bg-[#2A3942]"
                >
                  {v.emoji} {v.text}
                </button>
              ))}
            </div>

            <div className="mt-6 flex items-center justify-between gap-2 pb-safe sm:pb-0">
              {currentVibe ? (
                <motion.button
                  whileTap={IOS_TAP}
                  type="button"
                  onClick={() => {
                    onSave(undefined);
                    onClose();
                  }}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-[#B42318] hover:bg-[#B42318]/10 dark:text-[#F97066]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </motion.button>
              ) : (
                <span />
              )}

              <motion.button
                whileTap={IOS_TAP}
                transition={IOS_SNAP}
                type="button"
                onClick={() => {
                  const cleaned = text.trim();
                  if (!cleaned) {
                    onSave({ emoji, text: 'Online', updatedAt: Date.now() });
                  } else {
                    onSave({ emoji, text: cleaned, updatedAt: Date.now() });
                  }
                  onClose();
                }}
                className="nc-accent-bg min-h-[42px] rounded-xl px-5 text-sm font-semibold shadow-sm transition"
              >
                Post live status
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface VibeViewerModalProps {
  peer: PeerPresence | null;
  onClose: () => void;
  onMessagePeer: (peer: PeerPresence) => void;
}

export const VibeViewerModal: React.FC<VibeViewerModalProps> = ({
  peer,
  onClose,
  onMessagePeer,
}) => {
  return (
    <AnimatePresence>
      {peer && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B141A]/75 p-4 backdrop-blur-lg"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.88, opacity: 0, y: 12 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0, y: 8 }}
            transition={IOS_SHEET_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[340px] overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F2027] via-[#203A43] to-[#2C5364] p-7 text-center text-white shadow-2xl"
          >
            <div className="mx-auto inline-flex rounded-full p-1 vibe-ring">
              <div className="rounded-full bg-[#0F2027] p-0.5">
                <Avatar name={peer.name} color={peer.color} src={peer.avatar} size="xl" />
              </div>
            </div>

            <h3 className="mt-4 text-xl font-bold tracking-tight">{peer.name}</h3>
            {peer.vibe ? (
              <div className="mt-4 rounded-2xl bg-white/10 px-4 py-4 backdrop-blur-md">
                <div className="text-4xl">{peer.vibe.emoji}</div>
                <p className="mt-2 text-sm font-medium text-white/95">{peer.vibe.text}</p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-white/75">Online right now</p>
            )}

            <div className="mt-6 flex items-center gap-2">
              <motion.button
                whileTap={IOS_TAP}
                type="button"
                onClick={onClose}
                className="min-h-[44px] flex-1 rounded-2xl bg-white/12 text-sm font-medium text-white hover:bg-white/20"
              >
                Close
              </motion.button>
              <motion.button
                whileTap={IOS_TAP}
                type="button"
                onClick={() => {
                  onMessagePeer(peer);
                  onClose();
                }}
                className="nc-accent-bg flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl text-sm font-semibold"
              >
                <MessageSquare className="h-4 w-4" />
                Chat
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
