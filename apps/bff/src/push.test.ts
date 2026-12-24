import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ROUTES, ScreenBundle, ScreenQuery, type Alert } from '@day24/contract';
import worker from './index.js';
import { hashPushToken, runPushSweep, subscribePush, unsubscribePush } from './push.js';
import { screenCacheKey } from './screen-cache.js';
import type { Env, KVNamespace } from './types.js';
import { resetUpaAuthCache, upaSign } from './upa-push.js';

type StoredEntry = { value: string; expirationTtl?: number };

class MemoryKV {
  readonly store = new Map<string, StoredEntry>();
  readonly gets = new Map<string, number>();
  readonly failGets = new Set<string>();
  puts = 0;

  async get(key: string, type?: 'json'): Promise<string | unknown | null> {
    this.gets.set(key, (this.gets.get(key) ?? 0) + 1);
    if (this.failGets.has(key)) throw new Error('kv unavailable');
    const entry = this.store.get(key);
    if (!entry) return null;
    return type === 'json' ? JSON.parse(entry.value) : entry.value;
  }

  async put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> {
    this.puts += 1;
    this.store.set(key, { value, expirationTtl: opts?.expirationTtl });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async list(options?: { prefix?: string; limit?: number }) {
    const prefix = options?.prefix ?? '';
    return {
      keys: [...this.store.keys()].filter((key) => key.startsWith(prefix)).sort().map((name) => ({ name })),
      list_complete: true,
    };
  }
}

function makeEnv(extra: Partial<Env> = {}): { env: Env; kv: MemoryKV } {
  const kv = new MemoryKV();
  const env = {
    DAY24_CACHE: kv as unknown as KVNamespace,
    QWEATHER_API_HOST: '',
    QWEATHER_PROJECT_ID: '',
    QWEATHER_KEY_ID: '',
    QWEATHER_PRIVATE_KEY_PEM: '',
    ...extra,
  } satisfies Env;
  return { env, kv };
}

const baseBundle = ScreenBundle.parse({
  place: { name: '北京', tz: 'Asia/Shanghai', lat: 39.9, lon: 116.41 },
  units: 'metric',
  current: {
    observedAt: '2026-12-23T02:00:00.000Z',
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
  alerts: [],
  sun: {
    sunrise: '07:30',
    solarNoon: '12:10',
    sunset: '16:50',
    goldenHour: '16:00',
    blueHour: '17:10',
    dayLengthMinutes: 560,
    polar: 'none',
  },
  updatedAt: '2026-12-23T02:00:00.000Z',
  attribution: { text: '测试数据', url: 'https://example.com' },
});

function bundleWith(input: { alerts?: Alert[]; precipitation?: number[] }): ScreenBundle {
  return ScreenBundle.parse({
    ...baseBundle,
    alerts: input.alerts ?? [],
    insights: {
      lifeIndices: [],
      airTrend: [],
      minutely: { precipitation: input.precipitation ?? Array(120).fill(0), probability: [], accumulation: [] },
      coverage: {
        hourlyCount: 0,
        dailyCount: 0,
        minutelyAvailable: true,
        alertsAvailable: true,
      },
    },
  });
}

const cachedQuery = ScreenQuery.parse({
  lat: 39.9,
  lon: 116.41,
  tz: 'Asia/Shanghai',
  hours: 48,
  days: 7,
  units: 'metric',
  aqiScale: 'cn',
  lang: 'zh',
});

function cacheBundle(kv: MemoryKV, bundle: ScreenBundle): void {
  kv.store.set(screenCacheKey(cachedQuery), { value: JSON.stringify(bundle), expirationTtl: 300 });
}

const validSubscription = {
  token: 'ExponentPushToken[test-token-1234567890]',
  platform: 'android',
  place: { id: 'beijing', name: '北京', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' },
  preferences: { rain: true, alerts: true },
};

function forecast(startIndex: number, duration = 25): number[] {
  return Array.from({ length: 120 }, (_, index) => index >= startIndex && index < startIndex + duration ? 0.5 : 0);
}

type FetchCall = { url: string; body: unknown; headers: Record<string, string> };

function mockFetch(handler: (url: string, body: unknown) => Response): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
    calls.push({ url, body, headers });
    return handler(url, body);
  }) as typeof fetch;
  return calls;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('Worker 推送订阅按令牌哈希存储，坐标取整至 2 位并保留创建时间', async () => {
  const { env, kv } = makeEnv();
  const first = await subscribePush(env, validSubscription, new Date('2026-12-23T01:00:00.000Z'));
  assert.deepEqual(first, { ok: true, subscribed: true });

  const hash = await hashPushToken(validSubscription.token);
  const key = `push:sub:${hash}`;
  assert.ok(!key.includes(validSubscription.token));
  const stored = JSON.parse(kv.store.get(key)!.value);
  assert.equal(stored.token, validSubscription.token);
  assert.equal(stored.place.lat, 39.9);
  assert.equal(stored.place.lon, 116.41);
  assert.equal(stored.createdAt, '2026-12-23T01:00:00.000Z');
  assert.equal(kv.store.get(key)!.expirationTtl, 180 * 24 * 60 * 60);

  await subscribePush(env, { ...validSubscription, preferences: { rain: true, alerts: false } }, new Date('2026-12-23T02:00:00.000Z'));
  const updated = JSON.parse(kv.store.get(key)!.value);
  assert.equal(updated.createdAt, '2026-12-23T01:00:00.000Z');
  assert.equal(updated.updatedAt, '2026-12-23T02:00:00.000Z');
  assert.deepEqual(updated.preferences, { rain: true, alerts: false });

  const disabled = await subscribePush(env, { ...validSubscription, preferences: { rain: false, alerts: false } });
  assert.deepEqual(disabled, { ok: true, subscribed: false });
  assert.equal(kv.store.has(key), false);

  await subscribePush(env, validSubscription);
  kv.store.set(`push:state:${hash}`, { value: '{}' });
  const removed = await unsubscribePush(env, { token: validSubscription.token });
  assert.deepEqual(removed, { ok: true, subscribed: false });
  assert.equal(kv.store.has(key), false);
  assert.equal(kv.store.has(`push:state:${hash}`), false);
});

test('Worker 订阅、退订路由校验方法、JSON、令牌与客户端密钥', async () => {
  const { env, kv } = makeEnv({ CLIENT_KEY: 'client-secret' });
  const url = `https://bff.test${ROUTES.pushSubscribe}`;
  const payload = JSON.stringify(validSubscription);

  const unauthorized = await worker.fetch(new Request(url, { method: 'POST', body: payload }), env);
  assert.equal(unauthorized.status, 401);

  const ok = await worker.fetch(new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-day24-client': 'client-secret' },
    body: payload,
  }), env);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true, subscribed: true });
  assert.equal(kv.store.size, 1);

  const badToken = await worker.fetch(new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-day24-client': 'client-secret' },
    body: JSON.stringify({ ...validSubscription, token: 'not-a-token' }),
  }), env);
  assert.equal(badToken.status, 400);

  const badJson = await worker.fetch(new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-day24-client': 'client-secret' },
    body: '{',
  }), env);
  assert.equal(badJson.status, 400);

  const wrongMethod = await worker.fetch(new Request(url, {
    method: 'GET',
    headers: { 'x-day24-client': 'client-secret' },
  }), env);
  assert.equal(wrongMethod.status, 405);

  const unsub = await worker.fetch(new Request(`https://bff.test${ROUTES.pushUnsubscribe}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-day24-client': 'client-secret' },
    body: JSON.stringify({ token: validSubscription.token }),
  }), env);
  assert.equal(unsub.status, 200);
  assert.equal(kv.store.size, 0);

  const preflight = await worker.fetch(new Request(url, { method: 'OPTIONS' }), env);
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get('access-control-allow-methods') ?? '', /POST/);
});

test('定时扫描复用屏幕缓存发送降雨提醒，写入状态并在重复扫描时静默', async () => {
  const { env, kv } = makeEnv();
  const now = new Date('2026-12-23T10:00:00+08:00');
  await subscribePush(env, validSubscription, now);
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  const calls = mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-1' }] }));

  const first = await runPushSweep(env, now);
  assert.deepEqual(first, { scanned: 1, sent: 1, removed: 0, failed: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, 'https://exp.host/--/api/v2/push/send');
  const payload = calls[0]!.body as Array<Record<string, unknown>>;
  assert.equal(payload.length, 1);
  assert.equal(payload[0]!.to, validSubscription.token);
  assert.equal(payload[0]!.title, '5 分钟后开始下雨');
  assert.match(String(payload[0]!.body), /带把伞再出门/);
  assert.equal(payload[0]!.channelId, 'day24_rain');
  assert.equal(payload[0]!.priority, 'default');
  assert.equal(payload[0]!.ttl, 900);
  assert.equal(payload[0]!.sound, undefined);
  assert.deepEqual(payload[0]!.data, {
    kind: 'rain_start',
    url: 'day24://hourly',
    placeId: 'beijing',
  });
  assert.equal(calls[0]!.headers.authorization, undefined);

  const hash = await hashPushToken(validSubscription.token);
  const stateEntry = kv.store.get(`push:state:${hash}`)!;
  assert.equal(stateEntry.expirationTtl, 30 * 24 * 60 * 60);
  const state = JSON.parse(stateEntry.value);
  assert.equal(state.sentToday, 1);
  assert.deepEqual(state.pendingTickets, { 'ticket-1': now.getTime() });

  const putsAfterFirst = kv.puts;
  const second = await runPushSweep(env, new Date(now.getTime() + 30_000));
  assert.equal(second.sent, 0);
  assert.equal(calls.length, 1);
  assert.equal(kv.puts, putsAfterFirst);
});

test('同一轮扫描中同一网格只读取一次屏幕缓存', async () => {
  const { env, kv } = makeEnv();
  const now = new Date('2026-12-23T10:00:00+08:00');
  const secondToken = validSubscription.token.replace(/\]$/, 'b]');
  await subscribePush(env, validSubscription, now);
  await subscribePush(env, { ...validSubscription, token: secondToken }, now);
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  let ticket = 0;
  const calls = mockFetch((_url, body) => {
    const count = Array.isArray(body) ? body.length : 1;
    return jsonResponse({ data: Array.from({ length: count }, () => ({ status: 'ok', id: `ticket-${ticket++}` })) });
  });

  const screenKey = screenCacheKey(cachedQuery);
  const before = kv.gets.get(screenKey) ?? 0;
  const summary = await runPushSweep(env, now);
  assert.deepEqual(summary, { scanned: 2, sent: 2, removed: 0, failed: 0 });
  assert.equal(calls.length, 2);
  assert.equal(kv.gets.get(screenKey), before + 1);
});

test('回执返回 DeviceNotRegistered 时清理订阅与状态', async () => {
  const { env, kv } = makeEnv();
  const now = new Date('2026-12-23T10:00:00+08:00');
  await subscribePush(env, validSubscription, now);
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-1' }] }));
  await runPushSweep(env, now);

  const calls = mockFetch(() => jsonResponse({
    data: { 'ticket-1': { status: 'error', details: { error: 'DeviceNotRegistered' } } },
  }));
  const summary = await runPushSweep(env, new Date(now.getTime() + 2 * 60_000));
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.url, 'https://exp.host/--/api/v2/push/getReceipts');
  assert.deepEqual(calls[0]!.body, { ids: ['ticket-1'] });
  assert.equal(summary.removed, 1);
  assert.equal(kv.store.size, 1); // 仅剩天气缓存
  assert.ok(![...kv.store.keys()].some((key) => key.startsWith('push:')));
});

test('预警即时返回无效令牌时移除订阅，并用高优先级与 Bearer 令牌发送', async () => {
  const { env, kv } = makeEnv({ EXPO_PUSH_ACCESS_TOKEN: 'expo-access-token' });
  const now = new Date('2026-12-23T10:00:00+08:00');
  await subscribePush(env, validSubscription, now);
  cacheBundle(kv, bundleWith({
    alerts: [{
      id: 'alarm-1',
      title: '暴雨橙色预警',
      level: 'orange',
      type: '暴雨',
      issuedAt: '2026-12-23T01:00:00.000Z',
      expiresAt: '2026-12-23T12:00:00.000Z',
      source: '北京市气象台',
      description: '强降水。',
    }],
  }));
  const calls = mockFetch(() => jsonResponse({
    data: [{ status: 'error', message: 'not registered', details: { error: 'DeviceNotRegistered' } }],
  }));

  const summary = await runPushSweep(env, now);
  assert.equal(summary.sent, 0);
  assert.equal(summary.removed, 1);
  const payload = (calls[0]!.body as Array<Record<string, unknown>>)[0]!;
  assert.equal(payload.channelId, 'day24_alerts');
  assert.equal(payload.priority, 'high');
  assert.equal(payload.sound, 'default');
  assert.equal(payload.ttl, 3600);
  assert.equal(calls[0]!.headers.authorization, 'Bearer expo-access-token');
  assert.ok(![...kv.store.keys()].some((key) => key.startsWith('push:')));
});

test('定时扫描无法取到天气时保留订阅且不写状态', async () => {
  const { env, kv } = makeEnv();
  await subscribePush(env, validSubscription);
  globalThis.fetch = (async () => { throw new Error('network down'); }) as typeof fetch;
  const summary = await runPushSweep(env, new Date('2026-12-23T10:00:00+08:00'));
  assert.equal(summary.failed, 1);
  assert.equal(summary.sent, 0);
  const hash = await hashPushToken(validSubscription.token);
  assert.equal(kv.store.has(`push:sub:${hash}`), true);
  assert.equal(kv.store.has(`push:state:${hash}`), false);
});

test('Expo 发送接口暂时失败时不写状态，下一轮扫描可以重试', async () => {
  const { env, kv } = makeEnv();
  const now = new Date('2026-12-23T10:00:00+08:00');
  await subscribePush(env, validSubscription, now);
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  mockFetch(() => jsonResponse({ message: 'temporarily unavailable' }, 503));

  const failed = await runPushSweep(env, now);
  assert.deepEqual(failed, { scanned: 1, sent: 0, removed: 0, failed: 1 });
  const hash = await hashPushToken(validSubscription.token);
  assert.equal(kv.store.has(`push:sub:${hash}`), true);
  assert.equal(kv.store.has(`push:state:${hash}`), false);

  mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-retry' }] }));
  const retried = await runPushSweep(env, new Date(now.getTime() + 30_000));
  assert.deepEqual(retried, { scanned: 1, sent: 1, removed: 0, failed: 0 });
  assert.equal(JSON.parse(kv.store.get(`push:state:${hash}`)!.value).sentToday, 1);
});

test('KV 读取故障时保留订阅与状态，不误删也不重复发送', async () => {
  const { env, kv } = makeEnv();
  const now = new Date('2026-12-23T10:00:00+08:00');
  await subscribePush(env, validSubscription, now);
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-1' }] }));

  await runPushSweep(env, now);
  const hash = await hashPushToken(validSubscription.token);
  const subKey = `push:sub:${hash}`;
  const stateKey = `push:state:${hash}`;
  const stateBefore = kv.store.get(stateKey)!.value;
  const putsBefore = kv.puts;

  kv.failGets.add(subKey);
  const failedSubscription = await runPushSweep(env, new Date(now.getTime() + 30_000));
  assert.deepEqual(failedSubscription, { scanned: 1, sent: 0, removed: 0, failed: 1 });
  assert.equal(kv.store.has(subKey), true);
  assert.equal(kv.puts, putsBefore);

  kv.failGets.delete(subKey);
  kv.failGets.add(stateKey);
  const failedState = await runPushSweep(env, new Date(now.getTime() + 60_000));
  assert.deepEqual(failedState, { scanned: 1, sent: 0, removed: 0, failed: 1 });
  assert.equal(kv.store.get(stateKey)!.value, stateBefore);
  assert.equal(kv.puts, putsBefore);
});

test('推送管理接口需要独立密钥，未配置时明确拒绝', async () => {
  const { env } = makeEnv();
  const url = `https://bff.test${ROUTES.pushRun}`;
  const disabled = await worker.fetch(new Request(url, { method: 'POST' }), env);
  assert.equal(disabled.status, 403);

  const secure = makeEnv({ PUSH_ADMIN_KEY: 'admin-secret' });
  const wrong = await worker.fetch(new Request(url, {
    method: 'POST',
    headers: { authorization: 'Bearer wrong' },
  }), secure.env);
  assert.equal(wrong.status, 401);

  const ok = await worker.fetch(new Request(url, {
    method: 'POST',
    headers: { authorization: 'Bearer admin-secret' },
  }), secure.env);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { scanned: 0, sent: 0, removed: 0, failed: 0 });
});

test('统一推送签名是 appKey、毫秒时间戳和 masterSecret 的 SHA-256', async () => {
  const sign = await upaSign('app-key', '1700000000000', 'master-secret');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('app-key1700000000000master-secret'));
  assert.equal(sign, [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
});

test('统一推送联盟按个推 REST 下发，不把 CID 交给 Expo', async () => {
  resetUpaAuthCache();
  const cid = 'cid1234567890abcd';
  const { env, kv } = makeEnv({ UPA_APP_ID: 'app', UPA_APP_KEY: 'app-key', UPA_MASTER_SECRET: 'master-secret', UPA_BASE_URL: 'https://upa.test/v2/app' });
  const now = new Date('2026-12-23T10:00:00+08:00');
  await subscribePush(env, { ...validSubscription, token: cid, channel: 'upa' }, now);
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  const calls = mockFetch((url) => {
    if (url.endsWith('/auth')) return jsonResponse({ code: 0, data: { token: 'upa-token', expire_time: String(Date.now() + 3_600_000) } });
    return jsonResponse({ code: 0, data: { task1: { [cid]: 'successed_offline' } } });
  });

  const summary = await runPushSweep(env, now);
  assert.deepEqual(summary, { scanned: 1, sent: 1, removed: 0, failed: 0 });
  assert.equal(calls.some((call) => call.url.includes('exp.host')), false);
  assert.equal(calls[0]!.url, 'https://upa.test/v2/app/auth');
  assert.equal(calls[1]!.url, 'https://upa.test/v2/app/push/single/cid');
  assert.equal(calls[1]!.headers.token, 'upa-token');
  const body = calls[1]!.body as { audience: { cid: string[] }; push_channel: { android: { ups: { notification: { click_type: string; payload: string } } } } };
  assert.deepEqual(body.audience.cid, [cid]);
  assert.equal(body.push_channel.android.ups.notification.click_type, 'payload');
  assert.match(body.push_channel.android.ups.notification.payload, /day24:\/\/hourly/);
  const hash = await hashPushToken(cid);
  assert.equal(JSON.parse(kv.store.get(`push:state:${hash}`)!.value).pendingTickets, undefined);
});

test('统一推送未配置或 CID 无效时不回退到 Expo', async () => {
  resetUpaAuthCache();
  const cid = 'cid1234567890abcd';
  const now = new Date('2026-12-23T10:00:00+08:00');
  const missing = makeEnv();
  await subscribePush(missing.env, { ...validSubscription, token: cid, channel: 'upa' }, now);
  cacheBundle(missing.kv, bundleWith({ precipitation: forecast(5, 25) }));
  const expoCalls = mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-1' }] }));
  const failed = await runPushSweep(missing.env, now);
  assert.equal(failed.failed, 1);
  assert.equal(failed.sent, 0);
  assert.equal(expoCalls.length, 0);
  const hash = await hashPushToken(cid);
  assert.equal(missing.kv.store.has(`push:sub:${hash}`), true);
  assert.equal(missing.kv.store.has(`push:state:${hash}`), false);

  const invalid = makeEnv({ UPA_APP_ID: 'app', UPA_APP_KEY: 'app-key', UPA_MASTER_SECRET: 'master-secret', UPA_BASE_URL: 'https://upa.test/v2/app' });
  await subscribePush(invalid.env, { ...validSubscription, token: cid, channel: 'upa' }, now);
  cacheBundle(invalid.kv, bundleWith({ precipitation: forecast(5, 25) }));
  mockFetch((url) => url.endsWith('/auth')
    ? jsonResponse({ code: 0, data: { token: 'upa-token', expire_time: String(Date.now() + 3_600_000) } })
    : jsonResponse({ code: 0, data: { task1: { [cid]: 'target user is invalid' } } }));
  const removed = await runPushSweep(invalid.env, now);
  assert.equal(removed.removed, 1);
  assert.equal(removed.sent, 0);
  assert.equal(invalid.kv.store.has(`push:sub:${hash}`), false);
});
