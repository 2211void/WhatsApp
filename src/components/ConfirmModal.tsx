import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { IOS_EASE, IOS_SNAP, IOS_TAP } from '../lib/motion';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = false,
  onConfirm,
  onCancel,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: IOS_EASE }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111B21]/45 p-4 backdrop-blur-[4px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          onClick={onCancel}
        >
          <motion.div
            initial={{ opacity: 0, scale: 1.08 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={IOS_SNAP}
            className="w-full max-w-[360px] rounded-3xl bg-white/95 p-6 shadow-2xl backdrop-blur-xl dark:bg-[#202C33]/95"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="confirm-title"
              className="text-[17px] font-semibold tracking-tight text-[#111B21] dark:text-[#E9EDEF]"
            >
              {title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#54656F] dark:text-[#AEBAC1]">
              {description}
            </p>
            <div className="mt-6 flex items-center justify-end gap-2">
              <motion.button
                whileTap={IOS_TAP}
                type="button"
                onClick={onCancel}
                className="min-h-[42px] rounded-xl px-4 text-sm font-medium text-[#54656F] transition hover:bg-[#F4F3EE] dark:text-[#AEBAC1] dark:hover:bg-[#2A3942]"
              >
                {cancelLabel}
              </motion.button>
              <motion.button
                whileTap={IOS_TAP}
                type="button"
                onClick={onConfirm}
                className={`min-h-[42px] rounded-xl px-4 text-sm font-semibold text-white transition ${
                  danger
                    ? 'bg-[#B42318] hover:bg-[#912018]'
                    : 'bg-[#008069] hover:bg-[#017561] dark:bg-[#00A884] dark:text-[#0B141A]'
                }`}
              >
                {confirmLabel}
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
