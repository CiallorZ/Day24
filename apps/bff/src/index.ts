/**
 * Day24 BFF —— 一屏一次请求，并为远程降雨/预警推送提供订阅与定时扫描。
 *
 * 职责边界（docs/02 §1）：
 *   1. 持有天气源与推送凭据（客户端永远拿不到）
 *   2. 把 current + hourly + daily + air + warning 聚合成一个 ScreenBundle
 *   3. 按 0.01° 网格做边缘缓存 + 并发去重（single-flight）
 *   4. 单位换算与天气码翻译（唯一改动点）
 */
import { ROUTES, ScreenQuery, type ApiError } from '@day24/contract';
import { UpstreamError } from './qweather.js';
import type { Env } from './types.js';
import { searchGlobalPlaces } from './geocoding.js';
import { getScreenBundle } from './screen-cache.js';
import { runPushSweep, subscribePush, unsubscribePush } from './push.js';

/* ---------------- 小工具 ---------------- */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type,x-day24-client,authorization',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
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

function sameSecret(offered: string, expected: string): boolean {
  if (offered.length !== expected.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) {
    diff |= offered.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return diff === 0;
}

async function handlePushRun(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return fail('bad_request', 405, 'method not allowed');
  if (!env.PUSH_ADMIN_KEY) return fail('unauthorized', 403, 'push admin is not configured');
  const header = req.headers.get('authorization') ?? '';
  const offered = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!offered || !sameSecret(offered, env.PUSH_ADMIN_KEY)) {
    return fail('unauthorized', 401, 'push admin key required');
  }
  const summary = await runPushSweep(env);
  return json(summary, { headers: { 'cache-control': 'no-store' } });
}

/* ---------------- 路由 ---------------- */

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === ROUTES.health) {
      return json({ ok: true, ts: new Date().toISOString(), provider: 'multi-source' });
    }

    try {
      if (url.pathname === ROUTES.pushRun) return await handlePushRun(req, env);

      // 极轻的客户端鉴权：只用来挡掉扫描器，不承担安全职责（真正的安全是私钥不在客户端）
      if (env.CLIENT_KEY && req.headers.get('x-day24-client') !== env.CLIENT_KEY) {
        return fail('unauthorized', 401, 'client key required');
      }

      if (url.pathname === ROUTES.screen) {
        const query = ScreenQuery.parse(Object.fromEntries(url.searchParams));
        const fresh = req.headers.get('x-day24-refresh') === '1';
        const { bundle, cache } = await getScreenBundle(env, query, url.searchParams.get('name') ?? '当前位置', { fresh });
        return json(bundle, { headers: { 'x-cache': cache, 'cache-control': fresh ? 'no-store' : 'public, max-age=60' } });
      }

      if (url.pathname === ROUTES.search) {
        const q = url.searchParams.get('q');
        if (!q) return fail('bad_request', 400, 'q is required');
        const places = await searchGlobalPlaces(q);
        return json({ places }, { headers: { 'cache-control': 'public, max-age=86400' } });
      }

      if (url.pathname === ROUTES.pushSubscribe || url.pathname === ROUTES.pushUnsubscribe) {
        if (req.method !== 'POST') return fail('bad_request', 405, 'method not allowed');
        let body: unknown;
        try {
          body = await req.json();
        } catch {
          return fail('bad_request', 400, 'invalid json');
        }
        const result = url.pathname === ROUTES.pushSubscribe
          ? await subscribePush(env, body)
          : await unsubscribePush(env, body);
        return json(result, { headers: { 'cache-control': 'no-store' } });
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

  async scheduled(
    controller: { scheduledTime?: number },
    env: Env,
    ctx: { waitUntil(promise: Promise<unknown>): void },
  ): Promise<void> {
    const now = new Date(typeof controller?.scheduledTime === 'number' ? controller.scheduledTime : Date.now());
    const task = runPushSweep(env, now)
      .then((summary) => console.log('push sweep', JSON.stringify(summary)))
      .catch((error) => console.error('push sweep failed', error instanceof Error ? error.message : 'unknown'));
    ctx.waitUntil(task);
  },
};
