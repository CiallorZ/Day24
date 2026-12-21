export * from './enums.js';
export * from './screen.js';

/** BFF 路由（App 侧只认这三个） */
export const ROUTES = {
  screen: '/v1/screen',
  search: '/v1/place/search',
  health: '/healthz',
} as const;

/** 缓存 key 的网格精度：0.01° ≈ 1.1 km */
export const GRID = 0.01;

export function gridKey(lat: number, lon: number): string {
  const r = (n: number) => (Math.round(n / GRID) * GRID).toFixed(2);
  return `${r(lat)},${r(lon)}`;
}
