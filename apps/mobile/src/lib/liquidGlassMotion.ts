/**
 * Liquid Glass 弹簧：把 [responseSeconds, dampingRatio] 换成 Reanimated 物理量。
 * ω = 2π / response，stiffness = ω²，damping = 2 * dampingRatio * ω，mass = 1。
 *
 * 手势 / 动画 worklet 会调用这里的函数，因此弹簧与夹取都必须带 'worklet'。
 */
import { layout, motion } from '../design/tokens.js';

export type SpringPhysics = { mass: number; stiffness: number; damping: number };

export function finiteOr(value: number, fallback: number): number {
  'worklet';
  return Number.isFinite(value) ? value : fallback;
}

export function positiveSize(value: number, fallback = 1): number {
  'worklet';
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function springFromResponse(responseSeconds: number, dampingRatio: number): SpringPhysics {
  'worklet';
  const response = Math.max(0.001, finiteOr(responseSeconds, 0.4));
  const ratio = Math.max(0, finiteOr(dampingRatio, 1));
  const omega = (2 * Math.PI) / response;
  return {
    mass: 1,
    stiffness: omega * omega,
    damping: 2 * ratio * omega,
  };
}

export function lgSpring(kind: 'held' | 'heldLarge' | 'release' | 'releaseLarge' | 'glowIn' | 'glowOut' | 'lensSize' | 'lensMove'): SpringPhysics {
  'worklet';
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
    default:
      return springFromResponse(motion.lgLensMoveResponse, motion.lgLensMoveDamping);
  }
}

export function pressGrowthPx(shorterSide: number): number {
  if (shorterSide <= 48) return motion.lgPressGrowSmall;
  if (shorterSide <= 88) return (motion.lgPressGrowSmall + motion.lgPressGrowLarge) / 2;
  return motion.lgPressGrowLarge;
}

export function pressScaleForSize(shorterSide: number): number {
  const side = Math.max(1, finiteOr(shorterSide, 1));
  return 1 + pressGrowthPx(side) / side;
}

export function specularRadius(shorterSide: number): number {
  return Math.min(160, 1.5 * Math.max(1, finiteOr(shorterSide, 1))) / 2;
}

export function concentricRadii(rowHeight: number, padding: number): { inner: number; outer: number } {
  const inner = finiteOr(rowHeight, 0) * layout.lgRowRadiusScale;
  return { inner, outer: inner + finiteOr(padding, 0) };
}

export function clampOverdrag(value: number, limit = layout.lgOverdrag): number {
  'worklet';
  const safe = finiteOr(value, 0);
  const cap = Math.max(0, finiteOr(limit, layout.lgOverdrag));
  return Math.max(-cap, Math.min(cap, safe));
}

export function rubberBand(value: number, limit = layout.lgOverdrag): number {
  'worklet';
  const safe = finiteOr(value, 0);
  const cap = Math.max(0.001, finiteOr(limit, layout.lgOverdrag));
  const sign = safe < 0 ? -1 : 1;
  const abs = Math.abs(safe);
  if (abs <= cap) return safe;
  const extra = abs - cap;
  return sign * (cap + (cap * extra) / (cap + extra));
}

export function leanTowardFinger(translation: number, limit = layout.lgOverdrag): number {
  'worklet';
  return clampOverdrag(finiteOr(translation, 0) * 0.18, limit);
}
