import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle } from '@day24/contract';
import { caiyunWeatherCode, mapCaiyunAir, mapCaiyunAlerts, mapCaiyunCurrent, mapCaiyunDays, mapCaiyunHours } from './caiyun-mappers.js';
import { encodeQueryComponent, signCaiyun, signatureInput } from './caiyun.js';
import { buildCaiyunBundle } from './caiyun-bundle.js';
import type { CaiyunResponse } from './caiyun.js';

const realtime: CaiyunResponse['result']['realtime'] = {
  temperature: 20, apparent_temperature: 22, humidity: 0.5, cloudrate: 0.3,
  skycon: 'PARTLY_CLOUDY_DAY', visibility: 16, pressure: 101000, dswrf: 200,
  wind: { speed: 18, direction: 90 }, precipitation: { local: { intensity: 2, datasource: 'radar' } },
  air_quality: { pm25: 12, pm10: 24, o3: 32, so2: 3, no2: 18, co: 0.7, aqi: { chn: 42, usa: 58 }, description: { chn: '优', usa: '中等' } },
  life_index: { ultraviolet: { index: 3, desc: '中等' } },
};

test('彩云签名匹配官方 Node.js 示例，冒号值使用表单编码', async () => {
  const input = signatureInput('/v2.6/your_app_key/116.3176,39.9760/weather', { hourlysteps: '24', dailysteps: '1', alert: 'true' }, 'your_app_key', '0195c68a-42e7-7243-bff2-ac97a78b837d', 1742791910);
  assert.equal(await signCaiyun('your_app_secret', input), 'KfHsk3z2XfX6Yxox4Uf_VgyM0wHk6bWEyRqZ9QOJUYw=');
  assert.equal(encodeQueryComponent('metric:v2'), 'metric%3Av2');
});

test('彩云天气码保留昼夜、雾霾、沙尘和强降水强度', () => {
  assert.equal(caiyunWeatherCode('CLEAR_NIGHT'), 'clearNight');
  assert.equal(caiyunWeatherCode('LIGHT_HAZE'), 'haze');
  assert.equal(caiyunWeatherCode('SAND'), 'dust');
  assert.equal(caiyunWeatherCode('STORM_RAIN'), 'heavyRain');
  assert.equal(caiyunWeatherCode('HEAVY_SNOW'), 'heavySnow');
  assert.equal(caiyunWeatherCode('NEW_CONDITION'), 'unknown');
});

test('metric:v2 实况与空气质量：气压 Pa 转 hPa、风速已为 km/h、CO 为 mg/m³', () => {
  const current = mapCaiyunCurrent(realtime, 'metric', '2026-12-22T00:00:00Z');
  assert.equal(current.pressure, 1010);
  assert.equal(current.wind.speed, 18);
  assert.equal(current.precip.mmPerHour, 2);
  assert.equal(current.condition, 'drizzle');
  assert.equal(current.text, '小雨');
  assert.equal(current.precip.type, 'rain');
  assert.equal(current.uvIndex, undefined);
  const air = mapCaiyunAir(realtime.air_quality, 'cn', '2026-12-22T00:00:00Z');
  assert.equal(air?.aqi, 42);
  assert.equal(air?.primary, null);
  assert.equal(mapCaiyunAir(realtime.air_quality, 'us', '2026-12-22T00:00:00Z')?.aqi, 58);
  assert.equal(air?.pollutants.find((item) => item.key === 'co')?.unit, 'mg/m³');
});

test('彩云生活指数紫外线只留在 lifeIndices，不冒充 UVI', () => {
  const current = mapCaiyunCurrent(realtime, 'metric', '2026-12-22T00:00:00Z');
  assert.equal(current.uvIndex, undefined);
  const days = mapCaiyunDays({
    astro: [{ date: '2026-12-22', sunrise: { time: '07:30' }, sunset: { time: '16:55' } }],
    temperature: [{ date: '2026-12-22', min: 10, max: 20, avg: 15 }],
    precipitation: [{ date: '2026-12-22', min: 0, max: 0, avg: 0, probability: 0 }],
    skycon: [{ date: '2026-12-22', value: 'CLEAR_DAY' }],
    wind: [{ date: '2026-12-22', avg: { speed: 8, direction: 90 }, max: { speed: 12, direction: 90 } }],
    humidity: [{ date: '2026-12-22', min: 0.4, max: 0.6, avg: 0.5 }],
    cloudrate: [{ date: '2026-12-22', min: 0.2, max: 0.4, avg: 0.3 }],
    visibility: [{ date: '2026-12-22', min: 10, max: 16, avg: 16 }],
    life_index: { ultraviolet: [{ date: '2026-12-22', index: '3', desc: '中等' }] },
  }, 'metric', 'cn');
  assert.equal(days[0]?.uvIndexMax, undefined);
});

test('彩云明确返回缺数据时不把全零占位当成清洁空气', () => {
  const missing: CaiyunResponse['result']['realtime']['air_quality'] = {
    pm25: 0, pm10: 0, o3: 0, so2: 0, no2: 0, co: 0,
    aqi: { chn: 0, usa: 0 }, description: { chn: '缺数据', usa: '' },
  };
  assert.equal(mapCaiyunAir(missing, 'cn', '2026-12-22T00:00:00Z'), null);
  assert.equal(mapCaiyunAir(missing, 'us', '2026-12-22T00:00:00Z'), null);
});

test('彩云风向 360 度与负角度都归一化到共享契约范围', () => {
  const hour = { datetime: '2026-12-22T08:00+08:00', value: 20 };
  const hours = mapCaiyunHours({
    temperature: [hour, hour], apparent_temperature: [hour, hour],
    precipitation: [{ ...hour, value: 0, probability: 0 }, { ...hour, value: 0, probability: 0 }],
    skycon: [{ datetime: hour.datetime, value: 'CLEAR_DAY' }, { datetime: hour.datetime, value: 'CLEAR_DAY' }],
    wind: [{ datetime: hour.datetime, speed: 10, direction: 360 }, { datetime: hour.datetime, speed: 10, direction: -10 }],
    dswrf: [{ ...hour, value: 400 }, { ...hour, value: 0 }],
    humidity: [hour, hour], cloudrate: [hour, hour], pressure: [hour, hour], visibility: [hour, hour],
  }, 'metric', 'cn');
  assert.deepEqual(hours.map(item => item.uvIndex), [undefined, undefined]);
  assert.deepEqual(hours.map((item) => item.windDirection), [0, 350]);
  assert.equal(mapCaiyunCurrent({ ...realtime, wind: { speed: 10, direction: 360 } }, 'metric', '2026-12-22T00:00:00Z').wind.degree, 0);
});

test('彩云预警按四位 code 映射，发布时间从 Unix 秒转换且不伪造失效时间', () => {
  const alerts = mapCaiyunAlerts({ content: [{ alertId: 'a', title: '雷电黄色预警', code: '0902', pubtimestamp: 1742791910, description: '原文', source: '发布台站' }] }, 1742791910);
  assert.equal(alerts[0]?.level, 'yellow');
  assert.equal(alerts[0]?.type, '雷电');
  assert.equal(alerts[0]?.issuedAt, '2025-03-24T04:51:50.000Z');
  assert.equal(alerts[0]?.expiresAt, null);
});

test('彩云 14 日请求按实际覆盖返回，缺失的温度和分列日期不挪用后一天', async (t) => {
  const first = { date: '2026-12-22T00:00+08:00', min: 0, max: 10, avg: 5 };
  const last = { ...first, date: '2027-01-04T00:00+08:00', min: 6, probability: 50, avg: 0.5 };
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    requests.push(new URL(input).searchParams.get('dailysteps')!);
    return Response.json({
      status: 'ok', server_time: 1797897600, timezone: 'Asia/Shanghai',
      result: {
        realtime,
        hourly: { temperature: [] },
        daily: {
          temperature: [first, { ...first, date: '2026-12-23', min: null }, last],
          skycon: [{ date: last.date, value: 'LIGHT_RAIN' }],
          precipitation: [last],
          astro: [{ date: last.date, sunrise: { time: '08:15' }, sunset: { time: '16:55' } }],
        },
      },
    });
  });
  const env = {
    DAY24_CACHE: { get: async () => null, put: async () => {} }, QWEATHER_API_HOST: '',
    QWEATHER_PROJECT_ID: '', QWEATHER_KEY_ID: '', QWEATHER_PRIVATE_KEY_PEM: '', CAIYUN_APP_KEY: 'test-key',
  };
  const query = { lat: 39.98, lon: 116.32, tz: 'Asia/Shanghai', hours: 48, days: 14, units: 'metric', aqiScale: 'cn', lang: 'zh' } as const;
  const bundle = await buildCaiyunBundle(env, query, '北京');
  assert.deepEqual(requests, ['14']);
  assert.equal(bundle.insights?.coverage.dailyCount, 2);
  assert.deepEqual(bundle.days.map((day) => day.date), ['2026-12-22', '2027-01-04']);
  assert.equal(bundle.days[0]?.min, 0);
  assert.equal(bundle.days[0]?.condition, 'unknown');
  assert.equal(bundle.days[0]?.pop, undefined);
  assert.equal(bundle.days[0]?.windSpeed, undefined);
  assert.notEqual(bundle.sun.sunrise, '08:15');
  assert.equal(bundle.days[1]?.pop, 0.5);
  assert.equal(bundle.days[1]?.condition, 'drizzle');
  assert.equal(bundle.days[1]?.sunrise, '08:15');
});

test('彩云完整聚合通过契约，保留套餐实际返回的覆盖范围', async () => {
  const hour = { datetime: '2026-12-22T08:00+08:00', value: 20 };
  const day = { date: '2026-12-22T00:00+08:00', min: 10, max: 20, avg: 15, probability: 50 };
  const response: CaiyunResponse = {
    status: 'ok', server_time: 1797897600, timezone: 'Asia/Shanghai', unit: 'metric:v2',
    result: {
      realtime,
      minutely: {
        datasource: 'radar', description: '未来一小时不会下雨',
        precipitation_2h: [0, 0.1], probability: [0, 0.1, 0.2, 0.1], accumulation: [0, 0.1],
      },
      hourly: {
        temperature: [hour], apparent_temperature: [hour], precipitation: [{ ...hour, value: 2, probability: 50 }],
        skycon: [{ datetime: hour.datetime, value: 'PARTLY_CLOUDY_DAY' }],
        wind: [{ datetime: hour.datetime, speed: 18, direction: 90 }],
        humidity: [{ ...hour, value: 0.5 }], cloudrate: [{ ...hour, value: 0.3 }], pressure: [{ ...hour, value: 101000 }], visibility: [{ ...hour, value: 16 }], dswrf: [{ ...hour, value: 200 }],
        air_quality: { aqi: [{ datetime: hour.datetime, value: { chn: 42, usa: 58 } }] },
      },
      daily: {
        astro: [{ date: day.date, sunrise: { time: '07:30' }, sunset: { time: '16:55' } }],
        temperature: [day], precipitation: [day], skycon: [{ date: day.date, value: 'CLEAR_DAY' }],
        wind: [{ date: day.date, avg: { speed: 18, direction: 90 }, max: { speed: 25, direction: 90 } }],
        humidity: [{ ...day, avg: 0.5 }], cloudrate: [{ ...day, avg: 0.3 }], visibility: [{ ...day, avg: 16 }], dswrf: [{ ...day, max: 200 }],
        life_index: { ultraviolet: [{ date: day.date, index: '3', desc: '中等' }] },
      },
    },
  };
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify(response));
  try {
    const bundle = await buildCaiyunBundle({ DAY24_CACHE: { get: async () => null, put: async () => {} }, QWEATHER_API_HOST: '', QWEATHER_PROJECT_ID: '', QWEATHER_KEY_ID: '', QWEATHER_PRIVATE_KEY_PEM: '', CAIYUN_APP_KEY: 'test-key', CAIYUN_AUTH_MODE: 'token' }, { lat: 39.976, lon: 116.3176, tz: 'Asia/Shanghai', hours: 48, days: 7, units: 'metric', aqiScale: 'cn', lang: 'zh' }, '北京');
    assert.equal(ScreenBundle.safeParse(bundle).success, true);
    assert.equal(bundle.hours[0]?.pop, 0.5);
    assert.equal(bundle.days[0]?.sunrise, '07:30');
    assert.equal(bundle.insights?.coverage.dailyCount, 1);
    assert.equal(bundle.insights?.coverage.minutelyAvailable, true);
    assert.equal(bundle.insights?.minutely?.description, '未来一小时不会下雨');
    assert.deepEqual(bundle.insights?.minutely?.precipitation, [0, 0.1]);
    assert.deepEqual(bundle.insights?.minutely?.probability, [0, 0.1, 0.2, 0.1]);
    assert.equal(bundle.insights?.minutely?.stepMinutes, 1);
    assert.equal(bundle.insights?.minutely?.source, 'caiyun');
    // 没有生效预警不等于上游不支持预警；覆盖能力按接口能力标注。
    assert.equal(bundle.insights?.coverage.alertsAvailable, true);
  } finally {
    globalThis.fetch = original;
  }
});
