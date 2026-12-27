/// <reference types="jest" />
import {
  clampIndex,
  confirmSlideProgress,
  segmentedIndexAfterSwipe,
  sheetDragOffset,
  sheetShouldClose,
  sliderProgressFromValue,
  sliderProgressFromX,
  sliderValueAfterStep,
  sliderValueFromProgress,
  switchValueAfterDrag,
} from './glassGesture';
import { tabIndexAfterGesture, tabPositionDuringGesture, tabVelocityForSpring } from './tabMotion';

test('标签栏拖动在零宽与非有限值时保持有限位置', () => {
  expect(Number.isFinite(tabPositionDuringGesture(0, 40, 0, 3))).toBe(true);
  expect(Number.isFinite(tabPositionDuringGesture(Number.NaN, Number.POSITIVE_INFINITY, 80, 3))).toBe(true);
  expect(tabIndexAfterGesture(Number.NaN, Number.NaN, 0, 3)).toBe(0);
  expect(tabVelocityForSpring(Number.NaN, 0)).toBe(0);
});

test('菜单 / 标签栏滑动按位移与速度吸附到合法索引', () => {
  expect(tabIndexAfterGesture(tabPositionDuringGesture(0, 90, 80, 3), 0, 80, 3)).toBe(1);
  expect(tabIndexAfterGesture(tabPositionDuringGesture(1, -90, 80, 3), 0, 80, 3)).toBe(0);
  expect(tabIndexAfterGesture(0.2, 800, 80, 3)).toBe(1);
  expect(clampIndex(9, 3)).toBe(2);
  expect(clampIndex(-4, 3)).toBe(0);
});

test('分段控件横滑与开关拖动不会给出越界结果', () => {
  expect(segmentedIndexAfterSwipe(0, 50, 0, 40, 2)).toBe(1);
  expect(segmentedIndexAfterSwipe(1, -80, -400, 40, 2)).toBe(0);
  expect(segmentedIndexAfterSwipe(0, Number.NaN, Number.NaN, 0, 2)).toBe(0);
  expect(switchValueAfterDrag(20, false)).toBe(true);
  expect(switchValueAfterDrag(-20, true)).toBe(false);
  expect(switchValueAfterDrag(2, true)).toBe(true);
});

test('滑条与弹层拖动夹住进度并识别关闭阈值', () => {
  expect(sliderProgressFromX(50, 100)).toBe(0.5);
  expect(sliderProgressFromX(Number.NaN, 0)).toBe(0);
  expect(sliderValueFromProgress(0.25, 0, 8)).toBe(2);
  expect(sliderProgressFromValue(4, 0, 8)).toBe(0.5);
  expect(sliderProgressFromValue(-4, 0, 8)).toBe(0);
  expect(sliderProgressFromValue(12, 0, 8)).toBe(1);
  expect(sliderProgressFromValue(2, 8, 0)).toBe(0.75);
  expect(sliderProgressFromValue(Number.NaN, 2, 2)).toBe(0);
  expect(sliderValueAfterStep(0.5, 0, 1, 'increment')).toBeCloseTo(0.55);
  expect(sliderValueAfterStep(0, 0, 1, 'decrement')).toBe(0);
  expect(sliderValueAfterStep(1, 0, 1, 'increment')).toBe(1);
  expect(sliderValueAfterStep(4, 8, 0, 'decrement', 2)).toBe(2);
  expect(sliderValueAfterStep(Number.NaN, 2, 2, 'increment')).toBe(2);
  expect(sheetDragOffset(0, -12)).toBe(0);
  expect(sheetDragOffset(10, 20)).toBe(30);
  expect(sheetShouldClose(80, 0)).toBe(true);
  expect(sheetShouldClose(10, 1200)).toBe(true);
  expect(sheetShouldClose(10, 10)).toBe(false);
});

test('移除城市需要从滑块起步且向右拖动，空轨道和越界起点不能确认', () => {
  expect(confirmSlideProgress(22, 164, 208, 44)).toBe(1);
  expect(confirmSlideProgress(22, 82, 208, 44)).toBe(0.5);
  expect(confirmSlideProgress(130, 190, 208, 44)).toBe(0);
  expect(confirmSlideProgress(22, 100, 0, 44)).toBe(0);
  expect(confirmSlideProgress(22, -100, 208, 44)).toBe(0);
});
