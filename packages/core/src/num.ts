export const clamp = (n: number, min: number, max: number) => (n < min ? min : n > max ? max : n);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;

/** 气温取整只用这一种舍入，避免半度时各处表现不一致 */
export const roundTemp = (n: number) => Math.round(n) || 0; // `|| 0` 把 -0 归一成 0，避免显示「-0°」
export const round1 = (n: number) => Math.round(n * 10) / 10;

export function extent(values: readonly number[]): { min: number; max: number; span: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min)) return { min: 0, max: 0, span: 1 };
  return { min, max, span: max - min || 1 };
}

/** 蒲福风级从 0 级开始，阈值按千米每小时给出。 */
const forceLimits = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
export function windForce(speed: number, units: 'metric' | 'imperial' = 'metric'): number {
  const kmh = units === 'metric' ? speed : speed / 0.621371;
  const level = forceLimits.findIndex(limit => kmh + 1e-8 < limit);
  return level < 0 ? forceLimits.length : level;
}
