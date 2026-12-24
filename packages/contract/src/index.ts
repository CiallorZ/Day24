export * from './enums.js';
export * from './screen.js';
export * from './push.js';

/** BFF 路由 */
export const ROUTES = {
  screen: '/v1/screen',
  alert: '/v1/alert',
  search: '/v1/place/search',
  timezone: '/v1/place/tz',
  health: '/healthz',
  pushSubscribe: '/v1/push/subscribe',
  pushUnsubscribe: '/v1/push/unsubscribe',
  pushRun: '/v1/push/run',
} as const;

/** 缓存 key 的网格精度：0.01° ≈ 1.1 km */
export const GRID = 0.01;

export function gridKey(lat: number, lon: number): string {
  const r = (n: number) => (Math.round(n / GRID) * GRID).toFixed(2);
  return `${r(lat)},${r(lon)}`;
}
