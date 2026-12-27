import { mapDistance, mapSpeed, mapTemperature } from './mappers.js';
import { MAX_STATION_DISTANCE_KM, stationDistanceKm, stationWeight } from './local-observation.js';
import type { Units } from '@day24/contract';
import { publicApiHeaders } from './public-api.js';

export type MetarObs = {
  icao: string;
  distanceKm: number;
  weight: number;
  observedAt: number;
  temperature: number;
  dewPoint?: number;
  windSpeed?: number;
  windDegree?: number;
  pressureHpa?: number;
  visibility?: number;
  elevationM?: number;
};

type RawMetar = {
  icaoId?: string;
  temp?: number;
  dewp?: number;
  wdir?: number | string;
  wspd?: number;
  visib?: number | string;
  altim?: number;
  obsTime?: number;
  lat?: number;
  lon?: number;
  elev?: number;
};

const CAVOK_MILES = 10 / 1.609344;

/**
 * METAR 能见度：数字英里、`10+` / `6+`、分数英里（`1 1/2`）与 CAVOK。
 * `10+` 按至少 10 英里（约 16 km）计；CAVOK 按至少 10 km 计。
 */
export function parseMetarVisibilityMiles(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim().toUpperCase().replace(/SM$/i, '').trim();
  if (!text) return undefined;
  if (text === 'CAVOK') return CAVOK_MILES;
  const plus = /^(\d+(?:\.\d+)?)\+$/.exec(text);
  if (plus) return Number(plus[1]);
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(text);
  if (mixed) {
    const whole = Number(mixed[1]);
    const numerator = Number(mixed[2]);
    const denominator = Number(mixed[3]);
    if (denominator > 0) return whole + numerator / denominator;
  }
  const fraction = /^(\d+)\/(\d+)$/.exec(text);
  if (fraction) {
    const denominator = Number(fraction[2]);
    if (denominator > 0) return Number(fraction[1]) / denominator;
  }
  const numeric = Number(text);
  return Number.isFinite(numeric) && numeric >= 0 ? numeric : undefined;
}

/** 距离与观测时刻共同决定权重，旧报和远站直接过滤。 */
export function selectMetar(body: unknown, lat: number, lon: number, units: Units, nowMs: number): MetarObs | null {
  if (!Array.isArray(body)) return null;
  let best: { raw: RawMetar; distanceKm: number; weight: number } | null = null;
  for (const item of body) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as RawMetar;
    if (!raw.icaoId || !Number.isFinite(raw.temp) || !Number.isFinite(raw.lat) || !Number.isFinite(raw.lon) || !Number.isFinite(raw.obsTime)) continue;
    const distanceKm = stationDistanceKm(lat, lon, raw.lat!, raw.lon!);
    const weight = stationWeight(distanceKm, raw.obsTime! * 1000, nowMs);
    if (!weight) continue;
    if (!best || weight > best.weight || (weight === best.weight && raw.obsTime! > best.raw.obsTime!)) {
      best = { raw, distanceKm, weight };
    }
  }
  if (!best) return null;
  const { raw, distanceKm } = best;
  const windDegree = typeof raw.wdir === 'number' && raw.wdir >= 0 && raw.wdir <= 360 ? raw.wdir : undefined;
  const visibilityMiles = parseMetarVisibilityMiles(raw.visib);
  const visibility = visibilityMiles === undefined ? undefined : mapDistance({ value: visibilityMiles, unit: 'mi' }, units);
  return {
    icao: raw.icaoId!,
    distanceKm: Math.round(distanceKm * 10) / 10,
    weight: best.weight,
    observedAt: raw.obsTime! * 1000,
    temperature: mapTemperature({ value: raw.temp!, unit: '°C' }, units),
    ...(Number.isFinite(raw.dewp) ? { dewPoint: mapTemperature({ value: raw.dewp!, unit: '°C' }, units) } : {}),
    ...(Number.isFinite(raw.wspd) ? { windSpeed: mapSpeed({ value: raw.wspd! * 1.852, unit: 'km/h' }, units) } : {}),
    ...(windDegree !== undefined ? { windDegree } : {}),
    ...(Number.isFinite(raw.altim) ? { pressureHpa: raw.altim! < 200 ? raw.altim! * 33.8639 : raw.altim } : {}),
    ...(visibility !== undefined ? { visibility } : {}),
    ...(Number.isFinite(raw.elev) ? { elevationM: raw.elev } : {}),
  };
}

// 按实际公里数换算纬度与经度范围，高纬区扩大经度跨度，跨日期变更线拆成两段。
export function metarBounds(lat: number, lon: number): string[] {
  const angle = MAX_STATION_DISTANCE_KM / 6371;
  const rad = Math.PI / 180;
  const south = Math.max(-90, lat - angle / rad);
  const north = Math.min(90, lat + angle / rad);
  const lonDelta = south === -90 || north === 90 ? 180 : Math.asin(Math.sin(angle) / Math.cos(lat * rad)) / rad;
  const west = lon - lonDelta;
  const east = lon + lonDelta;
  const segments = lonDelta === 180 ? [[-180, 180]]
    : west < -180 ? [[west + 360, 180], [-180, east]]
      : east > 180 ? [[west, 180], [-180, east - 360]] : [[west, east]];
  const min = (value: number) => (Math.floor(value * 100) / 100).toFixed(2);
  const max = (value: number) => (Math.ceil(value * 100) / 100).toFixed(2);
  return segments.map(([left, right]) => `${min(south)},${min(left!)},${max(north)},${max(right!)}`);
}

/** 附近机场实况。接口抖动或没有站点时返回 null，不拖垮整屏。 */
export async function fetchNearestMetar(lat: number, lon: number, units: Units, contact?: string): Promise<MetarObs | null> {
  const results = await Promise.allSettled(metarBounds(lat, lon).map(async (bounds) => {
    const url = `https://aviationweather.gov/api/data/metar?format=json&bbox=${bounds}`;
    const response = await fetch(url, { headers: publicApiHeaders(contact), signal: AbortSignal.timeout(6500) });
    return response.ok ? await response.json() as unknown : null;
  }));
  const reports = results.flatMap((result) => result.status === 'fulfilled' && Array.isArray(result.value) ? result.value : []);
  return selectMetar(reports, lat, lon, units, Date.now());
}
