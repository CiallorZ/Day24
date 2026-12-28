/**
 * 契约测试：BFF 与 App 之间的边界。
 * 这里断言的每一条，都对应一次真实会发生的故障（字段漏传、单位漂移、越界数值）。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRID, ROUTES, ScreenBundle, ScreenQuery, gridKey } from './index.js';

const bundle = {
  place: { name: '新加坡', tz: 'Asia/Singapore', lat: 1.3521, lon: 103.8198 },
  units: 'metric',
  current: {
    observedAt: '2026-12-20T04:00:00Z',
    condition: 'partlyCloudy',
    text: '多云',
    temperature: 30.2,
    feelsLike: 34.1,
    humidity: 0.78,
    dewPoint: 26.1,
    pressure: 1010,
    visibility: 18,
    uvIndex: 6,
    cloudCover: 0.42,
    wind: { speed: 14, gust: 22, scale: 3, degree: 135, compass: '东南' },
    precip: { mmPerHour: 0, type: 'none' },
  },
  hours: [
    { at: '2026-12-20T04:00:00Z', condition: 'partlyCloudy', temperature: 30.2, feelsLike: 34.1, pop: 0.12, precipMm: 0, windSpeed: 14, uvIndex: 6 },
    { at: '2026-12-20T05:00:00Z', condition: 'rain', temperature: 29.4, feelsLike: 33, pop: 0.78, precipMm: 2.4, windSpeed: 16, uvIndex: 4 },
  ],
  days: [
    {
      date: '2026-12-20',
      condition: 'partlyCloudy',
      text: '多云',
      min: 26,
      max: 31,
      pop: 0.4,
      precipMm: 3.2,
      uvIndexMax: 8,
      sunrise: '06:58',
      sunset: '19:03',
    },
  ],
  air: {
    at: '2026-12-20T04:00:00Z',
    aqi: 42,
    scale: 'cn',
    category: '优',
    primary: 'PM2.5',
    pollutants: [{ key: 'pm2_5', value: 18, unit: 'µg/m³' }],
  },
  alerts: [],
  sun: {
    sunrise: '06:58',
    solarNoon: '12:59',
    sunset: '19:03',
    goldenHour: '18:31',
    blueHour: '19:21',
    dayLengthMinutes: 725,
    polar: 'none',
  },
  updatedAt: '2026-12-20T04:00:00Z',
  attribution: { text: '数据 和风天气', url: 'https://www.qweather.com' },
};

test('解析一份完整 bundle', () => {
  const parsed = ScreenBundle.parse(bundle);
  assert.equal(parsed.current.temperature, 30.2);
  assert.equal(parsed.hours.length, 2);
  assert.equal(parsed.air?.aqi, 42);
});

test('air 可以为 null（无监测站）', () => {
  const parsed = ScreenBundle.parse({ ...bundle, air: null });
  assert.equal(parsed.air, null);
});

test('上游缺测字段保持可选，不要求用零值填满契约', () => {
  const missing = ScreenBundle.parse(structuredClone(bundle));
  delete missing.current.pressure;
  delete missing.current.visibility;
  delete missing.current.uvIndex;
  delete missing.hours[0]!.pop;
  delete missing.days[0]!.uvIndexMax;
  assert.equal(ScreenBundle.safeParse(missing).success, true);
});

test('今日曲线可选且与未来逐时数据独立', () => {
  assert.equal(ScreenBundle.parse(bundle).todayHours, undefined);
  const todayHours = Array.from({ length: 24 }, () => bundle.hours[0]);
  assert.equal(ScreenBundle.parse({ ...bundle, todayHours }).todayHours?.length, 24);
  assert.throws(() => ScreenBundle.parse({ ...bundle, todayHours: Array.from({ length: 26 }, () => bundle.hours[0]) }));
});

test('未知天气码被拒绝，不会静默变成「多云」', () => {
  const bad = { ...bundle, current: { ...bundle.current, condition: 'hailstorm' } };
  assert.throws(() => ScreenBundle.parse(bad));
});

test('湿度与云量必须在 0..1', () => {
  assert.throws(() => ScreenBundle.parse({ ...bundle, current: { ...bundle.current, humidity: 78 } }));
  assert.throws(() => ScreenBundle.parse({ ...bundle, current: { ...bundle.current, cloudCover: 1.4 } }));
});

test('降水概率越界被拒绝', () => {
  const bad = { ...bundle, hours: [{ ...bundle.hours[0], pop: 78 }] };
  assert.throws(() => ScreenBundle.parse(bad));
});

test('逐时数组不得超过 48 条', () => {
  const hours = Array.from({ length: 49 }, () => bundle.hours[0]);
  assert.throws(() => ScreenBundle.parse({ ...bundle, hours }));
});

test('逐日请求和响应都支持 14 日，保留 1 日及默认 7 日，拒绝越界和小数', () => {
  const params = { lat: '1.3', lon: '103.8', tz: 'Asia/Singapore' };
  for (const count of [1, 7, 10, 14]) {
    assert.equal(ScreenQuery.parse({ ...params, days: String(count) }).days, count);
  }
  assert.equal(ScreenQuery.parse(params).days, 7);
  for (const days of ['0', '7.5', '15']) {
    assert.equal(ScreenQuery.safeParse({ ...params, days }).success, false);
  }
  const days = Array.from({ length: 15 }, (_, index) => ({
    ...bundle.days[0], date: new Date(Date.UTC(2026, 11, 20 + index)).toISOString().slice(0, 10),
  }));
  assert.equal(ScreenBundle.parse({ ...bundle, days: days.slice(0, 14) }).days.length, 14);
  assert.equal(ScreenBundle.safeParse({ ...bundle, days }).success, false);
});

test('units 只接受 metric / imperial', () => {
  assert.throws(() => ScreenBundle.parse({ ...bundle, units: 'si' }));
});

test('ScreenQuery 会 coerce 查询串里的数字并补默认值', () => {
  const q = ScreenQuery.parse({ lat: '1.3521', lon: '103.8198', tz: 'Asia/Singapore' });
  assert.equal(q.lat, 1.3521);
  assert.equal(q.hours, 24);
  assert.equal(q.days, 7);
  assert.equal(q.units, 'metric');
});

test('ScreenQuery 拒绝超范围的纬度', () => {
  assert.throws(() => ScreenQuery.parse({ lat: '91', lon: '0', tz: 'UTC' }));
});

test('gridKey 按 0.01° 取整，合并同格请求', () => {
  assert.equal(GRID, 0.01);
  assert.equal(gridKey(1.35219, 103.81981), gridKey(1.35348, 103.82049));
  assert.notEqual(gridKey(1.35, 103.82), gridKey(1.36, 103.82));
});

test('路由常量与 BFF 实现一致', () => {
  assert.equal(ROUTES.screen, '/v1/screen');
  assert.equal(ROUTES.alert, '/v1/alert');
  assert.equal(ROUTES.search, '/v1/place/search');
  assert.equal(ROUTES.timezone, '/v1/place/tz');
  assert.equal(ROUTES.health, '/healthz');
  assert.equal(ROUTES.pushSubscribe, '/v1/push/subscribe');
  assert.equal(ROUTES.pushUnsubscribe, '/v1/push/unsubscribe');
  assert.equal(ROUTES.pushRun, '/v1/push/run');
});

test('短时降水可声明步长与来源，非法步长被拒绝', () => {
  const withMinutely = {
    ...bundle,
    insights: {
      lifeIndices: [],
      airTrend: [],
      minutely: {
        precipitation: [0, 0.2],
        probability: [],
        accumulation: [],
        stepMinutes: 15,
        source: 'open-meteo' as const,
      },
      coverage: { hourlyCount: 2, dailyCount: 1, minutelyAvailable: true, alertsAvailable: false },
    },
  };
  assert.equal(ScreenBundle.safeParse(withMinutely).success, true);
  const invalid = {
    ...withMinutely,
    insights: {
      ...withMinutely.insights,
      minutely: { ...withMinutely.insights.minutely, stepMinutes: 0 },
    },
  };
  assert.equal(ScreenBundle.safeParse(invalid).success, false);
});

test('降水契约固定为毫米：imperial bundle 中 mmPerHour / precipMm 原样解析、绝不折算', () => {
  const imperial = ScreenBundle.parse({
    ...bundle,
    units: 'imperial',
    current: { ...bundle.current, temperature: 64.4, feelsLike: 63, precip: { mmPerHour: 0.5, type: 'rain' } },
    hours: bundle.hours.map((hour) => ({ ...hour, temperature: 62, feelsLike: 61, precipMm: hour.precipMm })),
    days: bundle.days.map((day) => ({ ...day, min: 57, max: 68 })),
  });
  assert.equal(imperial.units, 'imperial');
  assert.equal(imperial.current.precip.mmPerHour, 0.5);
  assert.equal(imperial.hours[1]?.precipMm, 2.4);
  assert.equal(imperial.days[0]?.precipMm, 3.2);
});
