import assert from 'node:assert/strict';
import test from 'node:test';
import { maxPlausibleUv, plausibleUv } from './uv-plausibility.js';

test('北京冬日 UV 15 超出天文可能，标缺测', () => {
  const winter = new Date('2026-12-25T04:00:00Z');
  assert.ok(maxPlausibleUv(39.9, winter) < 5);
  assert.equal(plausibleUv(15, 39.9, winter), undefined);
  assert.equal(plausibleUv(2, 39.9, winter), 2);
});

test('赤道夏日高 UV 保留，极夜只留近零', () => {
  const summer = new Date('2026-06-21T04:00:00Z');
  assert.equal(plausibleUv(12, 0, summer), 12);
  assert.equal(plausibleUv(3, 80, new Date('2026-12-25T04:00:00Z')), undefined);
  assert.equal(plausibleUv(undefined, 23, summer), undefined);
});
