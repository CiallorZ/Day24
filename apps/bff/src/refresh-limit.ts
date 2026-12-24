import { gridKey, type ScreenQuery } from '@day24/contract';
import type { Env } from './types.js';

/** 同一 IP + 0.01° 网格在窗口内允许的强制刷新次数。 */
export const REFRESH_LIMIT = 3;
/** Cloudflare KV 的 expirationTtl 最小为 60 秒。 */
export const REFRESH_WINDOW_SEC = 60;

export function refreshLimitKey(ip: string, query: Pick<ScreenQuery, 'lat' | 'lon'>): string {
  return `refresh:${ip || 'unknown'}:${gridKey(query.lat, query.lon)}`;
}

export function requestIp(req: Request): string {
  return req.headers.get('cf-connecting-ip')
    || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
}

/**
 * 强制刷新会绕过 KV、直打付费上游。窗口内超额时返回 false，调用方应忽略 bypass、改走缓存。
 * 计数写入失败时放行，避免把正常下拉刷新变成整站故障。
 */
export async function allowRefresh(env: Env, ip: string, query: Pick<ScreenQuery, 'lat' | 'lon'>): Promise<boolean> {
  const key = refreshLimitKey(ip, query);
  try {
    const raw = await env.DAY24_CACHE.get(key);
    const count = raw ? Number(raw) : 0;
    if (Number.isFinite(count) && count >= REFRESH_LIMIT) return false;
    await env.DAY24_CACHE.put(key, String((Number.isFinite(count) ? count : 0) + 1), { expirationTtl: REFRESH_WINDOW_SEC });
    return true;
  } catch {
    return true;
  }
}
