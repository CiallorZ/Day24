import { motion } from '../design/tokens.js';
import { clampOverdrag } from './liquidGlassMotion';

const clampPosition = (value: number, count: number) => {
  'worklet';
  return Math.max(0, Math.min(count - 1, value));
};

export function tabPositionDuringGesture(start: number, translationX: number, tabWidth: number, count: number): number {
  'worklet';
  const width = Math.max(1, tabWidth);
  const raw = start + translationX / width;
  const min = 0;
  const max = count - 1;
  if (raw < min) return min + clampOverdrag((raw - min) * width) / width;
  if (raw > max) return max + clampOverdrag((raw - max) * width) / width;
  return raw;
}

export function tabIndexAfterGesture(position: number, velocityX: number, tabWidth: number, count: number): number {
  'worklet';
  const projected = position + (velocityX / Math.max(1, tabWidth)) * motion.tabPillVelocityScale;
  return Math.round(clampPosition(projected, count));
}
