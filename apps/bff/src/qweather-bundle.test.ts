import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test } from 'node:test';
import { ScreenBundle, type ScreenQuery } from '@day24/contract';
import { buildQweatherBundle, qweatherConfigured } from './qweather-bundle.js';
import { clearPublicApiCache } from './public-api.js';
import { buildFusedBundle } from './weather-fusion.js';
import type { Env } from './types.js';

const { privateKey } = generateKeyPairSync('ed25519');
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const query: ScreenQuery = { lat: 39.9, lon: 116.41, tz: 'Asia/Shanghai', hours: 2, days: 1, units: 'metric', aqiScale: 'cn', lang: 'zh' };

const current = {
  validTime: '2026-12-24T04:00:00Z',
  condition: { text: '小雨', code: '305' },
  temperature: { value: 8.2, unit: '°C' },
  feelsLike: { value: 6.4, unit: '°C' },
  humidity: 0.81,
  wind: { direction: { degree: 90, compass: 'e' }, speed: { value: 4, unit: 'm/s' }, scale: 3 },
  precipitation: { amount: { value: 1.2, unit: 'mm' }, intensity: { value: 1.2, unit: 'mm/h' }, type: 'rain' },
  pressure: { value: 1016, unit: 'hPa' },
  visibility: { value: 8, unit: 'km' },
  dewPoint: { value: 5, unit: '°C' },
  cloudCover: 0.9,
  uvIndex: 1,
};

function env(extra: Partial<Env> = {}): Env {
  return {
    DAY24_CACHE: { get: async () => null, put: async () => {} },
    QWEATHER_API_HOST: 'dev.example.qweatherapi.com',
    QWEATHER_DEVELOPER_ID: 'QTESTDEV01',
    QWEATHER_PROJECT_ID: 'project',
    QWEATHER_KEY_ID: 'key',
    QWEATHER_PRIVATE_KEY_PEM: pem,
    ...extra,
  };
}

test('未配置 JWT 时不请求和风，融合状态记为未配置', async () => {
  clearPublicApiCache();
  const bare = env({ QWEATHER_API_HOST: '', QWEATHER_PROJECT_ID: '', QWEATHER_KEY_ID: '', QWEATHER_PRIVATE_KEY_PEM: '' });
  assert.equal(qweatherConfigured(bare), false);
  let called = false;
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    called = true;
    const url = String(input);
    if (url.includes('qweatherapi.com')) throw new Error('should not call qweather');
    return new Response('unavailable', { status: 503 });
  };
  try {
    await assert.rejects(buildFusedBundle(bare, { ...query, lat: 1, lon: 1, tz: 'Etc/UTC' }, '测试'));
    const bundle = await buildFusedBundle(env({ QWEATHER_PRIVATE_KEY_PEM: '' }), query, '北京').catch(() => null);
    assert.equal(bundle, null);
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(called, true);
});

test('和风 JWT 源组装实况、逐时、逐日、空气、预警和 5 分钟降水', async () => {
  clearPublicApiCache();
  const original = globalThis.fetch;
  const paths: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    paths.push(url);
    assert.match(String((init?.headers as Record<string, string> | undefined)?.Authorization), /^Bearer /);
    if (url.includes('/weather/v1/current/')) return Response.json(current);
    if (url.includes('/weather/v1/hourly/')) return Response.json({ hours: [
      { forecastTime: '2026-12-24T12:00+08:00', condition: { text: '小雨', code: '305' }, temperature: { value: 8, unit: '°C' }, feelsLike: { value: 6, unit: '°C' }, humidity: 80, wind: { direction: { degree: 80 }, speed: { value: 4, unit: 'm/s' } }, precipitation: { amount: { value: 1.1, unit: 'mm' }, probability: 0.7 }, pressure: { value: 1016, unit: 'hPa' }, visibility: { value: 8000, unit: 'm' }, cloudCover: 0.8 },
      { forecastTime: '2026-12-24T13:00+08:00', condition: { text: '多云', code: '101' }, temperature: { value: 9, unit: '°C' }, feelsLike: { value: 7, unit: '°C' }, wind: { speed: { value: 3, unit: 'm/s' } }, precipitation: { amount: { value: 0, unit: 'mm' }, probability: 0.2 } },
    ] });
    if (url.includes('/weather/v1/daily/')) return Response.json({ days: [{
      forecastStartTime: '2026-12-24T00:00+08:00',
      temperatureMax: { value: 11, unit: '°C' },
      temperatureMin: { value: 4, unit: '°C' },
      uvIndexMax: 2,
      astro: { sunrise: '2026-12-23T22:36:00Z', sunset: '2026-12-24T08:58:00Z' },
      daytime: { condition: { text: '小雨', code: '305' }, precipitation: { amount: { value: 3.2, unit: 'mm' }, probability: 0.64 }, wind: { speed: { value: 4, unit: 'm/s' }, direction: { degree: 90 } } },
    }] });
    if (url.includes('/airquality/')) return Response.json({ indexes: [{ code: 'cn-mee', aqi: 42, category: '优', primaryPollutant: { name: 'PM2.5' } }], pollutants: [{ code: 'pm2p5', concentration: { value: 18, unit: 'µg/m³' } }] });
    if (url.includes('/weatheralert/')) return Response.json({ alerts: [{ id: 'alert-1', headline: '北京市气象台发布暴雨蓝色预警', color: { code: 'blue' }, eventType: { name: '暴雨' }, issuedTime: '2026-12-24T01:00+08:00', expireTime: '2026-12-24T12:00+08:00', senderName: '北京市气象台', description: '有暴雨。' }] });
    if (url.includes('/v7/minutely/5m')) return Response.json({ code: '200', summary: '未来两小时有小雨。', minutely: Array.from({ length: 8 }, () => ({ precip: '0.1', type: 'rain' })) });
    if (url.includes('/data')) return Response.json({ data: current });
    return new Response('missing', { status: 404 });
  };
  try {
    const bundle = await buildQweatherBundle(env(), query, '北京');
    assert.equal(ScreenBundle.safeParse(bundle).success, true);
    assert.equal(bundle.current.temperature, 8.2);
    assert.equal(bundle.current.wind.speed, 14.4);
    assert.equal(bundle.hours[0]?.humidity, 0.8);
    assert.equal(bundle.hours[0]?.visibility, 8);
    assert.equal(bundle.days[0]?.date, '2026-12-24');
    assert.equal(bundle.days[0]?.max, 11);
    assert.equal(bundle.days[0]?.sunrise, '06:36');
    assert.equal(bundle.days[0]?.pop, 0.64);
    assert.equal(bundle.air?.aqi, 42);
    assert.equal(bundle.alerts[0]?.level, 'blue');
    assert.equal(bundle.insights?.minutely?.stepMinutes, 5);
    assert.equal(bundle.insights?.minutely?.source, 'qweather');
    assert.equal(bundle.insights?.minutely?.precipitation[0], 1.2);
    assert.equal(bundle.insights?.minutely?.description, '当前有小雨，未来两小时还会持续。');
    assert.notEqual(bundle.insights?.minutely?.description, '未来两小时有小雨。');
    assert.equal(bundle.insights?.coverage.alertsAvailable, true);
    assert.equal(bundle.attribution.text, '数据 和风天气');
    assert.ok(paths.some((path) => path.includes('/weather/v1/current/39.90/116.41')));
    assert.ok(paths.some((path) => path.includes('/v7/minutely/5m?location=116.41,39.90')));
  } finally {
    globalThis.fetch = original;
  }
});

test('和风请求 14 日时接受较短响应，缺温度的本地日不伪造为零度', async (t) => {
  const requests: string[] = [];
  const warnings = t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    if (url.pathname.includes('/weather/v1/current/')) return Response.json(current);
    if (url.pathname.includes('/weather/v1/hourly/')) return Response.json({ hours: [{ ...current, forecastTime: current.validTime }] });
    if (url.pathname.includes('/weather/v1/daily/')) {
      requests.push(url.searchParams.get('days')!);
      return Response.json({ days: [null, 0].map((value, index) => ({
        forecastStartTime: index ? '2026-12-24T16:00:00Z' : '2026-12-23T16:00:00Z',
        temperatureMin: { value, unit: '°C' }, temperatureMax: { value: 8, unit: '°C' },
        sunrise: '08:15', uvIndexMax: null,
      })) });
    }
    return new Response(null, { status: 404 });
  });
  const bundle = await buildQweatherBundle(env(), { ...query, days: 14 }, '北京');
  assert.deepEqual(requests, ['14']);
  assert.equal(warnings.mock.calls.filter((call) => call.arguments[0] === 'qweather daily forecast skipped').length, 1);
  assert.equal(bundle.insights?.coverage.dailyCount, 1);
  assert.equal(bundle.days[0]?.date, '2026-12-25');
  assert.equal(bundle.days[0]?.min, 0);
  assert.equal(bundle.days[0]?.uvIndexMax, undefined);
  assert.notEqual(bundle.sun.sunrise, '08:15');
});

test('和风短时标题走 describeMinutely，不沿用上游「未来两小时无降水」', async () => {
  clearPublicApiCache();
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('/weather/v1/current/')) return Response.json({ ...current, condition: { text: '多云', code: '101' }, precipitation: { amount: { value: 0, unit: 'mm' }, intensity: { value: 0, unit: 'mm/h' }, type: 'none' } });
    if (url.includes('/weather/v1/hourly/')) return Response.json({ hours: [
      { forecastTime: '2026-12-24T12:00+08:00', condition: { text: '多云', code: '101' }, temperature: { value: 8, unit: '°C' }, feelsLike: { value: 6, unit: '°C' }, wind: { speed: { value: 4, unit: 'm/s' } }, precipitation: { amount: { value: 0, unit: 'mm' }, probability: 0.1 } },
    ] });
    if (url.includes('/weather/v1/daily/')) return Response.json({ days: [] });
    if (url.includes('/v7/minutely/5m')) return Response.json({ code: '200', summary: '未来两小时无降水', minutely: Array.from({ length: 8 }, () => ({ precip: '0', type: 'rain' })) });
    if (url.includes('/airquality/') || url.includes('/weatheralert/')) return new Response('nope', { status: 404 });
    return new Response('missing', { status: 404 });
  };
  try {
    const bundle = await buildQweatherBundle(env(), query, '北京');
    assert.equal(bundle.insights?.minutely?.description, '未来两小时没有明显降水。');
    assert.notEqual(bundle.insights?.minutely?.description, '未来两小时无降水');
  } finally {
    globalThis.fetch = original;
  }
});

test('凭据齐全时和风作为融合主源，其它源失败仍保留和风', async () => {
  clearPublicApiCache();
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('qweatherapi.com') && url.includes('/weather/v1/current/')) return Response.json(current);
    if (url.includes('/weather/v1/hourly/')) return Response.json({ hours: [
      { forecastTime: '2026-12-24T12:00+08:00', condition: { text: '小雨', code: '305' }, temperature: { value: 8, unit: '°C' }, feelsLike: { value: 6, unit: '°C' }, wind: { speed: { value: 4, unit: 'm/s' } }, precipitation: { amount: { value: 1, unit: 'mm' }, probability: 0.4 } },
    ] });
    if (url.includes('/weather/v1/daily/')) return Response.json({ days: [] });
    if (url.includes('/airquality/') || url.includes('/weatheralert/') || url.includes('/minutely/')) return new Response('nope', { status: 404 });
    return new Response('unavailable', { status: 503 });
  };
  try {
    const bundle = await buildFusedBundle(env(), query, '北京');
    assert.equal(bundle.current.temperature, 8.2);
    assert.equal(bundle.insights?.sources?.find((source) => source.id === 'qweather')?.status, 'used');
    assert.equal(bundle.insights?.sources?.find((source) => source.id === 'caiyun')?.reason, 'not-configured');
    assert.equal(bundle.insights?.fusion?.confidence, 'single-source');
    assert.equal(bundle.insights?.sources?.length, 6);
  } finally {
    globalThis.fetch = original;
  }
});
