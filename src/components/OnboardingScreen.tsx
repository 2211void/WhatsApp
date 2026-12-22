import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Camera, HardDrive, MessageCircle, Moon, Sun, X } from 'lucide-react';
import { AVATAR_COLORS, type UserProfile } from '../types';
import { makeId, resizeAvatarToDataUrl } from '../lib/format';
import { IOS_EASE, IOS_SHEET_SPRING, IOS_SNAP, IOS_TAP } from '../lib/motion';
import { Avatar } from './Avatar';

interface OnboardingScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onComplete: (profile: UserProfile) => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  theme,
  onToggleTheme,
  onComplete,
}) => {
  const [name, setName] = useState('');
  const [color, setColor] = useState(AVATAR_COLORS[0]);
  const [avatar, setAvatar] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeAvatarToDataUrl(file);
      setAvatar(dataUrl);
    } catch {
      setError('Could not read that image. Try another photo.');
    }
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (cleaned.length < 1) {
      setError('Enter your name to begin.');
      return;
    }
    if (cleaned.length > 40) {
      setError('Please keep your name under 40 characters.');
      return;
    }
    onComplete({
      peerId: makeId('p'),
      name: cleaned,
      color,
      avatar,
      about: 'Stored locally on this device',
      createdAt: Date.now(),
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.28, ease: IOS_EASE }}
      className="chat-wallpaper relative flex min-h-full w-full items-center justify-center p-4 sm:p-8"
    >
      {/* Top-right Dark / Light mode switch */}
      <motion.button
        whileTap={{ scale: 0.9 }}
        type="button"
        onClick={onToggleTheme}
        aria-label="Toggle dark mode"
        className="ios-glass-light fixed right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-[#E5E3DD]/70 text-[#111B21] shadow-md transition dark:border-white/10 dark:text-[#E9EDEF]"
      >
        {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </motion.button>

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -12, scale: 0.96 }}
        transition={IOS_SHEET_SPRING}
        className="ios-glass-light w-full max-w-[440px] rounded-3xl border border-white/60 p-6 shadow-[0_24px_70px_rgba(17,27,33,0.18)] sm:p-8 dark:border-white/10 dark:shadow-[0_24px_80px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center gap-3">
          <motion.div
            initial={{ scale: 0.7, rotate: -10 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={IOS_SNAP}
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#008069] text-white shadow-sm"
          >
            <MessageCircle className="h-5 w-5" strokeWidth={2.2} />
          </motion.div>
          <span className="text-lg font-bold tracking-tight text-[#111B21] dark:text-[#E9EDEF]">
            NameChat
          </span>
        </div>

        <h1 className="mt-6 text-[26px] font-bold leading-tight tracking-tight text-[#111B21] [text-wrap:balance] dark:text-[#E9EDEF]">
          Just your name. Everything stays on your device.
        </h1>
        <p className="mt-2.5 text-[14.5px] leading-relaxed text-[#54656F] dark:text-[#8696A0]">
          No phone number, email, or account ID. Chat live and share photos or videos stored directly on this phone or laptop.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-6">
          {/* Avatar preview & photo upload */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <motion.div
                key={avatar || color}
                initial={{ scale: 0.88 }}
                animate={{ scale: 1 }}
                transition={IOS_SNAP}
              >
                <Avatar
                  name={name || 'You'}
                  color={color}
                  src={avatar}
                  size="xl"
                />
              </motion.div>
              <motion.button
                whileTap={{ scale: 0.86 }}
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Choose profile photo"
                className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#111B21] text-white transition hover:bg-[#008069] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008069] dark:border-[#111B21] dark:bg-[#2A3942]"
              >
                <Camera className="h-3.5 w-3.5" />
              </motion.button>
              <AnimatePresence>
                {avatar && (
                  <motion.button
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    transition={IOS_SNAP}
                    type="button"
                    onClick={() => setAvatar(undefined)}
                    aria-label="Remove profile photo"
                    className="absolute -top-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-white text-[#54656F] shadow-sm transition hover:text-[#B42318] dark:bg-[#202C33] dark:text-[#AEBAC1]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </motion.button>
                )}
              </AnimatePresence>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelect}
                className="hidden"
              />
            </div>

            <div className="flex-1">
              <span className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0]">
                Avatar color
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {AVATAR_COLORS.map((swatch) => (
                  <motion.button
                    key={swatch}
                    whileTap={{ scale: 0.82 }}
                    type="button"
                    onClick={() => {
                      setColor(swatch);
                      setAvatar(undefined);
                    }}
                    aria-label={`Select color ${swatch}`}
                    style={{ backgroundColor: swatch }}
                    className={`h-7 w-7 rounded-full transition ${
                      color === swatch && !avatar
                        ? 'ring-2 ring-[#111B21] ring-offset-2 dark:ring-white dark:ring-offset-[#111B21]'
                        : 'hover:scale-105'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Name field */}
          <div>
            <label
              htmlFor="display-name"
              className="block text-[13px] font-semibold text-[#111B21] dark:text-[#E9EDEF]"
            >
              Your name
            </label>
            <input
              id="display-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Maya, Sam, Alex"
              maxLength={40}
              autoFocus
              autoComplete="given-name"
              className="mt-1.5 h-12 w-full rounded-2xl border border-[#D9D6CE] bg-[#FAF9F6] px-4 text-[15px] text-[#111B21] placeholder:text-[#8696A0] transition focus:border-[#008069] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#008069]/15 dark:border-[#2A3942] dark:bg-[#202C33] dark:text-[#E9EDEF] dark:focus:border-[#00A884] dark:focus:bg-[#202C33]"
            />
            <AnimatePresence>
              {error && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: IOS_EASE }}
                  className="mt-1.5 text-xs font-medium text-[#B42318] dark:text-[#F97066]"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>
          </div>

          <motion.button
            whileTap={IOS_TAP}
            transition={IOS_SNAP}
            type="submit"
            className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#008069] px-5 text-[15px] font-semibold text-white shadow-sm transition hover:bg-[#017561] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#008069] focus-visible:ring-offset-2 dark:bg-[#00A884] dark:text-[#0B141A] dark:hover:bg-[#06CF9C]"
          >
            Start chatting
            <ArrowRight className="h-4 w-4" />
          </motion.button>
        </form>

        <div className="mt-6 flex items-start gap-2.5 border-t border-[#ECEAE4] pt-4 text-xs leading-relaxed text-[#667781] dark:border-[#202C33] dark:text-[#8696A0]">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-[#008069] dark:text-[#00A884]" />
          <span>
            No cloud database. Chats, photos, and videos save locally in this browser and transfer directly between open devices.
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
};
