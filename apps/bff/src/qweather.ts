/**
 * 和风天气 v1 客户端（不是 v7 —— v7 正在停服，见 docs/05 §1）。
 * 只做「取 JSON + 重试 + 错误归类」，不做任何业务映射。
 */
import type { Env } from './types.js';
import { getJwt } from './jwt.js';

export const PATHS = {
  /** GET /weather/v1/current/{lat}/{lon} */
  current: (lat: number, lon: number) => `/weather/v1/current/${lat}/${lon}?localTime=true&lang=zh`,
  /** GET /weather/v1/hourly/{lat}/{lon}?hours=1..240 */
  hourly: (lat: number, lon: number, hours: number) =>
    `/weather/v1/hourly/${lat}/${lon}?hours=${hours}&localTime=true&lang=zh`,
  /** GET /weather/v1/daily/{lat}/{lon}?days=1..30 */
  daily: (lat: number, lon: number, days: number) => `/weather/v1/daily/${lat}/${lon}?days=${days}&lang=zh`,
  /** GET /airquality/v1/current/{lat}/{lon} */
  air: (lat: number, lon: number) => `/airquality/v1/current/${lat}/${lon}?lang=zh`,
  /** GET /warning/v1/current/{lat}/{lon} —— 路径待 T-0.6 用 API Explorer 核对 */
  warning: (lat: number, lon: number) => `/warning/v1/current/${lat}/${lon}?lang=zh`,
  /** GET /geo/v2/city/lookup?location= */
  geo: (q: string) => `/geo/v2/city/lookup?location=${encodeURIComponent(q)}&number=10&lang=zh`,
} as const;

export class UpstreamError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    readonly body: string
  ) {
    super(`upstream ${status} ${path}`);
    this.name = 'UpstreamError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createUpstream(env: Env) {
  const host = env.QWEATHER_API_HOST.replace(/^https?:\/\//, '').replace(/\/$/, '');

  async function getJson<T>(path: string, attempt = 0): Promise<T> {
    const token = await getJwt(env);
    const res = await fetch(`https://${host}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });

    if (res.ok) return (await res.json()) as T;

    if (res.status === 401 && attempt < 1) return getJson<T>(path, attempt + 1); // token 提前失效 → 重签
    if ((res.status >= 500 || res.status === 429) && attempt < 2) {
      await sleep(200 * 3 ** attempt); // 200ms → 600ms
      return getJson<T>(path, attempt + 1);
    }
    throw new UpstreamError(res.status, path, await res.text().catch(() => ''));
  }

  return { getJson, host };
}
