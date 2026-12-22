import React, { useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface EmojiBurstProps {
  emoji: string | null;
  triggerId: number;
}

export const EmojiBurst: React.FC<EmojiBurstProps> = ({ emoji, triggerId }) => {
  const particles = useMemo(() => {
    if (!emoji) return [];
    return Array.from({ length: 14 }, (_, i) => {
      const left = 10 + (i * 80) / 13 + ((i % 3) - 1) * 3;
      const delay = (i % 5) * 0.05;
      const duration = 1.25 + (i % 4) * 0.16;
      const drift = (i % 2 === 0 ? 1 : -1) * (18 + (i % 3) * 14);
      const size = 22 + (i % 3) * 10;
      return { id: `${triggerId}_${i}`, left, delay, duration, drift, size };
    });
  }, [emoji, triggerId]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[55] overflow-hidden">
      <AnimatePresence>
        {emoji &&
          particles.map((p) => (
            <motion.span
              key={p.id}
              initial={{ opacity: 0, y: '88vh', x: 0, scale: 0.4 }}
              animate={{
                opacity: [0, 1, 1, 0],
                y: '14vh',
                x: p.drift,
                scale: [0.5, 1.15, 0.95],
              }}
              exit={{ opacity: 0 }}
              transition={{ duration: p.duration, delay: p.delay, ease: [0.22, 1, 0.36, 1] }}
              style={{ left: `${p.left}%`, fontSize: p.size }}
              className="absolute top-0 select-none drop-shadow-sm"
            >
              {emoji}
            </motion.span>
          ))}
      </AnimatePresence>
    </div>
  );
};
