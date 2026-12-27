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
  // Liquid Glass UI 的按压增幅与短边成比例，大按钮只增长到上限。
  return Math.min(motion.lgPressGrowthLimit, positiveSize(shorterSide) * motion.lgPressGrowthRatio);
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

// 按 Liquid Glass UI 的 PULL 模型，小按钮跟随起点，大按钮越过边缘才跟随。
export function leanTowardFinger(translation: number, length = 44, origin = 0, axis = length): number {
  'worklet';
  const delta = finiteOr(translation, 0);
  const small = length <= 72;
  const reach = small ? 4 + 0.15 * length : Math.min(10, 3 + 0.04 * length);
  const outside = Math.min(0, origin + delta) + Math.max(0, origin + delta - axis);
  const pull = small ? delta : outside;
  return reach * pull / (Math.abs(pull) + reach / 0.55);
}
