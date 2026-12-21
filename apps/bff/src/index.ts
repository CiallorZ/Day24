/**
 * Day24 BFF —— 一屏一次请求。
 *
 * 职责边界（docs/02 §1）：
 *   1. 持有和风 JWT 私钥（客户端永远拿不到）
 *   2. 把 current + hourly + daily + air + warning 聚合成一个 ScreenBundle
 *   3. 按 0.01° 网格做边缘缓存 + 并发去重（single-flight）
 *   4. 单位换算与天气码翻译（唯一改动点）
 */
import {
  ROUTES,
  ScreenBundle,
  ScreenQuery,
  gridKey,
  type ApiError,
  type Place,
  type ScreenBundle as Bundle,
  type ScreenQuery as Query,
} from '@day24/contract';
import { sunTimes } from '@day24/core';
import { createUpstream, PATHS, UpstreamError } from './qweather.js';
import { mapAir, mapCurrent, mapDay, mapHour, mapWarning, isNightAt, type QwAir, type QwCurrent, type QwDay, type QwHour, type QwWarning } from './mappers.js';
import type { Env } from './types.js';

const ATTRIBUTION = { text: '数据 和风天气', url: 'https://www.qweather.com' };
const TTL_SCREEN = 300; // 实况 5 分钟；其余数据在 bundle 里被它兜住

/* ---------------- 小工具 ---------------- */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type,x-day24-client',
  'access-control-allow-methods': 'GET,OPTIONS',
} as const;

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS, ...(init.headers ?? {}) },
  });
}

function fail(code: ApiError['code'], status: number, message: string): Response {
  const requestId = crypto.randomUUID();
  return json({ code, message, requestId } satisfies ApiError, { status });
}

/** 同一网格的并发请求合并成一次上游调用（弱网下显著省配额） */
const inflight = new Map<string, Promise<Bundle>>();

/* ---------------- 组装 ---------------- */

async function buildBundle(env: Env, q: Query, placeName: string): Promise<Bundle> {
  const up = createUpstream(env);
  const now = new Date();
  const sun = sunTimes(now, q.lat, q.lon, q.tz);

  // air / warning 独立降级：任何一个挂了都不能拖垮整屏
  const [curR, hourlyR, dailyR, airR, warnR] = await Promise.allSettled([
    up.getJson<QwCurrent>(PATHS.current(q.lat, q.lon)),
    up.getJson<{ hours: QwHour[] }>(PATHS.hourly(q.lat, q.lon, q.hours)),
    up.getJson<{ days: QwDay[] }>(PATHS.daily(q.lat, q.lon, q.days)),
    up.getJson<QwAir>(PATHS.air(q.lat, q.lon)),
    up.getJson<{ warnings?: QwWarning[] }>(PATHS.warning(q.lat, q.lon)),
  ]);

  if (curR.status === 'rejected') throw curR.reason;

  const isNight = isNightAt(now, sun.sunrise, sun.sunset, q.tz);
  const hours = hourlyR.status === 'fulfilled' ? hourlyR.value.hours : [];
  const days = dailyR.status === 'fulfilled' ? dailyR.value.days : [];

  const bundle: Bundle = {
    place: { name: placeName, tz: q.tz, lat: q.lat, lon: q.lon },
    units: q.units,
    current: mapCurrent(curR.value, q.units, isNight),
    hours: hours.map((h) => mapHour(h, q.units, isNight)),
    days: days.map((d) => mapDay(d, q.units)),
    air: airR.status === 'fulfilled' ? mapAir(airR.value, q.aqiScale) : null,
    alerts:
      warnR.status === 'fulfilled'
        ? (warnR.value.warnings ?? []).filter((w) => w.status !== 'cancel').map(mapWarning)
        : [],
    sun: {
      sunrise: sun.sunrise,
      solarNoon: sun.solarNoon,
      sunset: sun.sunset,
      goldenHour: sun.goldenHour,
      blueHour: sun.blueHour,
      dayLengthMinutes: sun.dayLengthMinutes,
      polar: sun.polar,
    },
    updatedAt: curR.value.validTime,
    attribution: ATTRIBUTION,
  };

  return ScreenBundle.parse(bundle); // 出厂自检：不合格的响应绝不发给客户端
}

/* ---------------- 路由 ---------------- */

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === ROUTES.health) {
      return json({ ok: true, ts: new Date().toISOString(), host: env.QWEATHER_API_HOST ? 'configured' : 'missing' });
    }

    // 极轻的客户端鉴权：只用来挡掉扫描器，不承担安全职责（真正的安全是私钥不在客户端）
    if (env.CLIENT_KEY && req.headers.get('x-day24-client') !== env.CLIENT_KEY) {
      return fail('unauthorized', 401, 'client key required');
    }

    try {
      if (url.pathname === ROUTES.screen) {
        const q = ScreenQuery.parse(Object.fromEntries(url.searchParams));
        const key = `screen:${gridKey(q.lat, q.lon)}:${q.hours}:${q.days}:${q.units}:${q.aqiScale}`;

        const cached = (await env.DAY24_CACHE.get(key, 'json')) as Bundle | null;
        if (cached) return json(cached, { headers: { 'x-cache': 'hit', 'cache-control': 'public, max-age=60' } });

        let flight = inflight.get(key);
        if (!flight) {
          flight = buildBundle(env, q, url.searchParams.get('name') ?? '当前位置').finally(() => inflight.delete(key));
          inflight.set(key, flight);
        }
        const bundle = await flight;

        await env.DAY24_CACHE.put(key, JSON.stringify(bundle), { expirationTtl: TTL_SCREEN });
        return json(bundle, { headers: { 'x-cache': 'miss', 'cache-control': 'public, max-age=60' } });
      }

      if (url.pathname === ROUTES.search) {
        const q = url.searchParams.get('q');
        if (!q) return fail('bad_request', 400, 'q is required');
        const up = createUpstream(env);
        const res = await up.getJson<{ location?: Array<Record<string, string>> }>(PATHS.geo(q));
        const places: Place[] = (res.location ?? []).map((l) => ({
          id: l.id ?? `${Number(l.lon)}`,
          name: l.name ?? '',
          admin: l.adm1 ?? undefined,
          lat: Number(l.lat),
          lon: Number(l.lon),
          tz: l.tz ?? 'Asia/Shanghai',
        }));
        return json({ places }, { headers: { 'cache-control': 'public, max-age=86400' } });
      }

      return fail('bad_request', 404, `no route ${url.pathname}`);
    } catch (err) {
      if (err instanceof UpstreamError) {
        console.error('upstream', err.status, err.path, err.body.slice(0, 300));
        return fail('upstream_unavailable', 502, 'upstream failed');
      }
      if (err instanceof Error && err.name === 'ZodError') return fail('bad_request', 400, err.message);
      console.error('internal', err);
      return fail('internal', 500, 'internal error');
    }
  },
};
