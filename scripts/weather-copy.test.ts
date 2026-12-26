import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DayPoint } from '@day24/contract';
import { lifeAdvice } from '../apps/mobile/src/lib/lifeAdvice.js';
import { buildWeekOutlook } from '../apps/mobile/src/lib/weekOutlook.js';

const updatedAt = '2026-12-23T00:00:00Z';
const tz = 'Asia/Shanghai';

const day = (date: string, min: number, max: number, pop: number, precipMm = 0): DayPoint => ({
  date,
  condition: pop >= 0.5 ? 'rain' : 'partlyCloudy',
  text: pop >= 0.5 ? '小雨' : '多云',
  min,
  max,
  pop,
  precipMm,
  sunrise: '07:00',
  sunset: '17:30',
});

test('一周结论只做聚合判断，雨天多时给出持续带伞的引导', () => {
  const outlook = buildWeekOutlook([
    day('2026-12-23', 12, 18, 0.2, 0),
    day('2026-12-24', 11, 16, 0.8, 8),
    day('2026-12-25', 10, 15, 0.7, 5),
    day('2026-12-26', 10, 14, 0.6, 3),
  ], updatedAt, tz);
  assert.match(outlook?.title ?? '', /降水概率 80%/);
  assert.match(outlook?.detail ?? '', /带伞/);
  assert.equal(outlook?.detail, '3 天降水风险偏高，出门记得带伞。');
});

test('一周只有一天有雨时明确提醒，但不夸大整周天气', () => {
  const outlook = buildWeekOutlook([
    day('2026-12-23', 12, 18, 0),
    day('2026-12-24', 11, 17, 0.6, 4),
    day('2026-12-25', 10, 18, 0),
  ], updatedAt, tz);
  assert.match(outlook?.title ?? '', /可能有雨/);
  assert.match(outlook?.detail ?? '', /逐时预报/);
  assert.doesNotMatch(outlook?.detail ?? '', /适合安排户外活动/);
});

test('没有明显降水但气温骤降时，说明最高温和降幅', () => {
  const outlook = buildWeekOutlook([
    day('2026-12-23', 12, 22, 0),
    day('2026-12-24', 7, 13, 0),
    day('2026-12-25', 6, 12, 0),
  ], updatedAt, tz);
  assert.match(outlook?.title ?? '', /明显转凉/);
  assert.match(outlook?.detail ?? '', /最高温 13°，比前一天低 9°/);
});

test('生活建议有共情也有具体动作，并保留上游事实的语义', () => {
  assert.match(lifeAdvice({ key: 'dressing', description: '较冷' }), /早晚偏凉，带件薄外套/);
  assert.match(lifeAdvice({ key: 'dressing', index: '较冷', description: '白天温度适宜，早晚偏凉。' }), /早晚偏凉，带件薄外套/);
  assert.match(lifeAdvice({ key: 'carWashing', description: '不宜' }), /不太适合洗车，建议改天再洗/);
  assert.match(lifeAdvice({ key: 'coldRisk', description: '易发' }), /风险偏高，早晚注意保暖/);
  assert.doesNotMatch(lifeAdvice({ key: 'comfort', description: '舒适' }), /暂缺|未知/);
});
