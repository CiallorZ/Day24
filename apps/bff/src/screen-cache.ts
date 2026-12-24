import { ScreenBundle, gridKey, type ScreenBundle as Bundle, type ScreenQuery } from '@day24/contract';
import type { Env } from './types.js';
import { buildFusedBundle } from './weather-fusion.js';

export const SCREEN_CACHE_PREFIX = 'screen:v11:multi-source:';
export const SCREEN_CACHE_TTL = 300;

const inflight = new Map<string, Promise<Bundle>>();

export function screenCacheKey(query: ScreenQuery): string {
  return `${SCREEN_CACHE_PREFIX}${gridKey(query.lat, query.lon)}:${query.hours}:${query.days}:${query.units}:${query.aqiScale}:${query.tz}:${query.lang ?? 'zh'}`;
}

type ScreenLoader = (env: Env, query: ScreenQuery, name: string) => Promise<Bundle>;

/** 同一网格并发请求合并成一次上游调用。fresh 跳过已有缓存，仍复用进行中的实取。 */
export async function getScreenBundle(
  env: Env,
  query: ScreenQuery,
  name: string,
  options: { fresh?: boolean; load?: ScreenLoader } = {},
): Promise<{ bundle: Bundle; cache: 'hit' | 'miss' | 'refresh' }> {
  const key = screenCacheKey(query);
  if (!options.fresh) {
    const cached = await env.DAY24_CACHE.get(key, 'json');
    if (cached) {
      const parsed = ScreenBundle.safeParse(cached);
      if (parsed.success) return { bundle: parsed.data, cache: 'hit' };
    }
  }

  let flight = inflight.get(key);
  if (!flight) {
    const load = options.load ?? buildFusedBundle;
    flight = load(env, query, name).finally(() => inflight.delete(key));
    inflight.set(key, flight);
  }
  const bundle = ScreenBundle.parse(await flight);
  await env.DAY24_CACHE.put(key, JSON.stringify(bundle), { expirationTtl: SCREEN_CACHE_TTL });
  return { bundle, cache: options.fresh ? 'refresh' : 'miss' };
}
