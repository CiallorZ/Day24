import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ROUTES, ScreenBundle, ScreenQuery, type Alert } from '@day24/contract';
import worker from './index.js';
import { hashPushToken, runPushSweep, subscribePush, unsubscribePush } from './push.js';
import type { ScanLock } from './push-lock.js';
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

  async list(options?: { prefix?: string; limit?: number; cursor?: string }) {
    const prefix = options?.prefix ?? '';
    const limit = options?.limit ?? 1000;
    const all = [...this.store.keys()].filter((key) => key.startsWith(prefix)).sort();
    const start = options?.cursor ? Number(options.cursor) : 0;
    const slice = all.slice(start, start + limit);
    const next = start + slice.length;
    const list_complete = next >= all.length;
    return {
      keys: slice.map((name) => ({ name })),
      list_complete,
      ...(list_complete ? {} : { cursor: String(next) }),
    };
  }
}

const sweepSummary = (partial: Partial<{ scanned: number; sent: number; skipped: number; removed: number; failed: number; deadLetterCount: number }> = {}) => ({
  scanned: 0, sent: 0, skipped: 0, removed: 0, failed: 0, deadLetterCount: 0, ...partial,
});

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
  assert.deepEqual(first, sweepSummary({ scanned: 1, sent: 1 }));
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

  const stateAfterFirst = kv.store.get(`push:state:${hash}`)!.value;
  const second = await runPushSweep(env, new Date(now.getTime() + 30_000));
  assert.equal(second.sent, 0);
  assert.equal(second.skipped, 1);
  assert.equal(calls.length, 1);
  assert.equal(kv.store.get(`push:state:${hash}`)!.value, stateAfterFirst);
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
  assert.deepEqual(summary, sweepSummary({ scanned: 2, sent: 2 }));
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
  assert.equal(summary.deadLetterCount, 1);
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
  assert.equal(summary.deadLetterCount, 1);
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
  assert.deepEqual(failed, sweepSummary({ scanned: 1, failed: 1 }));
  const hash = await hashPushToken(validSubscription.token);
  assert.equal(kv.store.has(`push:sub:${hash}`), true);
  assert.equal(kv.store.has(`push:state:${hash}`), false);

  mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-retry' }] }));
  const retried = await runPushSweep(env, new Date(now.getTime() + 30_000));
  assert.deepEqual(retried, sweepSummary({ scanned: 1, sent: 1 }));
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
  const subBefore = kv.store.get(subKey)!.value;

  kv.failGets.add(subKey);
  const failedSubscription = await runPushSweep(env, new Date(now.getTime() + 30_000));
  assert.deepEqual(failedSubscription, sweepSummary({ scanned: 1, failed: 1 }));
  assert.equal(kv.store.has(subKey), true);
  assert.equal(kv.store.get(subKey)!.value, subBefore);
  assert.equal(kv.store.get(stateKey)!.value, stateBefore);

  kv.failGets.delete(subKey);
  kv.failGets.add(stateKey);
  const failedState = await runPushSweep(env, new Date(now.getTime() + 60_000));
  assert.deepEqual(failedState, sweepSummary({ scanned: 1, failed: 1 }));
  assert.equal(kv.store.get(stateKey)!.value, stateBefore);
  assert.equal(kv.store.get(subKey)!.value, subBefore);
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
  assert.deepEqual(await ok.json(), sweepSummary());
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
  assert.deepEqual(summary, sweepSummary({ scanned: 1, sent: 1 }));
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
  assert.equal(removed.deadLetterCount, 1);
  assert.equal(removed.sent, 0);
  assert.equal(invalid.kv.store.has(`push:sub:${hash}`), false);
});

test('PUSH_AUTH_REQUIRED=1 时未带密钥的订阅被拒绝，本地未配置时仍开放', async () => {
  const open = makeEnv();
  const openRes = await worker.fetch(new Request(`https://bff.test${ROUTES.pushSubscribe}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(validSubscription),
  }), open.env);
  assert.equal(openRes.status, 200);

  const locked = makeEnv({ PUSH_AUTH_REQUIRED: '1', PUSH_SIGNING_SECRET: 'push-secret' });
  const denied = await worker.fetch(new Request(`https://bff.test${ROUTES.pushSubscribe}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(validSubscription),
  }), locked.env);
  assert.equal(denied.status, 401);

  const accepted = await worker.fetch(new Request(`https://bff.test${ROUTES.pushSubscribe}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-day24-client': 'push-secret' },
    body: JSON.stringify(validSubscription),
  }), locked.env);
  assert.equal(accepted.status, 200);
});

test('KV 键不含原始 Expo 令牌；配置加密密钥后值里也看不到明文，且能解密回原令牌', async () => {
  const { env, kv } = makeEnv({ PUSH_TOKEN_ENCRYPTION_KEY: 'unit-test-push-encryption-secret' });
  await subscribePush(env, validSubscription);
  const keys = [...kv.store.keys()];
  assert.equal(keys.some((key) => key.includes(validSubscription.token)), false);
  assert.equal(keys.some((key) => key.startsWith('push:sub:')), true);
  const stored = [...kv.store.values()].map((entry) => entry.value).join('\n');
  assert.equal(stored.includes(validSubscription.token), false);
  assert.match(stored, /enc:v1:/);

  const now = new Date('2026-12-23T10:00:00+08:00');
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  const calls = mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-enc' }] }));
  const summary = await runPushSweep(env, now);
  assert.equal(summary.sent, 1);
  const payload = calls[0]!.body as Array<Record<string, unknown>>;
  assert.equal(payload[0]!.to, validSubscription.token);
});

test('加密令牌被篡改时拒绝发送并计入死信，不回退明文', async () => {
  const { env, kv } = makeEnv({ PUSH_TOKEN_ENCRYPTION_KEY: 'unit-test-push-encryption-secret' });
  await subscribePush(env, validSubscription);
  const hash = await hashPushToken(validSubscription.token);
  const key = `push:sub:${hash}`;
  const stored = JSON.parse(kv.store.get(key)!.value) as { tokenEnc: string };
  stored.tokenEnc = `${stored.tokenEnc.slice(0, -2)}aa`;
  kv.store.set(key, { value: JSON.stringify(stored) });
  const calls = mockFetch(() => jsonResponse({ data: [{ status: 'ok', id: 'ticket-x' }] }));
  const summary = await runPushSweep(env, new Date('2026-12-23T10:00:00+08:00'));
  assert.equal(calls.length, 0);
  assert.equal(summary.deadLetterCount, 1);
  assert.equal(kv.store.has(key), false);
});

test('扫描完整翻页 12000 条订阅，不会在单页上限处截断', async () => {
  const { env, kv } = makeEnv();
  for (let index = 0; index < 12_000; index += 1) {
    kv.store.set(`push:sub:${index.toString(16).padStart(64, '0')}`, { value: JSON.stringify({ invalid: true }) });
  }
  const summary = await runPushSweep(env, new Date('2026-12-23T10:00:00+08:00'));
  assert.equal(summary.scanned, 12_000);
  assert.equal(summary.removed, 12_000);
});

test('扫描锁占用时重叠运行会跳过，扫描抛错后仍释放锁', async () => {
  const { env, kv } = makeEnv();
  kv.store.set('push:lock:scan', { value: JSON.stringify({ owner: 'holder', expiresAt: Date.now() + 60_000 }) });
  const skipped = await runPushSweep(env);
  assert.equal(skipped.skipped, 1);
  assert.equal(skipped.scanned, 0);

  kv.store.delete('push:lock:scan');
  const originalList = kv.list.bind(kv);
  kv.list = async () => { throw new Error('list failed'); };
  await assert.rejects(() => runPushSweep(env), /list failed/);
  kv.list = originalList;
  assert.equal(kv.store.has('push:lock:scan'), false);
  const recovered = await runPushSweep(env);
  assert.equal(recovered.scanned, 0);
  assert.equal(recovered.skipped, 0);
});

test('扫描等待 KV 时会续租，续租失败则停止扫描并释放所有权', async () => {
  const success = makeEnv();
  const originalSuccessList = success.kv.list.bind(success.kv);
  let signalRenewed!: () => void;
  const renewed = new Promise<void>((resolve) => { signalRenewed = resolve; });
  success.kv.list = async (options) => {
    await renewed;
    return originalSuccessList(options);
  };
  const released: string[] = [];
  const healthyLock: ScanLock = {
    renewAfterMs: 1,
    async acquire() { return { owner: 'healthy-owner' }; },
    async renew(owner) {
      assert.equal(owner, 'healthy-owner');
      signalRenewed();
      return true;
    },
    async release(owner) { released.push(owner); },
  };
  const summary = await runPushSweep(success.env, new Date(), healthyLock);
  assert.equal(summary.scanned, 0);
  assert.deepEqual(released, ['healthy-owner']);

  const lost = makeEnv();
  lost.kv.store.set('push:sub:pending', { value: '{}' });
  const originalLostList = lost.kv.list.bind(lost.kv);
  let signalLost!: () => void;
  const lostChecked = new Promise<void>((resolve) => { signalLost = resolve; });
  lost.kv.list = async (options) => {
    await lostChecked;
    return originalLostList(options);
  };
  const lostLock: ScanLock = {
    renewAfterMs: 1,
    async acquire() { return { owner: 'lost-owner' }; },
    async renew() {
      signalLost();
      return false;
    },
    async release(owner) { released.push(owner); },
  };
  await assert.rejects(() => runPushSweep(lost.env, new Date(), lostLock), /push scan lock lost/);
  assert.deepEqual(released, ['healthy-owner', 'lost-owner']);
  assert.ok(lost.kv.store.has('push:sub:pending'));
});

test('空扫描等待翻页时续租抛错也要报告锁丢失并释放', async () => {
  const { env, kv } = makeEnv();
  let signal!: () => void;
  const attempted = new Promise<void>((resolve) => { signal = resolve; });
  const list = kv.list.bind(kv);
  kv.list = async (options) => {
    await attempted;
    return list(options);
  };
  const released: string[] = [];
  await assert.rejects(runPushSweep(env, new Date(), {
    renewAfterMs: 1,
    async acquire() { return { owner: 'empty-owner' }; },
    async renew() { signal(); throw new Error('renew unavailable'); },
    async release(owner) { released.push(owner); },
  }), /push scan lock lost/);
  assert.deepEqual(released, ['empty-owner']);
});

test('推送发送超时记为失败并继续处理后续订阅', async () => {
  const { env, kv } = makeEnv();
  const now = new Date('2026-12-23T10:00:00+08:00');
  const secondToken = validSubscription.token.replace(/\]$/, 'b]');
  await subscribePush(env, validSubscription, now);
  await subscribePush(env, { ...validSubscription, token: secondToken }, now);
  cacheBundle(kv, bundleWith({ precipitation: forecast(5, 25) }));
  const timedOut = new Set<string>();
  globalThis.fetch = (async (_input, init) => {
    assert.equal(init?.signal instanceof AbortSignal, true);
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) as Array<{ to?: string }> : [];
    const token = body[0]?.to ?? '';
    if (token === validSubscription.token && !timedOut.has(token)) {
      timedOut.add(token);
      const error = new Error('aborted');
      error.name = 'TimeoutError';
      throw error;
    }
    return jsonResponse({ data: [{ status: 'ok', id: `ticket-${token.slice(-2)}` }] });
  }) as typeof fetch;
  const summary = await runPushSweep(env, now);
  assert.equal(summary.scanned, 2);
  assert.equal(summary.failed, 1);
  assert.equal(summary.sent, 1);
});
