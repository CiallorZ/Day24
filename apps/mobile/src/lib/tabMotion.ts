import { motion } from '../design/tokens.js';

const clampPosition = (value: number, count: number) => {
  'worklet';
  return Math.max(0, Math.min(count - 1, value));
};

export function tabPositionDuringGesture(start: number, translationX: number, tabWidth: number, count: number): number {
  'worklet';
  return clampPosition(start + translationX / Math.max(1, tabWidth), count);
}

export function tabIndexAfterGesture(position: number, velocityX: number, tabWidth: number, count: number): number {
  'worklet';
  const projected = position + (velocityX / Math.max(1, tabWidth)) * motion.tabPillVelocityScale;
  return Math.round(clampPosition(projected, count));
}
