/**
 * Liquid Glass 弹簧：把 [responseSeconds, dampingRatio] 换成 Reanimated 物理量。
 * ω = 2π / response，stiffness = ω²，damping = 2 * dampingRatio * ω，mass = 1。
 */
import { layout, motion } from '../design/tokens.js';

export type SpringPhysics = { mass: number; stiffness: number; damping: number };

export function springFromResponse(responseSeconds: number, dampingRatio: number): SpringPhysics {
  const response = Math.max(0.001, responseSeconds);
  const omega = (2 * Math.PI) / response;
  return {
    mass: 1,
    stiffness: omega * omega,
    damping: 2 * dampingRatio * omega,
  };
}

export function lgSpring(kind: 'held' | 'heldLarge' | 'release' | 'releaseLarge' | 'glowIn' | 'glowOut' | 'lensSize' | 'lensMove'): SpringPhysics {
  switch (kind) {
    case 'held':
      return springFromResponse(motion.lgHeldResponse, motion.lgHeldDamping);
    case 'heldLarge':
      return springFromResponse(motion.lgHeldLargeResponse, motion.lgHeldLargeDamping);
    case 'release':
      return springFromResponse(motion.lgReleaseResponse, motion.lgReleaseDamping);
    case 'releaseLarge':
      return springFromResponse(motion.lgReleaseLargeResponse, motion.lgReleaseLargeDamping);
    case 'glowIn':
      return springFromResponse(motion.lgGlowInResponse, motion.lgGlowInDamping);
    case 'glowOut':
      return springFromResponse(motion.lgGlowOutResponse, motion.lgGlowOutDamping);
    case 'lensSize':
      return springFromResponse(motion.lgLensSizeResponse, motion.lgLensSizeDamping);
    case 'lensMove':
      return springFromResponse(motion.lgLensMoveResponse, motion.lgLensMoveDamping);
  }
}

export function pressGrowthPx(shorterSide: number): number {
  if (shorterSide <= 48) return motion.lgPressGrowSmall;
  if (shorterSide <= 88) return (motion.lgPressGrowSmall + motion.lgPressGrowLarge) / 2;
  return motion.lgPressGrowLarge;
}

export function pressScaleForSize(shorterSide: number): number {
  const side = Math.max(1, shorterSide);
  return 1 + pressGrowthPx(side) / side;
}

export function specularRadius(shorterSide: number): number {
  return Math.min(160, 1.5 * Math.max(1, shorterSide)) / 2;
}

export function concentricRadii(rowHeight: number, padding: number): { inner: number; outer: number } {
  const inner = rowHeight * layout.lgRowRadiusScale;
  return { inner, outer: inner + padding };
}

export function clampOverdrag(value: number, limit = layout.lgOverdrag): number {
  'worklet';
  return Math.max(-limit, Math.min(limit, value));
}

export function rubberBand(value: number, limit = layout.lgOverdrag): number {
  'worklet';
  const sign = value < 0 ? -1 : 1;
  const abs = Math.abs(value);
  if (abs <= limit) return value;
  const extra = abs - limit;
  return sign * (limit + (limit * extra) / (limit + extra));
}

export function leanTowardFinger(translation: number, limit = layout.lgOverdrag): number {
  'worklet';
  return clampOverdrag(translation * 0.18, limit);
}
