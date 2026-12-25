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

export function sliderValueFromProgress(progress: number, min: number, max: number): number {
  'worklet';
  const lo = finiteOr(min, 0);
  const hi = finiteOr(max, 1);
  const span = hi - lo;
  const t = Math.max(0, Math.min(1, finiteOr(progress, 0)));
  return lo + t * span;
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
