/**
 * 走自建 BFF：客户端零密钥，只认 /v1/screen 与 /v1/place/search。
 * 响应必须通过 zod 校验才允许进 UI —— 契约漂移的 bug 在边界就被拦下。
 */
import { Alert, ScreenBundle, ROUTES, type Place } from '@day24/contract';
import type { ScreenRequest, WeatherProvider } from './types';
import { BFF_BASE_URL, BFF_CLIENT_KEY } from '../bffConfig';

const TIMEOUT_MS = 15_000;

async function getJson(path: string, signal?: AbortSignal, headers?: Record<string, string>): Promise<unknown> {
  if (!BFF_BASE_URL) throw new Error('missing EXPO_PUBLIC_BFF_URL');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(`${BFF_BASE_URL}${path}`, {
      headers: {
        ...(BFF_CLIENT_KEY ? { 'x-day24-client': BFF_CLIENT_KEY } : {}),
        ...headers,
      },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`bff ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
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
    return Alert.parse(await getJson(`${ROUTES.alert}?${q}`, signal));
  },
  async search(query: string, signal?: AbortSignal) {
    const res = (await getJson(`${ROUTES.search}?q=${encodeURIComponent(query)}`, signal)) as { places?: Place[] };
    return res.places ?? [];
  },
};
