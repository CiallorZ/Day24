/**
 * 图表数学：曲线只在两端一致的前提是这里正确。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arcPoints, areaPath, seriesPoints, smoothPath, splitAtNow, splitByProgress } from './index.js';

const W = 300;
const H = 100;

test('seriesPoints：x 等距、最大值贴顶、最小值贴底', () => {
  const pts = seriesPoints([10, 20, 30], W, H, 10, 18);
  assert.deepEqual(
    pts.map((p) => p[0]),
    [0, 150, 300]
  );
  assert.equal(pts[2]![1], 10); // 最大值 → padTop
  assert.equal(pts[0]![1], H - 18); // 最小值 → 底部内边距
});

test('seriesPoints：等值时落在中线上方（不除零）', () => {
  const pts = seriesPoints([5, 5, 5], W, H, 10, 18);
  assert.equal(pts[1]![1], 10 + (H - 10 - 18) / 2);
});

test('smoothPath：点数 n 产生 n-1 段三次贝塞尔', () => {
  const d = smoothPath([[0, 0], [10, 5], [20, 0], [30, 8]]);
  assert.ok(d.startsWith('M0.00 0.00'));
  assert.equal(d.split('C').length - 1, 3);
});

test('smoothPath：单点与空数组不崩', () => {
  assert.equal(smoothPath([]), '');
  assert.equal(smoothPath([[3, 4]]), 'M3.00 4.00');
});

test('areaPath：闭合到基线', () => {
  const d = areaPath([[0, 10], [10, 20]], W, 90);
  assert.ok(d.endsWith('L300.00 90.00L0 90.00Z'));
});

test('splitAtNow：在整点之间插值并切开', () => {
  const r = splitAtNow([10, 20, 30], 1.5, W, H, 10, 18);
  assert.equal(r.nowValue, 25);
  assert.equal(r.past.length, 3); // 索引 0、1 与插值点
  assert.equal(r.future.length, 2); // 插值点与索引 2
  assert.equal(r.past.at(-1)![0], r.now[0]);
  assert.equal(r.future[0]![0], r.now[0]);
  // 3 个点 → 每格 150；nowIndex 1.5 落在 225，且不该因为插入点而移动
  assert.equal(r.now[0], 225);
});

test('splitAtNow：越界索引被夹住', () => {
  const a = splitAtNow([10, 20], -5, W, H, 10, 18);
  assert.equal(a.now[0], 0);
  const b = splitAtNow([10, 20], 99, W, H, 10, 18);
  assert.equal(b.now[0], W);
});

test('arcPoints：半圆从左边地平线抬到右边地平线', () => {
  const pts = arcPoints(W, 120);
  assert.equal(pts[0]![0], 6);
  assert.equal(pts.at(-1)![0], W - 6);
  const middle = pts[Math.floor(pts.length / 2)]!;
  assert.ok(middle[1] < pts[0]![1], '顶点比两端高');
});

test('splitByProgress：0 → 无未来、1 → 无过去', () => {
  const pts = arcPoints(W, 120, 20);
  const start = splitByProgress(pts, 0);
  assert.equal(start.past.length, 1);
  assert.equal(start.at[0], pts[0]![0]);
  const end = splitByProgress(pts, 1);
  assert.equal(end.future.length, 1);
  assert.equal(end.at[0], pts.at(-1)![0]);
  const half = splitByProgress(pts, 0.5);
  assert.equal(half.at[0], pts[10]![0]);
});
