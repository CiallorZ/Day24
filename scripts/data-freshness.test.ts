import assert from 'node:assert/strict';
import test from 'node:test';
import { dataFreshness } from '../apps/mobile/src/lib/format.js';

test('数据新鲜度按 1 小时与 3 小时分级', () => {
  const now = new Date('2026-12-21T12:00:00Z');
  assert.equal(dataFreshness('2026-12-21T11:30:00Z', now, 'UTC').stale, false);
  assert.equal(dataFreshness('2026-12-21T10:30:00Z', now, 'UTC').stale, true);
  assert.equal(dataFreshness('2026-12-21T08:59:00Z', now, 'UTC').severe, true);
});

test('边界按实际经过时间判定，未知时间不显示为新鲜', () => {
  const now = new Date('2026-12-21T12:00:01Z');
  assert.equal(dataFreshness('2026-12-21T11:00:00Z', now, 'UTC').stale, true);
  assert.equal(dataFreshness('2026-12-21T09:00:00Z', now, 'UTC').severe, true);
  assert.equal(dataFreshness('invalid', now, 'UTC').stale, true);
});
