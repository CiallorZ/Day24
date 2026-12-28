import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DayPoint } from '@day24/contract';
import { buildWeekOutlook, temperatureRange } from '../apps/mobile/src/lib/weekOutlook.js';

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

test('降雪预报不套用雨天建议，缺测不推断为适宜出行', () => {
  const outlook = buildWeekOutlook([
    { ...day('2026-12-23', 0, 0), pop: undefined },
    { ...day('2026-12-24', 0.75, 1), condition: 'snow', text: '小雪' },
  ], '2026-12-23T00:00:00Z', 'Asia/Shanghai');
  assert.match(outlook?.title ?? '', /可能下雪，降水概率 75%/);
  assert.doesNotMatch(outlook?.detail ?? '', /伞|适合安排/);
});

test('等温日和极值日的区间标记保持在轨道内', () => {
  assert.deepEqual(temperatureRange(4, 4, 4, 4), { left: 47, width: 6 });
  assert.deepEqual(temperatureRange(4, 4, -6, 4), { left: 94, width: 6 });
  assert.deepEqual(temperatureRange(-6, 4, -6, 4), { left: 0, width: 100 });
  assert.deepEqual(temperatureRange(-6, -6, -6, 4), { left: 0, width: 6 });
});

test('跨周预报用日期消除歧义，华氏温差按同一物理阈值判断', () => {
  const start = '2026-12-23T00:00:00Z';
  const days = Array.from({ length: 8 }, (_, i) => day('2026-12-' + (23 + i), i === 7 ? 0.8 : 0, 0));
  assert.match(buildWeekOutlook(days, start, 'UTC')!.title, /12\/30 周三/);
  const dry = [days[0]!, { ...days[1]!, max: 11 }];
  assert.match(buildWeekOutlook(dry, start, 'UTC')!.title, /明天明显转凉/);
  assert.doesNotMatch(buildWeekOutlook(dry, start, 'UTC', 'imperial')!.title, /明显转凉/);
});
