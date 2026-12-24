import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle, ScreenQuery } from '@day24/contract';
import { getScreenBundle, screenCacheKey } from './screen-cache.js';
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

test('屏幕缓存按语言分开，下拉刷新不复用旧包', async () => {
  assert.match(screenCacheKey(query), /^screen:v10:multi-source:/);
  assert.notEqual(screenCacheKey({ ...query, lang: 'zh' }), screenCacheKey({ ...query, lang: 'en' }));
  const kv = memoryKv();
  const env = { DAY24_CACHE: kv } as unknown as Env;
  let builds = 0;
  const load = async () => {
    builds += 1;
    return ScreenBundle.parse({
      place: { name: '新加坡', lat: 1.3, lon: 103.8, tz: 'Asia/Singapore' },
      units: 'metric',
      updatedAt: new Date(builds * 1000).toISOString(),
      current: {
        observedAt: '2026-12-24T03:00:00.000Z',
        condition: 'cloudy',
        text: '多云',
        temperature: builds,
        feelsLike: builds,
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
  };

  const first = await getScreenBundle(env, query, '新加坡', { load });
  const cached = await getScreenBundle(env, query, '新加坡', { load });
  const refreshed = await getScreenBundle(env, query, '新加坡', { fresh: true, load });
  assert.equal(first.cache, 'miss');
  assert.equal(cached.cache, 'hit');
  assert.equal(cached.bundle.current.temperature, 1);
  assert.equal(refreshed.cache, 'refresh');
  assert.equal(refreshed.bundle.current.temperature, 2);
  assert.equal(builds, 2);
});
