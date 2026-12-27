/**
 * 玻璃控件拖动的纯函数：菜单 / 标签栏 / 分段 / 开关 / 滑条 / 弹层。
 * 全部可在 Jest 与根目录 node:test 里跑，不依赖原生手势。
 */
import { finiteOr, positiveSize } from './liquidGlassMotion';

export function clampIndex(index: number, count: number): number {
  'worklet';
  const safeCount = Math.max(1, Math.round(finiteOr(count, 1)));
  const safe = Math.round(finiteOr(index, 0));
  return Math.max(0, Math.min(safeCount - 1, safe));
}

export function sliderProgressFromX(x: number, width: number): number {
  'worklet';
  return Math.max(0, Math.min(1, finiteOr(x, 0) / positiveSize(width, 1)));
}

export function sliderProgressFromValue(value: number, min: number, max: number): number {
  'worklet';
  const lo = finiteOr(min, 0);
  const hi = finiteOr(max, 1);
  const span = hi - lo;
  if (Math.abs(span) < 0.0001) return 0;
  return Math.max(0, Math.min(1, (finiteOr(value, lo) - lo) / span));
}

export function sliderValueFromProgress(progress: number, min: number, max: number): number {
  'worklet';
  const lo = finiteOr(min, 0);
  const hi = finiteOr(max, 1);
  const span = hi - lo;
  const t = Math.max(0, Math.min(1, finiteOr(progress, 0)));
  return lo + t * span;
}

export function sliderValueAfterStep(
  current: number,
  min: number,
  max: number,
  direction: 'increment' | 'decrement',
  step?: number,
): number {
  'worklet';
  const first = finiteOr(min, 0);
  const second = finiteOr(max, 1);
  const lower = Math.min(first, second);
  const upper = Math.max(first, second);
  const defaultStep = (upper - lower) / 20 || 1;
  const magnitude = Math.abs(finiteOr(step ?? Number.NaN, defaultStep)) || defaultStep;
  const safeCurrent = Math.max(lower, Math.min(upper, finiteOr(current, lower)));
  const next = safeCurrent + (direction === 'increment' ? magnitude : -magnitude);
  return Math.max(lower, Math.min(upper, next));
}

export function switchValueAfterDrag(translationX: number, current: boolean, threshold = 12): boolean {
  'worklet';
  const dx = finiteOr(translationX, 0);
  const gate = Math.max(1, finiteOr(threshold, 12));
  if (dx >= gate) return true;
  if (dx <= -gate) return false;
  return current;
}

export function segmentedIndexAfterSwipe(
  startIndex: number,
  translationX: number,
  velocityX: number,
  itemWidth: number,
  count: number,
): number {
  'worklet';
  const width = positiveSize(itemWidth, 1);
  const start = clampIndex(startIndex, count);
  const projected = start + finiteOr(translationX, 0) / width + (finiteOr(velocityX, 0) / width) * 0.18;
  return clampIndex(projected, count);
}

export function sheetShouldClose(dragY: number, velocityY: number, distance = 76, velocity = 900): boolean {
  'worklet';
  return finiteOr(dragY, 0) > finiteOr(distance, 76) || finiteOr(velocityY, 0) > finiteOr(velocity, 900);
}

export function sheetDragOffset(start: number, translationY: number): number {
  'worklet';
  return Math.max(0, finiteOr(start, 0) + finiteOr(translationY, 0));
}

/** 只有从滑块起步并拖到轨道末端才确认，防止误触行尾。 */
export function confirmSlideProgress(startX: number, delta: number, width: number, thumb: number) {
  'worklet';
  if (!Number.isFinite(startX) || startX < 0 || startX > thumb || width <= thumb) return 0;
  return sliderProgressFromX(delta, width - thumb);
}
