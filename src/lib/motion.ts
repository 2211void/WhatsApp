import type { Transition } from 'framer-motion';

// Apple iOS cubic-bezier used for push navigation, sheets, and tab transitions
export const IOS_EASE = [0.32, 0.72, 0, 1] as const;

// General UI spring — responsive, damped, zero wobble
export const IOS_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 36,
  mass: 0.85,
};

// Snappy spring for segmented controls, toggles, pills, and reactions
export const IOS_SNAP: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 38,
  mass: 0.75,
};

// Smooth sheet & modal transition
export const IOS_SHEET_SPRING: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 34,
  mass: 0.9,
};

// Crisp iMessage/WhatsApp-style bubble pop-in
export const IOS_BUBBLE_SPRING: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 31,
  mass: 0.72,
};

// Shared tap scale for tactile buttons
export const IOS_TAP = { scale: 0.96 };
export const IOS_ICON_TAP = { scale: 0.88 };
