/**
 * 和风天气 v1 客户端（不是 v7 天气预报 —— v7 天气预报正在停服，见 docs/05 §1）。
 * 分钟降水仍是现行的 `/v7/minutely/5m`。只做「取 JSON + 重试 + 错误归类」，不做业务映射。
 */
import type { Env } from './types.js';
import { getJwt } from './jwt.js';
import { isTimeoutError, timeoutSignal } from './timeout.js';

const coord = (value: number) => (Math.round(value * 100) / 100).toFixed(2);

export const PATHS = {
  /** GET /weather/v1/current/{lat}/{lon} */
  current: (lat: number, lon: number) => `/weather/v1/current/${coord(lat)}/${coord(lon)}?localTime=true&lang=zh`,
  /** GET /weather/v1/hourly/{lat}/{lon}?hours=1..240 */
  hourly: (lat: number, lon: number, hours: number) =>
    `/weather/v1/hourly/${coord(lat)}/${coord(lon)}?hours=${hours}&localTime=true&lang=zh`,
  /** GET /weather/v1/daily/{lat}/{lon}?days=1..30 */
  daily: (lat: number, lon: number, days: number) => `/weather/v1/daily/${coord(lat)}/${coord(lon)}?days=${days}&localTime=true&lang=zh`,
  /** GET /airquality/v1/current/{lat}/{lon} */
  air: (lat: number, lon: number) => `/airquality/v1/current/${coord(lat)}/${coord(lon)}?lang=zh`,
  /** GET /weatheralert/v1/current/{lat}/{lon} */
  warning: (lat: number, lon: number) => `/weatheralert/v1/current/${coord(lat)}/${coord(lon)}?localTime=true&lang=zh`,
  /** GET /v7/minutely/5m —— 中国大陆未来 2 小时、5 分钟一段。location 是经度,纬度。 */
  minutely: (lat: number, lon: number) => `/v7/minutely/5m?location=${coord(lon)},${coord(lat)}&lang=zh`,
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

/** 文档形态是顶层对象。个别网关会再包一层 data，两种都认，但不把天气字段本身误剥掉。 */
export function qweatherPayload<T>(body: T): T {
  if (!body || typeof body !== 'object' || Array.isArray(body) || !('data' in body)) return body;
  const data = (body as { data?: unknown }).data;
  if (!data || typeof data !== 'object') return body;
  const record = body as Record<string, unknown>;
  if ('validTime' in record || 'hours' in record || 'days' in record || 'alerts' in record || 'indexes' in record || 'minutely' in record) return body;
  return data as T;
}

export function createUpstream(env: Env) {
  const host = env.QWEATHER_API_HOST.replace(/^https?:\/\//, '').replace(/\/$/, '');

  async function getJson<T>(path: string, attempt = 0): Promise<T> {
    const token = await getJwt(env, env.QWEATHER_JWT_ALG === 'ES256' ? 'ES256' : 'EdDSA', attempt > 0);
    let res: Response;
    try {
      res = await fetch(`https://${host}${path}`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal: timeoutSignal(),
      });
    } catch (error) {
      if (isTimeoutError(error)) throw new UpstreamError(504, path, 'timeout');
      throw error;
    }

    if (res.ok) return qweatherPayload((await res.json()) as T);

    if (res.status === 401 && attempt < 1) return getJson<T>(path, attempt + 1); // token 提前失效 → 重签
    if ((res.status >= 500 || res.status === 429) && attempt < 2) {
      await sleep(200 * 3 ** attempt); // 200ms → 600ms
      return getJson<T>(path, attempt + 1);
    }
    throw new UpstreamError(res.status, path, await res.text().catch(() => ''));
  }

  return { getJson, host };
}
