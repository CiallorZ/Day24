/**
 * Day24 BFF —— 一屏一次请求。
 *
 * 职责边界（docs/02 §1）：
 *   1. 持有天气源凭据（客户端永远拿不到）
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
import { UpstreamError } from './qweather.js';
import type { Env } from './types.js';
import { buildFusedBundle } from './weather-fusion.js';
import { searchGlobalPlaces } from './geocoding.js';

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

/* ---------------- 路由 ---------------- */

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === ROUTES.health) {
      return json({ ok: true, ts: new Date().toISOString(), provider: 'multi-source' });
    }

    // 极轻的客户端鉴权：只用来挡掉扫描器，不承担安全职责（真正的安全是私钥不在客户端）
    if (env.CLIENT_KEY && req.headers.get('x-day24-client') !== env.CLIENT_KEY) {
      return fail('unauthorized', 401, 'client key required');
    }

    try {
      if (url.pathname === ROUTES.screen) {
        const q = ScreenQuery.parse(Object.fromEntries(url.searchParams));
        const key = `screen:v6:multi-source:${gridKey(q.lat, q.lon)}:${q.hours}:${q.days}:${q.units}:${q.aqiScale}:${q.tz}`;

        const cached = await env.DAY24_CACHE.get(key, 'json') as Bundle | null;
        if (cached) return json(cached, { headers: { 'x-cache': 'hit', 'cache-control': 'public, max-age=60' } });

        let flight = inflight.get(key);
        if (!flight) {
          flight = buildFusedBundle(env, q, url.searchParams.get('name') ?? '当前位置').finally(() => inflight.delete(key));
          inflight.set(key, flight);
        }
        const bundle = ScreenBundle.parse(await flight);

        await env.DAY24_CACHE.put(key, JSON.stringify(bundle), { expirationTtl: TTL_SCREEN });
        return json(bundle, { headers: { 'x-cache': 'miss', 'cache-control': 'public, max-age=60' } });
      }

      if (url.pathname === ROUTES.search) {
        const q = url.searchParams.get('q');
        if (!q) return fail('bad_request', 400, 'q is required');
        const places = await searchGlobalPlaces(q);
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
