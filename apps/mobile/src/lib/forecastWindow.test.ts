import { firstForecastIndex, temperatureIndex, forecastAxis, forecastTime, forecastWindow, rainIndex, rainSeries, rainSummary, temperatureAccessibilityLabel } from './forecastWindow';

test('fractional time keeps the current hour and samples from an integer offset', () => {
  const hours = Array.from({length: 15}, (_, i) => i);
  expect(forecastWindow(hours, 2.75).upcoming).toEqual(hours.slice(2));
  expect(forecastWindow(hours, 2.75).details).toEqual([2, 8, 14]);
  expect(forecastWindow([], 0).upcoming).toEqual([]);
});

test('labels stop at the last actual sample and adapt to large text', () => {
  expect(forecastAxis(48, 310, 1, '08:00')).toEqual(['08:00', '12 小时后', '24 小时后', '36 小时后', '47 小时后']);
  expect(forecastAxis(3, 310, 1, '08:00')).toEqual(['08:00', '1 小时后', '2 小时后']);
  expect(forecastAxis(48, 250, 2, '08:00')).toHaveLength(2);
  expect(forecastAxis(48, 240, 2, '午夜12:00')).toEqual([]);
  expect(forecastAxis(0, 310, 1, '08:00')).toEqual([]);
});

test('temperature accessibility stays finite when the upcoming window is empty', () => {
  expect(temperatureAccessibilityLabel([])).toBeUndefined();
  expect(temperatureAccessibilityLabel([18.4, 12.5, 20.2])).toBe('未来 3 小时温度，最低 13 度，最高 20 度');
});

test('same clock on different local dates stays distinguishable', () => {
  const now = new Date('2026-12-25T15:45:00Z');
  expect(forecastTime('2026-12-25T16:00:00Z', now, 'Asia/Shanghai', false)).toBe('明天 00:00');
  expect(forecastTime('2026-12-25T16:00:00Z', now, 'UTC', false)).toBe('今天 16:00');
});

test('flat, incomplete and missing rain data do not imply a peak', () => {
  const time = (at: string) => at;
  const zero = { at: '09:00', pop: 0 };
  const next = { at: '10:00', pop: 0 };
  expect(rainSummary([], time)).toBeUndefined();
  expect(rainSummary([zero, next], time)).toBe('各时段均为 0%');
  expect(rainSummary([zero, next, { at: '11:00' }], time)).toBe('已知时段均为 0%');
  expect(rainSummary([zero, { ...next, pop: 0.7 }], time)).toBe('10:00 · 最高 70%');
});

test('all 48 hours including peaks between former samples and the last hour survive', () => {
  const hours = Array.from({ length: 48 }, (_, i) => ({ at: String(i), pop: i === 3 || i === 47 ? 0.85 : 0 }));
  const series = rainSeries(hours);
  expect(series.values).toHaveLength(48);
  expect(series.values[47]).toBe(85);
  expect(series.peak).toBe(3);
  expect(rainSummary(hours, String, series)).toBe('3 · 最高 85%');
});

test('missing hours keep their slots, while zero and 100% remain distinct', () => {
  expect(rainSeries([{ at: 'a', pop: 0 }, { at: 'b' }, { at: 'c', pop: 1 }])).toEqual({
    values: [0, null, 100], peak: 2, known: 2, complete: false, flat: false,
  });
  expect(rainSeries([{ at: 'a' }]).peak).toBe(-1);
  expect([-4, 0, 5, 235, 240, 300].map(x => rainIndex(x, 240, 48))).toEqual([0, 0, 1, 47, 47, 47]);
});

test('气温滑动命中首末采样点和中间采样点，边缘读数不越界', () => {
  expect([-5, 10, 80, 150, 220, 290, 310].map(x => temperatureIndex(x, 300, 5))).toEqual([0, 0, 1, 2, 3, 4, 4]);
  expect(temperatureIndex(210, 300, 1)).toBe(0);
});

test('逐时预报越过过期快照和当前缺测的小时', () => {
  const hours = [{ at: '2026-12-28T06:00:00Z' }, { at: '2026-12-28T08:00:00Z' }];
  expect(firstForecastIndex(hours, new Date('2026-12-28T06:59:00Z'))).toBe(0);
  expect(firstForecastIndex(hours, new Date('2026-12-28T07:00:00Z'))).toBe(1);
  expect(firstForecastIndex(hours, new Date('2026-12-28T09:00:00Z'))).toBe(2);
});
