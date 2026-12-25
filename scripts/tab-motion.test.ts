import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tabIndexAfterGesture, tabPositionDuringGesture } from '../apps/mobile/src/lib/tabMotion.js';

test('Dock 拖动从当前视觉位置接续，首尾过拖不超过 12pt', () => {
  assert.equal(tabPositionDuringGesture(0.35, 20, 80, 3), 0.6);
  assert.equal(tabPositionDuringGesture(0, -80, 80, 3), -12 / 80);
  assert.equal(tabPositionDuringGesture(2, 80, 80, 3), 2 + 12 / 80);
});

test('Dock 慢速拖动按最近标签吸附', () => {
  assert.equal(tabIndexAfterGesture(0.46, 0, 80, 3), 0);
  assert.equal(tabIndexAfterGesture(0.54, 0, 80, 3), 1);
});

test('Dock 快速轻扫可按速度跨过半格阈值', () => {
  assert.equal(tabIndexAfterGesture(0.25, 500, 80, 3), 1);
  assert.equal(tabIndexAfterGesture(1.75, -500, 80, 3), 1);
});

test('Dock 反向速度可抵消尚未过半的拖动', () => {
  assert.equal(tabIndexAfterGesture(0.55, -500, 80, 3), 0);
});

test('Dock 甩动不会越过首尾标签', () => {
  assert.equal(tabIndexAfterGesture(0, -2000, 80, 3), 0);
  assert.equal(tabIndexAfterGesture(2, 2000, 80, 3), 2);
});

test('Dock 在零宽或非有限输入时仍返回有限位置', () => {
  assert.equal(Number.isFinite(tabPositionDuringGesture(0, 30, 0, 3)), true);
  assert.equal(Number.isFinite(tabPositionDuringGesture(Number.NaN, Number.NaN, 80, 3)), true);
  assert.equal(tabIndexAfterGesture(Number.NaN, Number.NaN, 0, 3), 0);
});
