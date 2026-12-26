/// <reference types="jest" />
import { FIGURE_MAX_FONT_SCALE, countUpFrame, shouldAnimateCountUp } from '@/lib/figureA11y';

test('减少动态效果时 CountUp 直接显示终值', () => {
  expect(shouldAnimateCountUp(true)).toBe(false);
  expect(shouldAnimateCountUp(false)).toBe(true);
});

test('英雄数字允许有上限的字体缩放', () => {
  expect(FIGURE_MAX_FONT_SCALE).toBeGreaterThan(1);
  expect(FIGURE_MAX_FONT_SCALE).toBeLessThanOrEqual(1.35);
});

test('CountUp 从上一显示值缓出，不闪回 0', () => {
  expect(countUpFrame(8, 8, 0)).toBe(8);
  expect(countUpFrame(5, 4, 0)).toBe(5);
  expect(countUpFrame(5, 4, 1)).toBe(4);
  expect(countUpFrame(0, 8, 0.5)).toBe(7);
  expect(countUpFrame(5, 4, 2)).toBe(4);
});
