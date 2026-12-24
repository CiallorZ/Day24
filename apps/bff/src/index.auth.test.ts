import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROUTES, ScreenBundle, ScreenQuery } from '@day24/contract';
import worker from './index.js';
import { screenCacheKey } from './screen-cache.js';
import { REFRESH_LIMIT, refreshLimitKey } from './refresh-limit.js';
import type { Env, KVNamespace } from './types.js';

class MemoryKV {
  readonly store = new Map<string, string>();
  async get(key: string, type?: 'json'): Promise<string | unknown | null> {
    const value = this.store.get(key);
    if (value == null) return null;
    return type === 'json' ? JSON.parse(value) : value;
  }
  async put(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }
}

const query = ScreenQuery.parse({
  lat: '31.23', lon: '121.47', tz: 'Asia/Shanghai', hours: '24', days: '7', units: 'metric', aqiScale: 'cn',
});

const bundle = ScreenBundle.parse({
  place: { name: '上海', tz: 'Asia/Shanghai', lat: 31.23, lon: 121.47 },
  units: 'metric',
  current: {
    observedAt: '2026-12-24T03:00:00.000Z',
    condition: 'cloudy',
    text: '多云',
    temperature: 8,
    feelsLike: 6,
    humidity: 0.5,
    wind: { speed: 10, scale: 2, degree: 90, compass: '东' },
    precip: { mmPerHour: 0, type: 'none' },
  },
  hours: [],
  days: [],
  air: null,
  alerts: [{
    id: 'alert-full',
    title: '暴雨蓝色预警',
    level: 'blue',
    type: '暴雨',
    issuedAt: '2026-12-24T01:00:00.000Z',
    expiresAt: null,
    description: `${'预警正文'.repeat(200)}完整结尾`,
  }],
  sun: { sunrise: '07:00', solarNoon: '12:00', sunset: '19:00', goldenHour: '18:20', blueHour: '18:50', dayLengthMinutes: 720, polar: 'none' },
  updatedAt: '2026-12-24T03:00:00.000Z',
  attribution: { text: '测试', url: 'https://example.com' },
});

function makeEnv(extra: Partial<Env> = {}): { env: Env; kv: MemoryKV } {
  const kv = new MemoryKV();
  kv.store.set(screenCacheKey(query), JSON.stringify(bundle));
  return {
    kv,
    env: {
      DAY24_CACHE: kv as unknown as KVNamespace,
      QWEATHER_API_HOST: '',
      QWEATHER_PROJECT_ID: '',
      QWEATHER_KEY_ID: '',
      QWEATHER_PRIVATE_KEY_PEM: '',
      ...extra,
    },
  };
}

const screenUrl = `https://bff.test${ROUTES.screen}?lat=31.23&lon=121.47&tz=Asia/Shanghai&hours=24&days=7&units=metric&aqiScale=cn&name=上海`;

test('未配置 CLIENT_KEY 时普通 /v1/screen 读取保持开放', async () => {
  const { env } = makeEnv();
  const res = await worker.fetch(new Request(screenUrl), env);
  assert.equal(res.status, 200);
  const body = ScreenBundle.parse(await res.json());
  assert.equal(body.alerts[0]?.description.endsWith('…'), true);
});

test('配置 CLIENT_KEY 后缺少或错误密钥返回 401，且长度不同也不放行', async () => {
  const { env } = makeEnv({ CLIENT_KEY: 'client-secret' });
  const missing = await worker.fetch(new Request(screenUrl), env);
  assert.equal(missing.status, 401);
  const wrong = await worker.fetch(new Request(screenUrl, { headers: { 'x-day24-client': 'nope' } }), env);
  assert.equal(wrong.status, 401);
  const ok = await worker.fetch(new Request(screenUrl, { headers: { 'x-day24-client': 'client-secret' } }), env);
  assert.equal(ok.status, 200);
});

test('未配置 CLIENT_KEY 时超额刷新不再绕过缓存', async () => {
  const { env, kv } = makeEnv();
  kv.store.set(refreshLimitKey('203.0.113.8', query), String(REFRESH_LIMIT));
  const res = await worker.fetch(new Request(screenUrl, {
    headers: { 'x-day24-refresh': '1', 'cf-connecting-ip': '203.0.113.8' },
  }), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-cache'), 'hit');
});

test('预警详情路由返回未截断的完整正文', async () => {
  const { env } = makeEnv();
  const res = await worker.fetch(new Request(`${screenUrl.replace(ROUTES.screen, ROUTES.alert)}&id=alert-full`), env);
  assert.equal(res.status, 200);
  const alert = await res.json() as { description: string };
  assert.equal(alert.description.endsWith('完整结尾'), true);
  assert.equal(alert.description.includes('…'), false);
});
