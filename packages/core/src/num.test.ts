import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clamp, extent, lerp, round1, roundTemp, compassZh } from './index.js';

test('clamp 夹住两端', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
  assert.equal(clamp(1.5, 0, 3), 1.5);
});

test('lerp 线性插值', () => {
  assert.equal(lerp(0, 10, 0.5), 5);
  assert.equal(lerp(10, 0, 0.25), 7.5);
});

test('extent 处理空数组与全等值', () => {
  assert.deepEqual(extent([]), { min: 0, max: 0, span: 1 });
  assert.deepEqual(extent([7, 7, 7]), { min: 7, max: 7, span: 1 });
  assert.deepEqual(extent([3, -1, 9]), { min: -1, max: 9, span: 10 });
});

test('温度取整只有一种舍入', () => {
  assert.equal(roundTemp(29.5), 30);
  assert.equal(roundTemp(-0.5), 0);
  assert.equal(round1(1.24), 1.2);
});

test('方位角 → 中文八方位', () => {
  assert.equal(compassZh(0), '北');
  assert.equal(compassZh(135), '东南');
  assert.equal(compassZh(359), '北');
  assert.equal(compassZh(-45), '西北');
});
