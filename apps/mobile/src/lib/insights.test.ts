/// <reference types="jest" />
import { buildSmartInsights, tidyNarrative } from './insights';

const upcoming = (hour = '2026-12-24T05:00:00Z', pop = 0.6) => [
  { at: hour, pop, temperature: 18, uvIndex: 2 },
  { at: new Date(new Date(hour).getTime() + 3600_000).toISOString(), pop: pop - 0.1, temperature: 19, uvIndex: 3 },
];

test('带伞提醒把时间与概率压成一行，不留下孤立的尾句', () => {
  const items = buildSmartInsights({
    now: new Date('2026-12-24T04:00:00Z'),
    timezone: 'Asia/Shanghai',
    minTemp: 18,
    maxTemp: 19,
    upcoming: upcoming(),
  });
  const rain = items.find((item) => item.id === 'rain');
  expect(rain?.detail).toBe('13:00 前后 · 概率 60%');
  expect(rain?.detail).not.toContain('路上慢一点');
});

test('通勤洞察正常汇总雨伞、外套、防晒与保湿', () => {
  const items = buildSmartInsights({
    now: new Date('2026-12-24T23:30:00Z'),
    timezone: 'Asia/Shanghai',
    minTemp: 10,
    maxTemp: 22,
    feelsLike: 12,
    humidity: 0.2,
    upcoming: [
      { at: '2026-12-25T00:00:00Z', pop: 0.6, temperature: 14, uvIndex: 7 },
      { at: '2026-12-25T01:00:00Z', pop: 0.3, temperature: 18, uvIndex: 8 },
    ],
  });
  const commute = items.find((item) => item.id === 'commute');
  expect(commute?.title).toContain('雨伞');
  expect(commute?.title).toContain('外套');
  expect(commute?.title).toContain('防晒');
  expect(commute?.title).toContain('保湿');
  expect(commute?.detail).toContain('未来 6 小时降水概率 60%');
});

test('空气与温差提醒仍按阈值生成', () => {
  const items = buildSmartInsights({
    now: new Date('2026-12-24T04:00:00Z'),
    timezone: 'Asia/Shanghai',
    minTemp: 8,
    maxTemp: 20,
    aqi: 160,
  });
  expect(items.some((item) => item.id === 'air')).toBe(true);
  expect(items.some((item) => item.id === 'temperature')).toBe(true);
});

test('上游摘要规范数字空格，并省略只复述当前天气的整句', () => {
  expect(tidyNarrative('未来24小时晴', undefined, '晴')).toBeUndefined();
  expect(tidyNarrative('未来24小时转多云', undefined, '晴')).toBe('未来 24 小时转多云');
  expect(tidyNarrative('傍晚18点起有雨', undefined, '晴')).toBe('18点起有雨');
});
