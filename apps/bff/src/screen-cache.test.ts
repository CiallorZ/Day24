import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle, ScreenQuery } from '@day24/contract';
import { getScreenBundle, SCREEN_CACHE_STALE_TTL, SCREEN_CACHE_TTL, screenCacheKey } from './screen-cache.js';
import type { Env, KVNamespace } from './types.js';

const query = ScreenQuery.parse({ lat: '1.3', lon: '103.8', tz: 'Asia/Singapore', hours: '24', days: '7', units: 'metric', aqiScale: 'cn' });

function memoryKv(): KVNamespace & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string, type?: 'json') {
      const value = store.get(key);
      if (value == null) return null;
      return type === 'json' ? JSON.parse(value) : value;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
  };
}

function sampleBundle(temperature: number) {
  return ScreenBundle.parse({
    place: { name: '新加坡', lat: 1.3, lon: 103.8, tz: 'Asia/Singapore' },
    units: 'metric',
    updatedAt: new Date(temperature * 1000).toISOString(),
    current: {
      observedAt: '2026-12-24T03:00:00.000Z',
      condition: 'cloudy',
      text: '多云',
      temperature,
      feelsLike: temperature,
      humidity: 0.6,
      wind: { degree: 10, compass: '北', speed: 3, scale: 1 },
      precip: { mmPerHour: 0, type: 'none' },
    },
    hours: [],
    days: [],
    air: null,
    alerts: [],
    sun: { sunrise: '07:00', solarNoon: '12:00', sunset: '19:00', goldenHour: '18:20', blueHour: '18:50', dayLengthMinutes: 720, polar: 'none' },
    attribution: { text: '测试', url: 'https://example.com' },
  });
}

test('屏幕缓存按语言分开，下拉刷新不复用旧包', async () => {
  assert.match(screenCacheKey(query), /^screen:v14:multi-source:/);
  assert.notEqual(screenCacheKey({ ...query, lang: 'zh' }), screenCacheKey({ ...query, lang: 'en' }));
  const kv = memoryKv();
  const env = { DAY24_CACHE: kv } as unknown as Env;
  let builds = 0;
  const load = async () => {
    builds += 1;
    return sampleBundle(builds);
  };

  const first = await getScreenBundle(env, query, '新加坡', { load, cacheApi: null });
  const cached = await getScreenBundle(env, query, '新加坡', { load, cacheApi: null });
  const refreshed = await getScreenBundle(env, query, '新加坡', { fresh: true, load, cacheApi: null });
  assert.equal(first.cache, 'miss');
  assert.equal(cached.cache, 'hit');
  assert.equal(cached.bundle.current.temperature, 1);
  assert.equal(refreshed.cache, 'refresh');
  assert.equal(refreshed.bundle.current.temperature, 2);
  assert.equal(builds, 2);
});

test('过期但仍在陈旧窗口内时先返回旧包，再后台刷新', async () => {
  const kv = memoryKv();
  const env = { DAY24_CACHE: kv } as unknown as Env;
  let builds = 0;
  let clock = 1_000_000;
  const load = async () => {
    builds += 1;
    return sampleBundle(builds);
  };
  const pending: Promise<unknown>[] = [];
  const waitUntil = (promise: Promise<unknown>) => { pending.push(promise); };

  await getScreenBundle(env, query, '新加坡', { load, cacheApi: null, now: () => clock });
  clock += (SCREEN_CACHE_TTL + 10) * 1000;
  const stale = await getScreenBundle(env, query, '新加坡', { load, cacheApi: null, now: () => clock, waitUntil });
  assert.equal(stale.cache, 'stale');
  assert.equal(stale.bundle.current.temperature, 1);
  await Promise.all(pending);
  assert.equal(builds, 2);

  const fresh = await getScreenBundle(env, query, '新加坡', { load, cacheApi: null, now: () => clock });
  assert.equal(fresh.cache, 'hit');
  assert.equal(fresh.bundle.current.temperature, 2);
});

test('超过陈旧窗口后同步重建，不再返回过期包', async () => {
  const kv = memoryKv();
  const env = { DAY24_CACHE: kv } as unknown as Env;
  let builds = 0;
  let clock = 5_000_000;
  const load = async () => {
    builds += 1;
    return sampleBundle(builds);
  };
  await getScreenBundle(env, query, '新加坡', { load, cacheApi: null, now: () => clock });
  clock += (SCREEN_CACHE_STALE_TTL + 5) * 1000;
  const rebuilt = await getScreenBundle(env, query, '新加坡', { load, cacheApi: null, now: () => clock });
  assert.equal(rebuilt.cache, 'miss');
  assert.equal(rebuilt.bundle.current.temperature, 2);
  assert.equal(builds, 2);
});

test('同格请求统一在网格中心融合，缓存命中仍使用请求地点名', async () => {
  const kv = memoryKv();
  const env = { DAY24_CACHE: kv } as unknown as Env;
  const load = async (_env: Env, requested: typeof query) => {
    assert.equal(requested.lat, 1.3);
    assert.equal(requested.lon, 103.8);
    return sampleBundle(20);
  };
  await getScreenBundle(env, { ...query, lat: 1.303, lon: 103.801 }, '地点甲', { load, cacheApi: null });
  const result = await getScreenBundle(env, { ...query, lat: 1.299, lon: 103.797 }, '地点乙', { load, cacheApi: null });
  assert.equal(result.cache, 'hit');
  assert.equal(result.bundle.place.name, '地点乙');
});
