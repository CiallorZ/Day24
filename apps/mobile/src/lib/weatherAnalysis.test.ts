/// <reference types="jest" />
import type { ScreenBundle } from '@day24/contract';
import { buildWeatherAnalysis } from './weatherAnalysis';
import { MAIN_PAGE_ATTRIBUTION } from './alertCenter';

const data: ScreenBundle = {
  place: { name: '上海', tz: 'Asia/Shanghai', lat: 31.2, lon: 121.5 },
  units: 'metric',
  current: {
    observedAt: '2026-12-24T08:00:00Z',
    condition: 'cloudy',
    text: '多云',
    temperature: 9,
    feelsLike: 7,
    humidity: 0.62,
    wind: { speed: 14, scale: 3, degree: 90, compass: '东' },
    precip: { mmPerHour: 0, type: 'none' },
  },
  hours: [{ at: '2026-12-24T10:00:00Z', condition: 'cloudy', temperature: 10, feelsLike: 8, pop: 0.2, windSpeed: 14 }],
  days: [{ date: '2026-12-24', condition: 'cloudy', text: '多云', min: 6, max: 12, sunrise: '06:50', sunset: '17:00' }],
  air: { at: '2026-12-24T08:00:00Z', aqi: 46, scale: 'cn', category: '优', primary: null, pollutants: [] },
  alerts: [],
  sun: { sunrise: '06:50', solarNoon: '11:55', sunset: '17:00', goldenHour: '16:30', blueHour: '17:20', dayLengthMinutes: 610, polar: 'none' },
  updatedAt: '2026-12-24T08:00:00Z',
  attribution: { text: '彩云天气', url: 'https://www.caiyunapp.com' },
  insights: {
    summary: '午后仍多云',
    lifeIndices: [{ key: 'dressing', title: '穿衣', index: '较冷', description: '较冷' }],
    airTrend: [],
    coverage: { hourlyCount: 1, dailyCount: 1, minutelyAvailable: false, alertsAvailable: true },
    minutely: { description: '未来两小时不会下雨', precipitation: [0, 0, 0], probability: [0.1], accumulation: [0] },
  },
};

test('分析卡片汇总气温、降水、风空气与穿衣建议', () => {
  const analysis = buildWeatherAnalysis(data, '16:00 更新');
  expect(analysis.location).toBe('上海');
  expect(analysis.headline).toContain('多云');
  expect(analysis.sections.map((section) => section.title)).toEqual(['气温', '降水', '风与空气']);
  expect(analysis.advice.length).toBeGreaterThan(4);
  expect(analysis.slogan).toBe('天气预报，不必热闹。');
  expect(analysis.brand).toBe('廿四时');
});

test('主页面数据源署名保持指定短句', () => {
  expect(MAIN_PAGE_ATTRIBUTION).toBe('部分数据源来源于彩云天气、和风天气。');
});

test('穿衣建议按摄氏体感阈值判断，imperial 华氏读数不误判冷热', () => {
  const noDressing = (units: 'metric' | 'imperial', feels: number): ScreenBundle => ({
    ...data,
    units,
    current: { ...data.current, feelsLike: feels },
    insights: data.insights ? { ...data.insights, lifeIndices: [], minutely: undefined } : undefined,
  });
  expect(buildWeatherAnalysis(noDressing('imperial', 46.4), '16:00').advice)
    .toBe(buildWeatherAnalysis(noDressing('metric', 8), '16:00').advice);
  expect(buildWeatherAnalysis(noDressing('imperial', 46.4), '16:00').advice).toContain('天气偏冷');
  expect(buildWeatherAnalysis(noDressing('imperial', 82.4), '16:00').advice).toContain('轻便透气');
});
