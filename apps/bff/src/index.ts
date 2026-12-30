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
import { resolveCoordinateTimezone, searchGlobalPlaces } from './geocoding.js';
import { getScreenBundle } from './screen-cache.js';
import { runPushSweep, subscribePush, unsubscribePush } from './push.js';
import { clientKeyAccepted, sameSecret } from './auth.js';
import { pushSubscribeAccepted } from './push-auth.js';
import { allowRefresh, requestIp } from './refresh-limit.js';
import { compactScreenBundle, findAlert } from './alert-payload.js';

export { PushScanLock } from './push-lock.js';

/* ---------------- 小工具 ---------------- */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type,x-day24-client,x-day24-refresh,x-day24-progressive,authorization',
  'access-control-expose-headers': 'x-cache,x-day24-stage',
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

async function handlePushRun(req: Request, env: Env): Promise<Response> {
  if (req.method !== 'POST') return fail('bad_request', 405, 'method not allowed');
  if (!env.PUSH_ADMIN_KEY) return fail('unauthorized', 403, 'push admin is not configured');
  const header = req.headers.get('authorization') ?? '';
  const offered = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!offered || !(await sameSecret(offered, env.PUSH_ADMIN_KEY))) {
    return fail('unauthorized', 401, 'push admin key required');
  }
  const summary = await runPushSweep(env);
  return json(summary, { headers: { 'cache-control': 'no-store' } });
}

async function resolveFresh(req: Request, env: Env, query: ScreenQuery): Promise<boolean> {
  if (req.headers.get('x-day24-refresh') !== '1') return false;
  // CLIENT_KEY 未配置时，已安装的 v1.2.0 仍可下拉刷新，但按 IP+网格限流。
  // CLIENT_KEY 配置后，全局客户端校验已经挡住无密钥请求；这里再限一次，避免密钥泄漏后刷穿上游。
  return allowRefresh(env, requestIp(req), query);
}

/* ---------------- 路由 ---------------- */

export default {
  async fetch(req: Request, env: Env, ctx?: { waitUntil(promise: Promise<unknown>): void }): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === ROUTES.health) {
      return json({ ok: true, ts: new Date().toISOString(), provider: 'multi-source' });
    }

    try {
      if (url.pathname === ROUTES.pushRun) return await handlePushRun(req, env);

      // 极轻的客户端鉴权：只用来挡掉扫描器。生产尚未配置 CLIENT_KEY 时保持普通读开放，
      // 避免已安装且未内置密钥的 v1.2.0 在 /v1/screen 上被 401。完整强制校验见 README 的上线步骤。
      if (!(await clientKeyAccepted(req.headers.get('x-day24-client'), env.CLIENT_KEY))) {
        return fail('unauthorized', 401, 'client key required');
      }

      if (url.pathname === ROUTES.screen) {
        const query = ScreenQuery.parse(Object.fromEntries(url.searchParams));
        const fresh = await resolveFresh(req, env, query);
        const { bundle, cache, stage } = await getScreenBundle(env, query, url.searchParams.get('name') ?? '当前位置', {
          fresh,
          progressive: req.headers.get('x-day24-progressive') === '1',
          waitUntil: ctx ? (promise) => ctx.waitUntil(promise) : undefined,
        });
        return json(compactScreenBundle(bundle), { headers: {
          'x-cache': cache,
          'x-day24-stage': stage,
          'vary': 'x-day24-progressive',
          'cache-control': fresh || stage === 'initial' ? 'no-store' : 'public, max-age=60',
        } });
      }

      if (url.pathname === ROUTES.alert) {
        const query = ScreenQuery.parse(Object.fromEntries(url.searchParams));
        const id = url.searchParams.get('id');
        if (!id) return fail('bad_request', 400, 'id is required');
        const { bundle } = await getScreenBundle(env, query, url.searchParams.get('name') ?? '当前位置', {
          waitUntil: ctx ? (promise) => ctx.waitUntil(promise) : undefined,
        });
        const alert = findAlert(bundle, id);
        if (!alert) return fail('bad_request', 404, 'alert not found');
        return json(alert, { headers: { 'cache-control': 'public, max-age=60' } });
      }

      if (url.pathname === ROUTES.search) {
        const q = url.searchParams.get('q');
        if (!q) return fail('bad_request', 400, 'q is required');
        const places = await searchGlobalPlaces(q);
        return json({ places }, { headers: { 'cache-control': 'public, max-age=300' } });
      }

      if (url.pathname === ROUTES.timezone) {
        const lat = Number(url.searchParams.get('lat'));
        const lon = Number(url.searchParams.get('lon'));
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
          return fail('bad_request', 400, 'lat and lon are required');
        }
        const tz = await resolveCoordinateTimezone(lat, lon);
        if (!tz) return fail('upstream_unavailable', 502, 'timezone unavailable');
        return json({ tz }, { headers: { 'cache-control': 'public, max-age=86400' } });
      }

      if (url.pathname === ROUTES.pushSubscribe || url.pathname === ROUTES.pushUnsubscribe) {
        if (req.method !== 'POST') return fail('bad_request', 405, 'method not allowed');
        if (!(await pushSubscribeAccepted(req.headers.get('x-day24-client'), env))) {
          return fail('unauthorized', 401, 'push subscription auth required');
        }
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
