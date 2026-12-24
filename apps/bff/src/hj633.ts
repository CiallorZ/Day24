import type { AirQuality } from '@day24/contract';

type PollutantKey = AirQuality['pollutants'][number]['key'];

const IAQI = [0, 50, 100, 150, 200, 300, 400, 500] as const;

export type So2Window = '1h' | '24h';

/**
 * HJ 633-2012 实时报：PM 用 24 小时档，气态污染物用 1 小时档。
 * 1 小时 SO₂ 分档止于 800→200；24 小时 SO₂ 分档延伸到 2620→500。
 * 当前空气管道只有实况/1 小时 SO₂，没有逐时 SO₂ 历史，因此默认按 1 小时窗口计算，
 * 不把 1 小时读数误标成 24 小时平均。
 */
const BREAKPOINTS: Record<PollutantKey, readonly number[]> = {
  pm2_5: [0, 35, 75, 115, 150, 250, 350, 500],
  pm10: [0, 50, 150, 250, 350, 420, 500, 600],
  so2: [0, 150, 500, 650, 800],
  no2: [0, 100, 200, 700, 1200, 2340, 3090, 3840],
  co: [0, 5, 10, 35, 60, 90, 120, 150],
  o3: [0, 160, 200, 300, 400, 800, 1000, 1200],
};

/** HJ 633-2012 表 1：SO₂ 24 小时平均浓度限值（µg/m³）。 */
export const SO2_24H_BREAKPOINTS = [0, 50, 150, 475, 800, 1600, 2100, 2620] as const;

const PRIMARY_NAME: Record<PollutantKey, string> = {
  pm2_5: 'PM2.5',
  pm10: 'PM10',
  o3: 'O₃',
  no2: 'NO₂',
  so2: 'SO₂',
  co: 'CO',
};

function interpolateIaqi(limits: readonly number[], concentration: number): number {
  if (concentration >= limits[limits.length - 1]!) return IAQI[Math.min(IAQI.length, limits.length) - 1]!;
  for (let index = 1; index < limits.length; index += 1) {
    const high = limits[index]!;
    const low = limits[index - 1]!;
    if (concentration <= high) {
      const iaqiHigh = IAQI[index] ?? 500;
      const iaqiLow = IAQI[index - 1] ?? 0;
      return ((iaqiHigh - iaqiLow) / (high - low)) * (concentration - low) + iaqiLow;
    }
  }
  return 500;
}

export function iaqiHj633(key: PollutantKey, concentration: number, so2Window: So2Window = '1h'): number | undefined {
  if (!Number.isFinite(concentration) || concentration < 0) return undefined;
  const limits = key === 'so2' && so2Window === '24h' ? SO2_24H_BREAKPOINTS : BREAKPOINTS[key];
  return interpolateIaqi(limits, concentration);
}

/** 有逐时 SO₂ 时取最近至多 24 个有效点的滑动平均；点数不足则返回 undefined。 */
export function so2SlidingAverage24h(hourly: ReadonlyArray<number | null | undefined>): number | undefined {
  const values = hourly.filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  if (values.length < 24) return undefined;
  const window = values.slice(-24);
  return window.reduce((sum, value) => sum + value, 0) / window.length;
}

/** AQI ≤ 50 时不标识首要污染物；否则取 IAQI 最大的一项或多项。 */
export function primaryPollutantHj633(air: Pick<AirQuality, 'aqi' | 'pollutants' | 'scale'>): string | null {
  if (air.scale !== 'cn' || air.aqi <= 50) return null;
  const scored = air.pollutants.flatMap((item) => {
    const iaqi = iaqiHj633(item.key, item.value);
    return iaqi === undefined ? [] : [{ key: item.key, iaqi }];
  });
  if (!scored.length) return null;
  const peak = Math.max(...scored.map((item) => item.iaqi));
  const names = scored.filter((item) => Math.abs(item.iaqi - peak) < 0.5).map((item) => PRIMARY_NAME[item.key]);
  return names.length ? names.join('、') : null;
}

export function withPrimaryPollutant(air: AirQuality | null): AirQuality | null {
  if (!air) return null;
  if (air.scale === 'cn' && air.aqi <= 50) return { ...air, primary: null };
  if (air.primary) return air;
  return { ...air, primary: primaryPollutantHj633(air) };
}
