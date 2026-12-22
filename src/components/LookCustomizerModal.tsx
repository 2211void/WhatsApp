import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Moon, Sun, X } from 'lucide-react';
import {
  ACCENT_PRESETS,
  WALLPAPER_PRESETS,
  type AccentTheme,
  type WallpaperTheme,
} from '../types';
import { IOS_EASE, IOS_SHEET_SPRING, IOS_SNAP, IOS_TAP } from '../lib/motion';

interface LookCustomizerModalProps {
  open: boolean;
  theme: 'light' | 'dark';
  wallpaper: WallpaperTheme;
  accent: AccentTheme;
  onSetTheme: (theme: 'light' | 'dark') => void;
  onSetWallpaper: (wallpaper: WallpaperTheme) => void;
  onSetAccent: (accent: AccentTheme) => void;
  onClose: () => void;
}

export const LookCustomizerModal: React.FC<LookCustomizerModalProps> = ({
  open,
  theme,
  wallpaper,
  accent,
  onSetTheme,
  onSetWallpaper,
  onSetAccent,
  onClose,
}) => {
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
            className="w-full max-w-[420px] rounded-t-3xl bg-white/95 p-6 shadow-2xl backdrop-blur-xl sm:rounded-3xl dark:bg-[#182229]/95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#D9D6CE] sm:hidden dark:bg-[#3A4A54]" />

            <div className="flex items-center justify-between">
              <h2 className="text-[18px] font-semibold tracking-tight text-[#111B21] dark:text-[#E9EDEF]">
                Appearance & Look
              </h2>
              <motion.button
                whileTap={{ scale: 0.88 }}
                type="button"
                onClick={onClose}
                aria-label="Close appearance settings"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F3EE] text-[#54656F] dark:bg-[#2A3942] dark:text-[#AEBAC1]"
              >
                <X className="h-4.5 w-4.5" />
              </motion.button>
            </div>

            {/* Light / Dark Segmented Mode */}
            <div className="mt-5">
              <span className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0]">
                Mode
              </span>
              <div className="relative mt-2 grid grid-cols-2 rounded-2xl bg-[#F4F3EE] p-1 dark:bg-[#0B141A]">
                {([
                  ['light', 'Light', Sun],
                  ['dark', 'Dark', Moon],
                ] as const).map(([key, label, Icon]) => {
                  const active = theme === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onSetTheme(key)}
                      className={`relative z-10 flex min-h-[40px] items-center justify-center gap-2 rounded-xl text-sm font-medium transition-colors ${
                        active
                          ? 'text-[#111B21] dark:text-[#E9EDEF]'
                          : 'text-[#667781] dark:text-[#8696A0]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="look-mode-pill"
                          transition={IOS_SNAP}
                          className="absolute inset-0 -z-10 rounded-xl bg-white shadow-sm dark:bg-[#202C33]"
                        />
                      )}
                      <Icon className="h-4 w-4" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Animated Chat Wallpapers */}
            <div className="mt-6">
              <span className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0]">
                Chat backdrop
              </span>
              <div className="mt-2.5 grid grid-cols-5 gap-2">
                {WALLPAPER_PRESETS.map((preset) => {
                  const active = wallpaper === preset.id;
                  return (
                    <motion.button
                      key={preset.id}
                      whileTap={IOS_TAP}
                      type="button"
                      onClick={() => onSetWallpaper(preset.id)}
                      className="flex flex-col items-center gap-1.5 text-center"
                    >
                      <span
                        style={{
                          background: theme === 'dark' ? preset.swatchDark : preset.swatchLight,
                        }}
                        className={`relative flex h-14 w-full items-center justify-center rounded-2xl border transition ${
                          active
                            ? 'border-transparent ring-2 ring-[#111B21] ring-offset-2 dark:ring-white dark:ring-offset-[#182229]'
                            : 'border-[#E5E3DD] dark:border-[#2A3942]'
                        }`}
                      >
                        {active && (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#111B21]/75 text-white dark:bg-white dark:text-[#0B141A]">
                            <Check className="h-3.5 w-3.5" strokeWidth={3} />
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-medium text-[#54656F] dark:text-[#AEBAC1]">
                        {preset.label}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            {/* Accent Color Swatches */}
            <div className="mt-6 pb-safe sm:pb-0">
              <span className="block text-xs font-medium text-[#54656F] dark:text-[#8696A0]">
                Bubble & accent color
              </span>
              <div className="mt-2.5 grid grid-cols-5 gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const active = accent === preset.id;
                  const swatch = theme === 'dark' ? preset.darkPrimary : preset.primary;
                  return (
                    <motion.button
                      key={preset.id}
                      whileTap={IOS_TAP}
                      type="button"
                      onClick={() => onSetAccent(preset.id)}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <span
                        style={{ backgroundColor: swatch }}
                        className={`flex h-10 w-10 items-center justify-center rounded-full text-white transition ${
                          active
                            ? 'ring-2 ring-[#111B21] ring-offset-2 dark:ring-white dark:ring-offset-[#182229]'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        {active && <Check className="h-4 w-4" strokeWidth={3} />}
                      </span>
                      <span className="text-[11px] font-medium text-[#54656F] dark:text-[#AEBAC1]">
                        {preset.label}
                      </span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
