import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DayPoint } from '@day24/contract';
import { buildWeekOutlook } from '../apps/mobile/src/lib/weekOutlook.js';

const day = (date: string, pop: number, precipMm: number): DayPoint => ({
  date,
  condition: pop >= 0.5 ? 'rain' : 'partlyCloudy',
  text: pop >= 0.5 ? '雨' : '少云',
  min: 10,
  max: 16,
  pop,
  precipMm,
  sunrise: '07:00',
  sunset: '17:30',
});

test('一周结论优先看降水概率，不被偏小的日降水量带偏', () => {
  const outlook = buildWeekOutlook([
    day('2026-12-23', 0.2, 0.1),
    day('2026-12-24', 0.55, 1),
    day('2026-12-25', 0.8, 0.4),
  ], '2026-12-23T00:00:00Z', 'Asia/Shanghai');
  assert.match(outlook?.title ?? '', /可能有雨|雨水/);
  assert.match(outlook?.title ?? '', /周五|25/);
});
