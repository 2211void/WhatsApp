import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { AVATAR_COLORS, type PeerPresence } from '../types';
import { IOS_EASE, IOS_SHEET_SPRING, IOS_SNAP, IOS_TAP } from '../lib/motion';
import { Avatar } from './Avatar';

interface NewGroupModalProps {
  open: boolean;
  peers: PeerPresence[];
  onClose: () => void;
  onCreate: (title: string, color: string, selectedPeers: PeerPresence[]) => void;
}

export const NewGroupModal: React.FC<NewGroupModalProps> = ({
  open,
  peers,
  onClose,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [color, setColor] = useState(AVATAR_COLORS[1]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  const togglePeer = (peerId: string) => {
    setSelectedIds((prev) =>
      prev.includes(peerId) ? prev.filter((id) => id !== peerId) : [...prev, peerId]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = title.trim();
    if (!cleaned) {
      setError('Give your group a name.');
      return;
    }
    const chosen = peers.filter((p) => selectedIds.includes(p.peerId));
    onCreate(cleaned, color, chosen);
    setTitle('');
    setSelectedIds([]);
    setError('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: IOS_EASE }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#111B21]/45 backdrop-blur-[4px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-group-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 48, opacity: 0, scale: 0.97 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 36, opacity: 0, scale: 0.97 }}
            transition={IOS_SHEET_SPRING}
            className="w-full max-w-[420px] rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl dark:bg-[#202C33]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile iOS sheet handle */}
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D9D6CE] sm:hidden dark:bg-[#3A4A54]" />

            <div className="flex items-center justify-between">
              <h2
                id="new-group-title"
                className="text-[18px] font-semibold tracking-tight text-[#111B21] dark:text-[#E9EDEF]"
              >
                New group chat
              </h2>
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F3EE] text-[#54656F] transition hover:bg-[#ECEAE4] dark:bg-[#2A3942] dark:text-[#AEBAC1]"
              >
                <X className="h-4.5 w-4.5" />
              </motion.button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-5">
              <div>
                <label
                  htmlFor="group-name-input"
                  className="block text-[13px] font-medium text-[#54656F] dark:text-[#AEBAC1]"
                >
                  Group name
                </label>
                <input
                  id="group-name-input"
                  type="text"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g. Weekend Trip, Family Photos"
                  maxLength={50}
                  autoFocus
                  className="mt-1.5 h-11 w-full rounded-2xl border border-[#D9D6CE] bg-[#FAF9F6] px-3.5 text-sm text-[#111B21] placeholder:text-[#8696A0] transition focus:border-[#008069] focus:bg-white focus:outline-none dark:border-[#2A3942] dark:bg-[#111B21] dark:text-[#E9EDEF]"
                />
                {error && <p className="mt-1 text-xs text-[#B42318]">{error}</p>}
              </div>

              <div>
                <span className="block text-[13px] font-medium text-[#54656F] dark:text-[#AEBAC1]">
                  Group color
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {AVATAR_COLORS.map((swatch) => (
                    <motion.button
                      key={swatch}
                      whileTap={{ scale: 0.82 }}
                      type="button"
                      onClick={() => setColor(swatch)}
                      style={{ backgroundColor: swatch }}
                      aria-label={`Select color ${swatch}`}
                      className={`h-6 w-6 rounded-full transition ${
                        color === swatch
                          ? 'ring-2 ring-[#111B21] ring-offset-2 dark:ring-white dark:ring-offset-[#202C33]'
                          : 'hover:scale-105'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-[13px] font-medium text-[#54656F] dark:text-[#AEBAC1]">
                  Add people online now ({selectedIds.length} selected)
                </span>
                {peers.length === 0 ? (
                  <p className="mt-2 rounded-2xl bg-[#F7F6F3] p-3.5 text-xs leading-relaxed text-[#667781] dark:bg-[#111B21] dark:text-[#8696A0]">
                    No other devices are online right now. You can still create the group and use it locally on this device.
                  </p>
                ) : (
                  <div className="thin-scroll mt-2 max-h-48 space-y-1 overflow-y-auto pr-1">
                    {peers.map((peer) => {
                      const active = selectedIds.includes(peer.peerId);
                      return (
                        <motion.button
                          key={peer.peerId}
                          whileTap={{ scale: 0.98 }}
                          type="button"
                          onClick={() => togglePeer(peer.peerId)}
                          className={`flex min-h-[52px] w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition ${
                            active
                              ? 'bg-[#008069]/10 dark:bg-[#00A884]/15'
                              : 'hover:bg-[#F7F6F3] dark:hover:bg-[#2A3942]'
                          }`}
                        >
                          <Avatar
                            name={peer.name}
                            color={peer.color}
                            src={peer.avatar}
                            size="sm"
                            online
                          />
                          <span className="flex-1 truncate text-sm font-medium text-[#111B21] dark:text-[#E9EDEF]">
                            {peer.name}
                          </span>
                          <motion.span
                            animate={{ scale: active ? 1 : 0.92 }}
                            transition={IOS_SNAP}
                            className={`flex h-5 w-5 items-center justify-center rounded-full border transition ${
                              active
                                ? 'border-[#008069] bg-[#008069] text-white dark:border-[#00A884] dark:bg-[#00A884] dark:text-[#0B141A]'
                                : 'border-[#C7C5BE] dark:border-[#4A5A64]'
                            }`}
                          >
                            {active && <Check className="h-3 w-3" strokeWidth={3} />}
                          </motion.span>
                        </motion.button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1 pb-safe sm:pb-0">
                <motion.button
                  whileTap={IOS_TAP}
                  type="button"
                  onClick={onClose}
                  className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-[#54656F] hover:bg-[#F4F3EE] dark:text-[#AEBAC1] dark:hover:bg-[#2A3942]"
                >
                  Cancel
                </motion.button>
                <motion.button
                  whileTap={IOS_TAP}
                  type="submit"
                  className="min-h-[42px] rounded-xl bg-[#008069] px-5 text-sm font-semibold text-white transition hover:bg-[#017561] dark:bg-[#00A884] dark:text-[#0B141A]"
                >
                  Create group
                </motion.button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
