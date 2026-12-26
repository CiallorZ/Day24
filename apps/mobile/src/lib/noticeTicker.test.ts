/// <reference types="jest" />
import type { ScreenBundle } from '@day24/contract';
import { buildNoticeTicker, shouldRotateNotices } from './noticeTicker';

const bundle = (overrides: Partial<ScreenBundle> = {}): ScreenBundle => ({
  place: { name: '北京', tz: 'Asia/Shanghai', lat: 39.9, lon: 116.4 },
  units: 'metric',
  current: {
    observedAt: '2026-12-24T08:00:00Z',
    condition: 'rain',
    text: '小雨',
    temperature: 4,
    feelsLike: 1,
    humidity: 0.8,
    uvIndex: 1,
    wind: { speed: 12, scale: 3, degree: 20, compass: '北' },
    precip: { mmPerHour: 1.2, type: 'rain' },
  },
  hours: [
    { at: '2026-12-24T08:00:00Z', condition: 'rain', temperature: 4, feelsLike: 1, pop: 0.7, precipMm: 1.2, windSpeed: 12 },
    { at: '2026-12-24T09:00:00Z', condition: 'rain', temperature: 3, feelsLike: 0, pop: 0.6, precipMm: 0.8, windSpeed: 14 },
  ],
  todayHours: [
    { at: '2026-12-24T00:00:00Z', condition: 'cloudy', temperature: -1, feelsLike: -3, windSpeed: 10 },
    { at: '2026-12-24T08:00:00Z', condition: 'rain', temperature: 4, feelsLike: 1, windSpeed: 12 },
    { at: '2026-12-24T14:00:00Z', condition: 'cloudy', temperature: 6, feelsLike: 3, windSpeed: 11 },
  ],
  days: [{ date: '2026-12-24', condition: 'rain', text: '小雨', min: -1, max: 6, sunrise: '07:30', sunset: '16:50' }],
  air: null,
  alerts: [],
  sun: { sunrise: '07:30', solarNoon: '12:10', sunset: '16:50', goldenHour: '16:20', blueHour: '17:10', dayLengthMinutes: 560, polar: 'none' },
  updatedAt: '2026-12-24T08:00:00Z',
  attribution: { text: '彩云天气', url: 'https://www.caiyunapp.com' },
  insights: {
    lifeIndices: [],
    airTrend: [],
    coverage: { hourlyCount: 2, dailyCount: 1, minutelyAvailable: true, alertsAvailable: true },
    minutely: { precipitation: [1.2, 0.8, 0.4, 0, 0], probability: [0.7], accumulation: [1.2], stepMinutes: 5 },
  },
  ...overrides,
});

test('轮播条目覆盖气温、降水和冰点提醒', () => {
  const items = buildNoticeTicker(bundle(), new Date('2026-12-24T08:00:00Z'));
  expect(items[0]?.text).toContain('今日');
  expect(items.some((item) => item.id === 'rain' && item.text.includes('现在'))).toBe(true);
  expect(items.some((item) => item.id === 'freeze')).toBe(true);
  expect(shouldRotateNotices(items, false)).toBe(true);
});

test('只有一条时不轮播，减少动态时也停住', () => {
  const calm = bundle({
    current: {
      ...bundle().current,
      condition: 'clear',
      text: '晴',
      temperature: 18,
      feelsLike: 18,
      precip: { mmPerHour: 0, type: 'none' },
      uvIndex: 2,
    },
    todayHours: [
      { at: '2026-12-24T08:00:00Z', condition: 'clear', temperature: 16, feelsLike: 16, windSpeed: 8 },
      { at: '2026-12-24T14:00:00Z', condition: 'clear', temperature: 20, feelsLike: 20, windSpeed: 8 },
    ],
    days: [{ date: '2026-12-24', condition: 'clear', text: '晴', min: 16, max: 20, sunrise: '07:30', sunset: '16:50' }],
    hours: [
      { at: '2026-12-24T08:00:00Z', condition: 'clear', temperature: 18, feelsLike: 18, pop: 0.05, precipMm: 0, windSpeed: 8 },
      { at: '2026-12-24T14:00:00Z', condition: 'clear', temperature: 20, feelsLike: 20, pop: 0.05, precipMm: 0, windSpeed: 8 },
    ],
    insights: { lifeIndices: [], airTrend: [], coverage: { hourlyCount: 2, dailyCount: 1, minutelyAvailable: false, alertsAvailable: false } },
  });
  const items = buildNoticeTicker(calm, new Date('2026-12-24T08:00:00Z'));
  expect(items).toHaveLength(1);
  expect(shouldRotateNotices(items, false)).toBe(false);
  expect(shouldRotateNotices([{ id: 'a', text: '一' }, { id: 'b', text: '二' }], true)).toBe(false);
});

const c2f = (c: number) => (c * 9) / 5 + 32;

test('物理等价：香港 57°F 不防暑、北京 14°F 保留结冰，且 mmPerHour 不做二次换算', () => {
  const hk = bundle({
    units: 'imperial',
    current: { ...bundle().current, condition: 'overcast', text: '阴', temperature: c2f(11), feelsLike: c2f(10.5), precip: { mmPerHour: 0, type: 'none' } },
    todayHours: [9, 11, 13.9].map((t, i) => ({ at: `2026-12-24T0${i}:00:00Z`, condition: 'overcast' as const, temperature: c2f(t), feelsLike: c2f(t), windSpeed: 8 })),
    days: [{ ...bundle().days[0]!, condition: 'overcast', min: c2f(9), max: c2f(13.9) }],
    hours: [c2f(11), c2f(12)].map((t) => ({ at: '2026-12-24T08:00:00Z', condition: 'overcast' as const, temperature: t, feelsLike: t, windSpeed: 8 })),
    insights: undefined,
  });
  const hkItems = buildNoticeTicker(hk, new Date('2026-12-24T08:00:00Z'));
  expect(hkItems.some((item) => item.id === 'heat')).toBe(false);
  expect(hkItems.find((item) => item.id === 'temperature')?.text).not.toContain('温差');

  const bj = bundle({
    units: 'imperial',
    current: { ...bundle().current, condition: 'snow', text: '雪', temperature: c2f(-8.9), feelsLike: c2f(-14), precip: { mmPerHour: 0.5, type: 'snow' } },
    todayHours: [{ at: '2026-12-24T08:00:00Z', condition: 'snow', temperature: c2f(-10), feelsLike: c2f(-12), windSpeed: 8 }],
    days: [{ ...bundle().days[0]!, min: c2f(-10), max: c2f(-2) }],
    hours: [{ at: '2026-12-24T08:00:00Z', condition: 'snow', temperature: c2f(-8.9), feelsLike: c2f(-14), windSpeed: 8 }],
  });
  const bjItems = buildNoticeTicker(bj, new Date('2026-12-24T08:00:00Z'));
  expect(bjItems.find((item) => item.id === 'freeze')?.text).toContain('最低 14°');
  expect(bjItems.find((item) => item.id === 'rain')?.text).toContain('现在小雪');
});

test('雪、雨夹雪与未来降雪使用对应降水形态文案', () => {
  const snow = bundle({
    current: { ...bundle().current, condition: 'snow', text: '雪', precip: { mmPerHour: 2.5, type: 'snow' } },
    insights: { ...bundle().insights!, minutely: { precipitation: [2.5, 2.5], probability: [0.9], accumulation: [2.5], stepMinutes: 5 } },
  });
  expect(buildNoticeTicker(snow, new Date('2026-12-24T08:00:00Z')).find((item) => item.id === 'rain')?.text).toContain('现在中雪');

  const sleet = bundle({
    current: { ...bundle().current, condition: 'sleet', text: '雨夹雪', precip: { mmPerHour: 0.8, type: 'mixed' } },
  });
  expect(buildNoticeTicker(sleet, new Date('2026-12-24T08:00:00Z')).find((item) => item.id === 'rain')?.text).toContain('现在雨夹雪');

  const futureSnow = bundle({
    current: { ...bundle().current, condition: 'overcast', text: '阴', precip: { mmPerHour: 0, type: 'none' } },
    hours: [
      { at: '2026-12-24T08:00:00Z', condition: 'overcast', temperature: 1, feelsLike: 0, pop: 0.1, precipMm: 0, windSpeed: 8 },
      { at: '2026-12-24T09:00:00Z', condition: 'snow', temperature: -1, feelsLike: -3, pop: 0.8, precipMm: 0.8, windSpeed: 10 },
    ],
    insights: undefined,
  });
  expect(buildNoticeTicker(futureSnow, new Date('2026-12-24T08:00:00Z')).find((item) => item.id === 'rain')?.text).toBe('接下来几小时可能有雪');

  const minutelySleet = bundle({
    current: { ...bundle().current, condition: 'overcast', text: '阴', precip: { mmPerHour: 0, type: 'mixed' } },
    insights: { ...bundle().insights!, minutely: { precipitation: [0, 0.4], probability: [0.5], accumulation: [0.4], stepMinutes: 5 } },
  });
  expect(buildNoticeTicker(minutelySleet, new Date('2026-12-24T08:00:00Z')).find((item) => item.id === 'rain')?.text).toBe('约 5 分钟后可能有雨夹雪');
});

test('逐时样本缺少清晨低温时，摘要仍与当日日预报一致', () => {
  const data = bundle({ todayHours: bundle().todayHours?.slice(1) });
  expect(buildNoticeTicker(data, new Date(data.updatedAt))[0]?.text).toContain('今日 -1°–6°');
});
