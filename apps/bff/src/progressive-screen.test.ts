import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { ScreenBundle } from '@day24/contract';
import worker from './index.js';
import { clearPublicApiCache } from './public-api.js';
import type { Env } from './types.js';

const at = '2026-12-22T00:00:00Z';
const temperature = { value: 19, unit: '°C' };
const condition = { text: '晴', code: '100' };
const wind = { speed: { value: 2, unit: 'm/s' }, direction: { degree: 90 }, scale: 2 };
const current = {
  validTime: at, temperature, feelsLike: temperature, condition, wind, humidity: 0.5,
  dewPoint: { value: 8, unit: '°C' }, pressure: { value: 1010, unit: 'hPa' },
  visibility: { value: 12, unit: 'km' },
  precipitation: { intensity: { value: 0, unit: 'mm/h' }, type: 'none', probability: 0 },
};
const qweather = {
  QWEATHER_API_HOST: 'weather.example.org', QWEATHER_DEVELOPER_ID: 'developer',
  QWEATHER_PROJECT_ID: 'project', QWEATHER_KEY_ID: 'key',
  QWEATHER_PRIVATE_KEY_PEM: generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
};

function gate() {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => { open = resolve; });
  return { wait, open };
}

function setup(t: TestContext, credentials: Partial<Env> = {}) {
  clearPublicApiCache();
  t.after(clearPublicApiCache);
  const store = new Map<string, string>();
  const env: Env = {
    DAY24_CACHE: {
      async get(key: string, type?: 'json') {
        const raw = store.get(key);
        return raw && type === 'json' ? JSON.parse(raw) : raw ?? null;
      },
      async put(key, value) { store.set(key, value); },
    },
    QWEATHER_API_HOST: '', QWEATHER_PROJECT_ID: '', QWEATHER_KEY_ID: '', QWEATHER_PRIVATE_KEY_PEM: '',
    CAIYUN_APP_KEY: 'server-only', ...credentials,
  };
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (promise: Promise<unknown>) => { pending.push(promise); } };
  const calls: string[] = [];
  const met = gate();
  const controls = {
    caiyun: Promise.resolve(), qweather: Promise.resolve(), qReady: gate(), met: met.wait,
    failCaiyun: false, failMet: false, temperature: 20,
  };
  t.mock.method(globalThis, 'fetch', async (input: string, init?: RequestInit) => {
    const { hostname, pathname } = new URL(input);
    calls.push(hostname + pathname);
    if (hostname === 'api.caiyunapp.com') {
      await controls.caiyun;
      if (controls.failCaiyun) return new Response('failed', { status: 503 });
      return Response.json({
        status: 'ok', server_time: Date.parse(at) / 1000, timezone: 'Asia/Shanghai',
        result: {
          realtime: {
            temperature: controls.temperature, apparent_temperature: 19, humidity: 0.5, cloudrate: 0.2,
            skycon: 'CLEAR_DAY', visibility: 16, pressure: 101000,
            wind: { speed: 10, direction: 90 }, precipitation: { local: { intensity: 0 } },
          },
          hourly: { temperature: [{ datetime: at, value: 20 }], apparent_temperature: [], precipitation: [],
            wind: [], skycon: [], humidity: [], cloudrate: [], visibility: [], pressure: [] },
          daily: { temperature: [{ date: '2026-12-22', min: 12, max: 24 }] },
        },
      });
    }
    if (hostname === qweather.QWEATHER_API_HOST) {
      assert.match(new Headers(init?.headers).get('authorization') ?? '', /^Bearer /);
      await controls.qweather;
      if (pathname.startsWith('/weather/v1/current/')) return Response.json(current);
      if (pathname.includes('/hourly/')) return Response.json({ hours: [{ ...current, forecastTime: at }] });
      if (pathname.includes('/daily/')) return Response.json({ days: [] });
      if (pathname.includes('/minutely/')) controls.qReady.open();
      return Response.json({});
    }
    if (hostname === 'api.met.no') {
      await controls.met;
      if (controls.failMet) return new Response('failed', { status: 503 });
      return Response.json({ properties: { timeseries: [{
        time: at, data: { instant: { details: { air_temperature: 21, wind_speed: 2 } } },
      }] } });
    }
    if (hostname === 'aviationweather.gov') return Response.json([]);
    return new Response('unavailable', { status: 503 });
  });
  function screen(name: string, progressive = true, days = 7, lat = 39.9, fresh = false) {
    const url = `https://example.org/v1/screen?lat=${lat}&lon=116.41&tz=Asia/Shanghai&days=${days}&name=${name}`;
    const headers = new Headers();
    if (progressive) headers.set('x-day24-progressive', '1');
    if (fresh) headers.set('x-day24-refresh', '1');
    return worker.fetch(new Request(url, { headers }), env, ctx);
  }
  return { env, screen, calls, met, controls, store, pending };
}

async function read(response: Response, stage: 'initial' | 'full') {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-day24-stage'), stage);
  assert.match(response.headers.get('access-control-expose-headers')!, /x-day24-stage/);
  if (stage === 'initial') assert.equal(response.headers.get('cache-control'), 'no-store');
  const raw = await response.text();
  assert.doesNotMatch(raw, /server-only|PRIVATE KEY|Bearer /);
  return ScreenBundle.parse(JSON.parse(raw));
}

test('和风先到，慢彩云仍参与全量，并发首屏、普通续取和缓存命中不重复取数', { timeout: 3000 }, async (t) => {
  const { screen, calls, controls, met, store, pending, env } = setup(t, qweather);
  const reads = t.mock.method(env.DAY24_CACHE, 'get');
  const slow = gate();
  controls.caiyun = slow.wait;
  const [a, b] = await Promise.all([screen('甲'), screen('乙', true, 7, 39.901)]);
  const first = await read(a, 'initial');
  assert.equal(first.current.temperature, 19);
  assert.equal(first.place.name, '甲');
  assert.equal((await read(b, 'initial')).place.name, '乙');
  assert.equal(store.size, 0);
  assert.equal(reads.mock.callCount(), 1);
  assert.ok(pending.length > 0);
  assert.ok(calls.some((url) => url.startsWith('api.caiyunapp.com/')));
  assert.ok(calls.some((url) => url.startsWith('api.met.no/')));
  const follow = screen('续取', false);
  slow.open();
  met.open();
  const full = await read(await follow, 'full');
  assert.equal(full.place.name, '续取');
  assert.equal(full.insights?.sources?.find((s) => s.status === 'used')?.id, 'caiyun');
  assert.equal(full.insights?.sources?.find((s) => s.id === 'met-norway')?.status, 'fallback');
  await Promise.all(pending);
  assert.equal(store.size, 1);
  const cached = await screen('命中');
  assert.equal(cached.headers.get('x-cache'), 'hit');
  assert.equal((await read(cached, 'full')).place.name, '命中');
  assert.equal(calls.filter((url) => url.startsWith(qweather.QWEATHER_API_HOST)).length, 6);
  assert.equal(new Set(calls).size, calls.length);
});

test('彩云先到不等慢和风，异地分开取数和写入', { timeout: 3000 }, async (t) => {
  const { screen, controls, calls, met, pending, store } = setup(t, qweather);
  const slow = gate();
  controls.qweather = slow.wait;
  const both = await Promise.all([screen('甲'), screen('乙', true, 7, 31.23)]);
  const bundles = await Promise.all(both.map((response) => read(response, 'initial')));
  assert.deepEqual(bundles.map((b) => b.place.lat), [39.9, 31.23]);
  assert.ok(bundles.every((b) => b.current.temperature === 20 && b.insights?.sources?.length === 1));
  assert.equal(calls.filter((url) => url.includes('/weather/v1/current/')).length, 2);
  slow.open();
  met.open();
  await Promise.all(pending);
  assert.equal(store.size, 2);
  assert.equal((await read(await screen('乙', false, 7, 31.23), 'full')).place.lat, 31.23);
});

test('两家在窗口内完成时初包合并，后台仅补一次全量', { timeout: 3000 }, async (t) => {
  const { screen, controls, calls, met, pending } = setup(t, qweather);
  controls.caiyun = controls.qReady.wait;
  const initial = await read(await screen('甲'), 'initial');
  assert.deepEqual(initial.insights?.sources?.map((s) => s.id), ['caiyun', 'qweather']);
  met.open();
  await Promise.all(pending);
  assert.equal(new Set(calls).size, calls.length);
});

test('普通请求先启动，渐进请求复用该轮国内源，普通请求仍只取全量', { timeout: 3000 }, async (t) => {
  const { screen, calls, met, pending } = setup(t);
  const legacy = screen('普通', false);
  await new Promise((resolve) => setImmediate(resolve));
  const initial = await read(await screen('渐进'), 'initial');
  assert.equal(initial.place.name, '渐进');
  met.open();
  assert.equal((await read(await legacy, 'full')).place.name, '普通');
  await Promise.all(pending);
  assert.equal(new Set(calls).size, calls.length);
});

test('无国内凭据直接返回公共源全量，旧版及 14 日只读全量', async (t) => {
  const { screen, calls, met, pending, env } = setup(t, { CAIYUN_APP_KEY: undefined });
  met.open();
  const full = await read(await screen('无凭据'), 'full');
  assert.equal(full.insights?.sources?.filter((s) => s.reason === 'not-configured').length, 2);
  assert.ok(calls.every((url) => !url.includes('caiyunapp') && !url.includes(qweather.QWEATHER_API_HOST)));
  env.CAIYUN_APP_KEY = 'server-only';
  await read(await screen('旧版', false, 7, 31.23), 'full');
  await read(await screen('长预报', true, 14), 'full');
  assert.equal(pending.length, 0);
});

test('单源异常由另一家接管，全部失败不缓存且释放并发记录', { timeout: 3000 }, async (t) => {
  const { screen, controls, met, pending, env, store } = setup(t, qweather);
  controls.failCaiyun = true;
  const initial = await read(await screen('甲'), 'initial');
  assert.equal(initial.insights?.sources?.[0]?.id, 'qweather');
  met.open();
  await Promise.all(pending);
  env.QWEATHER_API_HOST = '';
  controls.failMet = true;
  assert.equal((await screen('失败', true, 7, 31.23)).status, 502);
  assert.equal(store.size, 1);
  controls.failCaiyun = false;
  await read(await screen('恢复', false, 7, 31.23), 'full');
  assert.equal(store.size, 2);
});

test('下拉首屏后普通续取等待新全量，不返回仍在新鲜期的旧缓存', { timeout: 3000 }, async (t) => {
  const { screen, controls, met, pending, calls } = setup(t);
  met.open();
  const previous = await read(await screen('刷新前', false), 'full');
  clearPublicApiCache();
  const slow = gate();
  controls.met = slow.wait;
  controls.temperature = 28;
  const refreshed = await screen('刷新', true, 7, 39.9, true);
  assert.equal(refreshed.headers.get('x-cache'), 'refresh');
  assert.equal((await read(refreshed, 'initial')).current.temperature, 28);
  const follow = screen('普通续取', false);
  await new Promise((resolve) => setImmediate(resolve));
  slow.open();
  const full = await read(await follow, 'full');
  assert.notEqual(full.current.temperature, previous.current.temperature);
  assert.equal(full.insights?.sources?.length, 6);
  await Promise.all(pending);
  assert.equal((await read(await screen('命中'), 'full')).current.temperature, full.current.temperature);
  assert.equal(calls.filter((url) => url.startsWith('api.caiyunapp.com/')).length, 2);
});

test('后台全量写入失败有日志，初包不落缓存，后续普通请求可恢复', { timeout: 3000 }, async (t) => {
  const { screen, met, env, pending, store } = setup(t);
  const warnings = t.mock.method(console, 'warn', (..._args: unknown[]) => {});
  t.mock.method(env.DAY24_CACHE, 'put', async () => { throw new Error('KV write failed'); }, { times: 1 });
  await read(await screen('甲'), 'initial');
  met.open();
  await Promise.all(pending);
  assert.ok(warnings.mock.calls.some((call) => call.arguments.includes('KV write failed')));
  assert.equal(store.size, 0);
  await read(await screen('重建', false), 'full');
  assert.equal(store.size, 1);
});
