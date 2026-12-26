/**
 * P0-3 物理等价不变量：同一物理天气用 metric 与 imperial 表示时，
 * 提醒类型集合、雨强判断、穿衣建议与关注卡类型必须完全一致。
 * 该文件由根 npm run test / npm run ci 通过 tsx --test 执行。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScreenBundle } from '@day24/contract';
import { buildNoticeTicker } from '../apps/mobile/src/lib/noticeTicker.js';
import { buildWeatherAnalysis } from '../apps/mobile/src/lib/weatherAnalysis.js';
import { buildHeroLine, buildSmartInsights } from '../apps/mobile/src/lib/insights.js';
import { formatPrecipAmount, formatPrecipRate } from '../apps/mobile/src/lib/format.js';

const NOW = new Date('2026-12-24T08:00:00Z');
const c2f = (c: number) => (c * 9) / 5 + 32;
const kmh2mph = (k: number) => k * 0.621371;

function makeBundle(minC: number, maxC: number, overrides: {
  currentTempC?: number;
  feelsC?: number;
  condition?: ScreenBundle['current']['condition'];
  mmPerHour?: number;
  laterTempsC?: number[];
  minutelyMmH?: number[];
  windScale?: number;
} = {}): ScreenBundle {
  const currentTempC = overrides.currentTempC ?? (minC + maxC) / 2;
  const later = overrides.laterTempsC ?? [currentTempC, currentTempC];
  return {
    place: { name: '测试城', tz: 'Asia/Shanghai', lat: 39.9, lon: 116.4 },
    units: 'metric',
    current: {
      observedAt: '2026-12-24T08:00:00Z',
      condition: overrides.condition ?? 'cloudy',
      text: '多云',
      temperature: currentTempC,
      feelsLike: overrides.feelsC ?? currentTempC,
      humidity: 0.6,
      uvIndex: 1,
      wind: { speed: 12, gust: 20, scale: overrides.windScale ?? 3, degree: 0, compass: '北' },
      precip: { mmPerHour: overrides.mmPerHour ?? 0, type: 'none' },
    },
    hours: later.map((t, i) => ({ at: new Date(NOW.getTime() + i * 3600_000).toISOString(), condition: 'cloudy', temperature: t, feelsLike: t, windSpeed: 12 })),
    todayHours: [minC, currentTempC, maxC].map((t, i) => ({ at: new Date(NOW.getTime() + i * 3600_000).toISOString(), condition: 'cloudy', temperature: t, feelsLike: t, windSpeed: 12 })),
    days: [{ date: '2026-12-24', condition: 'cloudy', text: '多云', min: minC, max: maxC, sunrise: '07:30', sunset: '17:00' }],
    air: null,
    alerts: [],
    sun: { sunrise: '07:30', solarNoon: '12:00', sunset: '17:00', goldenHour: '16:20', blueHour: '17:10', dayLengthMinutes: 570, polar: 'none' },
    updatedAt: '2026-12-24T08:00:00Z',
    attribution: { text: '测试', url: 'https://example.com' },
    insights: {
      lifeIndices: [], airTrend: [],
      coverage: { hourlyCount: 2, dailyCount: 1, minutelyAvailable: overrides.minutelyMmH !== undefined, alertsAvailable: false },
      ...(overrides.minutelyMmH ? { minutely: { precipitation: overrides.minutelyMmH, probability: [], accumulation: [], stepMinutes: 5 } } : {}),
    },
  };
}

/** 按新契约把 metric bundle 转成 imperial：温度/风转单位，降水 mm 原样保留。 */
function toImperial(metric: ScreenBundle): ScreenBundle {
  const convHour = (h: ScreenBundle['hours'][number]) => ({
    ...h, temperature: c2f(h.temperature), feelsLike: c2f(h.feelsLike), windSpeed: kmh2mph(h.windSpeed),
    ...(h.visibility !== undefined ? { visibility: h.visibility * 0.621371 } : {}),
  });
  return {
    ...metric,
    units: 'imperial',
    current: {
      ...metric.current,
      temperature: c2f(metric.current.temperature),
      feelsLike: c2f(metric.current.feelsLike),
      ...(metric.current.dewPoint !== undefined ? { dewPoint: c2f(metric.current.dewPoint) } : {}),
      wind: { ...metric.current.wind, speed: kmh2mph(metric.current.wind.speed), ...(metric.current.wind.gust !== undefined ? { gust: kmh2mph(metric.current.wind.gust) } : {}) },
    },
    hours: metric.hours.map(convHour),
    todayHours: metric.todayHours?.map(convHour),
    days: metric.days.map((d) => ({ ...d, min: c2f(d.min), max: c2f(d.max) })),
  };
}

const tickerIds = (bundle: ScreenBundle) => buildNoticeTicker(bundle, NOW).map((item) => item.id).sort();

test('香港 13.9°C（57°F）冬季天气在 imperial 下绝不出现「午后防暑」，与 metric 提醒集合一致', () => {
  const hkMetric = makeBundle(9, 13.9, { currentTempC: 11 });
  const hkImperial = toImperial(hkMetric);
  const items = buildNoticeTicker(hkImperial, NOW);
  assert.equal(items.some((item) => item.id === 'heat'), false);
  assert.ok(!items.some((item) => item.text.includes('防暑')));
  assert.deepEqual(tickerIds(hkImperial), tickerIds(hkMetric));
});

test('北京 -10°C（14°F）冰点提醒在 imperial 下保留，不再拿 14°F 与 0 比较', () => {
  const bjMetric = makeBundle(-10, -2, { currentTempC: -8.9 });
  const bjImperial = toImperial(bjMetric);
  const items = buildNoticeTicker(bjImperial, NOW);
  const freeze = items.find((item) => item.id === 'freeze');
  assert.ok(freeze, 'imperial 14°F 最低温必须提示结冰');
  assert.match(freeze.text, /最低 14°，路面可能结冰/);
  assert.deepEqual(tickerIds(bjImperial), tickerIds(bjMetric));
});

test('边界扫描：-20°C..40°C 全温区 freeze / heat 判定在两种单位下完全等价', () => {
  for (let minC = -20; minC <= 0.5; minC += 0.25) {
    assert.deepEqual(tickerIds(toImperial(makeBundle(minC, 12))), tickerIds(makeBundle(minC, 12)), `low=${minC}°C`);
  }
  for (let maxC = 33; maxC <= 38; maxC += 0.25) {
    assert.deepEqual(tickerIds(toImperial(makeBundle(20, maxC))), tickerIds(makeBundle(20, maxC)), `high=${maxC}°C`);
  }
});

test('日温差 8°C、体感差 2°C、几小时升降 5°C 的阈值与降水强度标签跨单位一致', () => {
  const cases = [
    makeBundle(10, 18, { currentTempC: 14 }),                            // 温差 8°C
    makeBundle(10, 17.5, { currentTempC: 14 }),                          // 温差 7.5°C（不足 8）
    makeBundle(10, 18, { currentTempC: 14, feelsC: 11.5 }),              // 体感差 2.5°C
    makeBundle(10, 18, { currentTempC: 14, feelsC: 12.5 }),              // 体感差 1.5°C
    makeBundle(8, 16, { currentTempC: 16, laterTempsC: [15, 11] }),      // 降温 5°C
    makeBundle(8, 16, { currentTempC: 16, laterTempsC: [15, 12] }),      // 降温 4°C
    makeBundle(8, 20, { currentTempC: 11, laterTempsC: [11, 16.5] }),    // 升温 5.5°C
    makeBundle(20, 24, { currentTempC: 20, condition: 'drizzle', mmPerHour: 0.5, minutelyMmH: [0.5, 0.3, 0, 0] }),
    makeBundle(20, 24, { currentTempC: 20, condition: 'rain', mmPerHour: 4.5, minutelyMmH: [4.5, 4, 2, 0] }),
  ];
  for (const metric of cases) {
    const imperial = toImperial(metric);
    assert.deepEqual(tickerIds(imperial), tickerIds(metric));
    const mRain = buildNoticeTicker(metric, NOW).find((i) => i.id === 'rain');
    const iRain = buildNoticeTicker(imperial, NOW).find((i) => i.id === 'rain');
    assert.equal(iRain?.text, mRain?.text, '雨强与停雨时间在 mm 契约下应逐字一致');
  }
  // 0.5 mm/h 在 imperial bundle 中仍是细雨（小雨），不是雨势偏大
  const imperialDrizzle = buildNoticeTicker(toImperial(cases[7]!), NOW).find((i) => i.id === 'rain');
  assert.match(imperialDrizzle?.text ?? '', /现在细雨/);
});

test('天气分析穿衣建议与体感差文案在 imperial 下按摄氏阈值判断', () => {
  const withoutDressing = (b: ScreenBundle): ScreenBundle => ({
    ...b, insights: b.insights ? { ...b.insights, lifeIndices: [] } : undefined,
  });
  for (const feelsC of [4, 8, 12, 26, 28, 33]) {
    const metric = withoutDressing(makeBundle(5, 25, { currentTempC: 20, feelsC }));
    const imperial = toImperial(metric);
    assert.equal(buildWeatherAnalysis(imperial, '16:00').advice, buildWeatherAnalysis(metric, '16:00').advice, `feels=${feelsC}°C`);
    assert.equal(
      buildWeatherAnalysis(imperial, '16:00').sections[0]?.body.includes('体感与气温接近') ?? false,
      buildWeatherAnalysis(metric, '16:00').sections[0]?.body.includes('体感与气温接近') ?? false,
    );
  }
});

test('buildSmartInsights 与 buildHeroLine 在传入 units=imperial 时阈值按摄氏温差判断', () => {
  const morning = new Date('2026-12-24T01:00:00Z'); // 北京 09:00
  for (const spreadC of [4, 5.5, 6.5]) {
    const m = buildSmartInsights({ now: morning, timezone: 'Asia/Shanghai', minTemp: 8, maxTemp: 8 + spreadC, feelsLike: 8, units: 'metric', nextDayPop: 0 });
    const i = buildSmartInsights({ now: morning, timezone: 'Asia/Shanghai', minTemp: c2f(8), maxTemp: c2f(8 + spreadC), feelsLike: c2f(8), units: 'imperial', nextDayPop: 0 });
    assert.deepEqual(i.map((x) => x.id), m.map((x) => x.id), `morning spread=${spreadC}°C`);
  }
  for (const swingC of [6.5, 8, 9.5]) {
    const m = buildSmartInsights({ now: new Date('2026-12-24T05:00:00Z'), timezone: 'Asia/Shanghai', minTemp: 10, maxTemp: 10 + swingC, units: 'metric', nextDayPop: 0 });
    const i = buildSmartInsights({ now: new Date('2026-12-24T05:00:00Z'), timezone: 'Asia/Shanghai', minTemp: c2f(10), maxTemp: c2f(10 + swingC), units: 'imperial', nextDayPop: 0 });
    assert.deepEqual(i.map((x) => x.id), m.map((x) => x.id), `swing=${swingC}°C`);
  }
  assert.equal(buildHeroLine({ feelsLike: c2f(16), temperature: c2f(20), units: 'imperial' }).text,
    buildHeroLine({ feelsLike: 16, temperature: 20, units: 'metric' }).text);
});

test('formatPrecipRate / formatPrecipAmount：0.5 mm/h 在 imperial 显示下不归零、格式正确', () => {
  assert.equal(formatPrecipRate(0.5, 'metric'), '0.5 mm/h');
  assert.equal(formatPrecipRate(0.5, 'imperial'), '0.02 in/h');
  assert.equal(formatPrecipRate(1.2, 'imperial'), '0.05 in/h');
  assert.equal(formatPrecipRate(0.1, 'imperial'), '<0.01 in/h');
  assert.equal(formatPrecipAmount(0, 'metric'), '0 mm');
  assert.equal(formatPrecipAmount(0.5, 'metric'), '0.5 mm');
  assert.equal(formatPrecipAmount(0.5, 'imperial'), '0.02 in');
  assert.equal(formatPrecipAmount(0, 'imperial'), '0 in');
});
