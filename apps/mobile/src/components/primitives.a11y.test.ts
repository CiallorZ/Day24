/// <reference types="jest" />
import { FIGURE_MAX_FONT_SCALE, shouldAnimateCountUp } from '@/lib/figureA11y';

test('减少动态效果时 CountUp 直接显示终值', () => {
  expect(shouldAnimateCountUp(true)).toBe(false);
  expect(shouldAnimateCountUp(false)).toBe(true);
});

test('英雄数字允许有上限的字体缩放', () => {
  expect(FIGURE_MAX_FONT_SCALE).toBeGreaterThan(1);
  expect(FIGURE_MAX_FONT_SCALE).toBeLessThanOrEqual(1.35);
});
