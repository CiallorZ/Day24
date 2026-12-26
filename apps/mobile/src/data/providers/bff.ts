/**
 * 走自建 BFF：客户端零密钥，只认 /v1/screen 与 /v1/place/search。
 * 响应必须通过 zod 校验才允许进 UI —— 契约漂移的 bug 在边界就被拦下。
 */
import { Alert, ScreenBundle, ROUTES, type Place } from '@day24/contract';
import type { ScreenRequest, WeatherProvider } from './types';
import { BFF_CLIENT_KEY, getBffBaseUrls } from '../bffConfig';

const TIMEOUT_MS = 15_000;

class BffHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`bff ${status}`);
    this.status = status;
  }
}

async function getJsonOnce(baseUrl: string, path: string, signal: AbortSignal | undefined, headers?: Record<string, string>): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  if (signal?.aborted) ctrl.abort();
  else signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      headers: {
        ...(BFF_CLIENT_KEY ? { 'x-day24-client': BFF_CLIENT_KEY } : {}),
        ...headers,
      },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new BffHttpError(res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * 主备地址故障转移：网络不可达（DNS/SNI/TLS 重置等 fetch 拒绝）、单请求超时或 5xx 时尝试下一个 base URL。
 * 调用方主动 abort、4xx 参数错误不切换备用域（换地址也不会成功）。
 */
async function getJson(path: string, signal?: AbortSignal, headers?: Record<string, string>): Promise<unknown> {
  const bases = getBffBaseUrls();
  let lastError: unknown;
  for (const baseUrl of bases) {
    if (signal?.aborted) throw lastError ?? new Error('request aborted');
    try {
      return await getJsonOnce(baseUrl, path, signal, headers);
    } catch (error) {
      lastError = error;
      if (signal?.aborted) throw error;
      if (error instanceof BffHttpError && error.status < 500) throw error;
    }
  }
  throw lastError;
}

export const bffProvider: WeatherProvider = {
  id: 'bff',
  async getScreen({ place, hours, days, units, aqiScale, signal, fresh }: ScreenRequest) {
    const q = new URLSearchParams({
      lat: String(place.lat),
      lon: String(place.lon),
      tz: place.tz,
      hours: String(hours),
      days: String(days),
      units,
      aqiScale,
      name: place.name,
    });
    return ScreenBundle.parse(await getJson(`${ROUTES.screen}?${q}`, signal, fresh ? { 'x-day24-refresh': '1', 'cache-control': 'no-cache' } : undefined));
  },
  async getAlert({ place, hours, days, units, aqiScale, id, signal }: ScreenRequest & { id: string }) {
    const q = new URLSearchParams({
      lat: String(place.lat),
      lon: String(place.lon),
      tz: place.tz,
      hours: String(hours),
      days: String(days),
      units,
      aqiScale,
      name: place.name,
      id,
    });
    try {
      return Alert.parse(await getJson(`${ROUTES.alert}?${q}`, signal));
    } catch (error) {
      if (error instanceof BffHttpError && error.status === 404) return null;
      throw error;
    }
  },
  async search(query: string, signal?: AbortSignal) {
    const res = (await getJson(`${ROUTES.search}?q=${encodeURIComponent(query)}`, signal)) as { places?: Place[] };
    return res.places ?? [];
  },
};
