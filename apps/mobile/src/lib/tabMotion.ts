import { motion } from '../design/tokens.js';
import { clampOverdrag, finiteOr, positiveSize } from './liquidGlassMotion';

const clampPosition = (value: number, count: number) => {
  'worklet';
  const safeCount = Math.max(1, Math.round(finiteOr(count, 1)));
  return Math.max(0, Math.min(safeCount - 1, finiteOr(value, 0)));
};

export function tabPositionDuringGesture(start: number, translationX: number, tabWidth: number, count: number): number {
  'worklet';
  const width = positiveSize(tabWidth, 1);
  const safeCount = Math.max(1, Math.round(finiteOr(count, 1)));
  const raw = finiteOr(start, 0) + finiteOr(translationX, 0) / width;
  const min = 0;
  const max = safeCount - 1;
  if (raw < min) return min + clampOverdrag((raw - min) * width) / width;
  if (raw > max) return max + clampOverdrag((raw - max) * width) / width;
  return raw;
}

export function tabIndexAfterGesture(position: number, velocityX: number, tabWidth: number, count: number): number {
  'worklet';
  const width = positiveSize(tabWidth, 1);
  const safeCount = Math.max(1, Math.round(finiteOr(count, 1)));
  const projected = finiteOr(position, 0) + (finiteOr(velocityX, 0) / width) * motion.tabPillVelocityScale;
  return Math.round(clampPosition(projected, safeCount));
}

export function tabVelocityForSpring(velocityX: number, tabWidth: number): number {
  'worklet';
  return finiteOr(velocityX, 0) / positiveSize(tabWidth, 1);
}
