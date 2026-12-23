import { UpstreamError } from './qweather.js';

type CacheEntry = { body: string; expiresAt: number; lastModified?: string };
const responseCache = new Map<string, CacheEntry>();
const DEFAULT_TTL_MS = 300_000;

function expiry(response: Response): number {
  const cacheControl = response.headers.get('cache-control') ?? '';
  if (/(?:^|,)\s*no-store\b/i.test(cacheControl)) return 0;
  const maxAge = cacheControl.match(/(?:^|,)\s*(?:public\s*,\s*)?max-age=(\d+)/i)?.[1];
  if (maxAge !== undefined) return Date.now() + Number(maxAge) * 1000;
  const expires = Date.parse(response.headers.get('expires') ?? '');
  return Number.isFinite(expires) ? expires : Date.now() + DEFAULT_TTL_MS;
}

export function publicApiHeaders(contact?: string): HeadersInit {
  return {
    accept: 'application/geo+json, application/json',
    'user-agent': `Day24/0.2.3 https://github.com/CiallorZ/Day24${contact ? ` ${contact}` : ''}`,
  };
}

export async function getPublicJson<T>(url: string, contact?: string): Promise<T> {
  const cached = responseCache.get(url);
  if (cached && cached.expiresAt > Date.now()) return JSON.parse(cached.body) as T;
  const headers = { ...publicApiHeaders(contact), ...(cached?.lastModified ? { 'if-modified-since': cached.lastModified } : {}) };
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(6500) });
  if (response.status === 304 && cached) {
    responseCache.set(url, { ...cached, expiresAt: expiry(response) });
    return JSON.parse(cached.body) as T;
  }
  const body = await response.text();
  if (!response.ok) throw new UpstreamError(response.status, new URL(url).hostname, body);
  if (response.status === 203) console.warn(`deprecated public weather API: ${new URL(url).hostname}`);
  if (responseCache.size >= 250) responseCache.delete(responseCache.keys().next().value!);
  responseCache.set(url, { body, expiresAt: expiry(response), lastModified: response.headers.get('last-modified') ?? cached?.lastModified });
  return JSON.parse(body) as T;
}

export function clearPublicApiCache(): void {
  responseCache.clear();
}
