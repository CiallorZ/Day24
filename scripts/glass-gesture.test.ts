import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampIndex,
  segmentedIndexAfterSwipe,
  sheetShouldClose,
  sliderProgressFromX,
  switchValueAfterDrag,
} from '../apps/mobile/src/lib/glassGesture.js';
import { tabIndexAfterGesture, tabPositionDuringGesture, tabVelocityForSpring } from '../apps/mobile/src/lib/tabMotion.js';
import { finiteOr, lgSpring, positiveSize } from '../apps/mobile/src/lib/liquidGlassMotion.js';

test('标签栏滑动：零宽 / NaN 不会产出非有限位置', () => {
  assert.equal(Number.isFinite(tabPositionDuringGesture(0.2, 24, 0, 3)), true);
  assert.equal(Number.isFinite(tabPositionDuringGesture(Number.NaN, 12, 80, 3)), true);
  const recovered = tabIndexAfterGesture(Number.POSITIVE_INFINITY, 400, 80, 3);
  assert.equal(Number.isFinite(recovered), true);
  assert.equal(recovered >= 0 && recovered <= 2, true);
  assert.equal(tabVelocityForSpring(200, 0), 200);
});

test('标签栏滑动：位移过半吸附，轻扫可跨格', () => {
  assert.equal(tabIndexAfterGesture(tabPositionDuringGesture(0, 48, 80, 3), 0, 80, 3), 1);
  assert.equal(tabIndexAfterGesture(0.25, 500, 80, 3), 1);
  assert.equal(clampIndex(8, 3), 2);
});

test('分段 / 开关 / 滑条 / 弹层拖动都有边界保护', () => {
  assert.equal(segmentedIndexAfterSwipe(0, 60, 0, 48, 2), 1);
  assert.equal(switchValueAfterDrag(-18, true), false);
  assert.equal(sliderProgressFromX(120, 80), 1);
  assert.equal(sheetShouldClose(90, 0), true);
  assert.equal(positiveSize(0, 1), 1);
  assert.equal(finiteOr(Number.NaN, 4), 4);
  assert.equal(lgSpring('lensMove').mass, 1);
});
