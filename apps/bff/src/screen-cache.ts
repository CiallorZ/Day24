import { ScreenBundle, gridKey, type ScreenBundle as Bundle, type ScreenQuery } from '@day24/contract';
import type { Env } from './types.js';
import { buildFusedBundle } from './weather-fusion.js';

// v14 固定网格中心取数，并启用附近站点实况融合。
export const SCREEN_CACHE_PREFIX = 'screen:v14:multi-source:';
export const SCREEN_CACHE_TTL = 300;
export const SCREEN_CACHE_STALE_TTL = 900;

const inflight = new Map<string, Promise<Bundle>>();

export function screenCacheKey(query: ScreenQuery): string {
  return `${SCREEN_CACHE_PREFIX}${gridKey(query.lat, query.lon)}:${query.hours}:${query.days}:${query.units}:${query.aqiScale}:${query.tz}:${query.lang ?? 'zh'}`;
}

type ScreenLoader = (env: Env, query: ScreenQuery, name: string) => Promise<Bundle>;
type CacheStatus = 'hit' | 'miss' | 'refresh' | 'stale';
type CacheEnvelope = { storedAt: number; bundle: Bundle };
type WaitUntil = (promise: Promise<unknown>) => void;

type CacheOptions = {
  fresh?: boolean;
  load?: ScreenLoader;
  waitUntil?: WaitUntil;
  now?: () => number;
  cacheApi?: CacheLike | null;
};

type CacheLike = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

function cacheRequest(key: string): Request {
  return new Request(`https://day24.cache/${encodeURIComponent(key)}`);
}

function edgeCache(override?: CacheLike | null): CacheLike | undefined {
  if (override === null) return undefined;
  if (override) return override;
  try {
    return typeof caches !== 'undefined' ? (caches as CacheStorage & { default: CacheLike }).default : undefined;
  } catch {
    return undefined;
  }
}

function parseEnvelope(raw: unknown): CacheEnvelope | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as { storedAt?: unknown; bundle?: unknown };
  if (typeof record.storedAt === 'number' && record.bundle) {
    const parsed = ScreenBundle.safeParse(record.bundle);
    return parsed.success ? { storedAt: record.storedAt, bundle: parsed.data } : null;
  }
  const legacy = ScreenBundle.safeParse(raw);
  return legacy.success ? { storedAt: Date.now(), bundle: legacy.data } : null;
}

async function readKv(env: Env, key: string): Promise<CacheEnvelope | null> {
  const cached = await env.DAY24_CACHE.get(key, 'json');
  return cached ? parseEnvelope(cached) : null;
}

async function readEdge(cache: CacheLike | undefined, key: string): Promise<CacheEnvelope | null> {
  if (!cache) return null;
  try {
    const hit = await cache.match(cacheRequest(key));
    if (!hit) return null;
    return parseEnvelope(await hit.json());
  } catch {
    return null;
  }
}

async function writeCaches(env: Env, key: string, envelope: CacheEnvelope, cache: CacheLike | undefined): Promise<void> {
  const payload = JSON.stringify(envelope);
  await env.DAY24_CACHE.put(key, payload, { expirationTtl: SCREEN_CACHE_STALE_TTL });
  if (!cache) return;
  try {
    await cache.put(cacheRequest(key), new Response(payload, {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${SCREEN_CACHE_STALE_TTL}` },
    }));
  } catch {
    /* Cache API 在测试或未启用时可以缺席，KV 仍是真源。 */
  }
}

function rebuild(
  env: Env,
  query: ScreenQuery,
  name: string,
  key: string,
  load: ScreenLoader,
  cache: CacheLike | undefined,
  now: () => number,
): Promise<Bundle> {
  let flight = inflight.get(key);
  if (!flight) {
    const [lat, lon] = gridKey(query.lat, query.lon).split(',').map(Number) as [number, number];
    flight = load(env, { ...query, lat, lon }, name)
      .then(async (bundle) => {
        const parsed = ScreenBundle.parse(bundle);
        await writeCaches(env, key, { storedAt: now(), bundle: parsed }, cache);
        return parsed;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, flight);
  }
  return flight;
}

/**
 * 同一网格并发请求合并成一次上游调用。
 * 新鲜窗口 300s；过期后若仍在 900s 陈旧窗口内，先返回旧包，再用 waitUntil 后台刷新。
 * Cache API 只做同 colo 加速，不新增 KV / Durable Object 绑定。
 * 若以后需要跨 isolate 严格单飞，再单独加 Durable Object，而不是现在改生产绑定。
 */
export async function getScreenBundle(
  env: Env,
  query: ScreenQuery,
  name: string,
  options: CacheOptions = {},
): Promise<{ bundle: Bundle; cache: CacheStatus }> {
  const key = screenCacheKey(query);
  const now = options.now ?? Date.now;
  const cache = edgeCache(options.cacheApi);
  const load = options.load ?? buildFusedBundle;
  // 一个网格内的天气可以复用，显示地点名仍由这一次请求决定。
  const named = (bundle: Bundle): Bundle => ({ ...bundle, place: { ...bundle.place, name } });

  if (!options.fresh) {
    const envelope = await readEdge(cache, key) ?? await readKv(env, key);
    if (envelope) {
      const ageMs = now() - envelope.storedAt;
      if (ageMs <= SCREEN_CACHE_TTL * 1000) return { bundle: named(envelope.bundle), cache: 'hit' };
      if (ageMs <= SCREEN_CACHE_STALE_TTL * 1000) {
        const refresh = rebuild(env, query, name, key, load, cache, now).catch((error) => {
          console.warn('screen cache refresh failed', error instanceof Error ? error.message : String(error));
        });
        if (options.waitUntil) options.waitUntil(refresh);
        else void refresh;
        return { bundle: named(envelope.bundle), cache: 'stale' };
      }
    }
  }

  const bundle = await rebuild(env, query, name, key, load, cache, now);
  return { bundle: named(bundle), cache: options.fresh ? 'refresh' : 'miss' };
}
