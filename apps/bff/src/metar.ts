import { mapDistance, mapSpeed, mapTemperature } from './mappers.js';
import { observationWeight } from './source-catalog.js';
import type { Units } from '@day24/contract';
import { publicApiHeaders } from './public-api.js';

export type MetarObs = {
  icao: string;
  distanceKm: number;
  weight: number;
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

const MAX_AGE_MS = 90 * 60 * 1000;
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

function haversineKm(lat: number, lon: number, otherLat: number, otherLon: number): number {
  const radians = Math.PI / 180;
  const dLat = (otherLat - lat) * radians;
  const dLon = (otherLon - lon) * radians;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat * radians) * Math.cos(otherLat * radians) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** 从一组 METAR 里留下最近、最新、35 km 内的一条。风速节转 km/h，能见度英里转 km，再按请求单位换算。 */
export function selectMetar(body: unknown, lat: number, lon: number, units: Units, nowMs: number): MetarObs | null {
  if (!Array.isArray(body)) return null;
  let best: { raw: RawMetar; distanceKm: number } | null = null;
  for (const item of body) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as RawMetar;
    if (!raw.icaoId || !Number.isFinite(raw.temp) || !Number.isFinite(raw.lat) || !Number.isFinite(raw.lon) || !Number.isFinite(raw.obsTime)) continue;
    if (nowMs - raw.obsTime! * 1000 > MAX_AGE_MS) continue;
    const distanceKm = haversineKm(lat, lon, raw.lat!, raw.lon!);
    const weight = observationWeight(distanceKm);
    if (!weight) continue;
    if (!best || distanceKm < best.distanceKm) best = { raw, distanceKm };
  }
  if (!best) return null;
  const { raw, distanceKm } = best;
  const windDegree = typeof raw.wdir === 'number' && raw.wdir >= 0 && raw.wdir <= 360 ? raw.wdir : undefined;
  const visibilityMiles = parseMetarVisibilityMiles(raw.visib);
  const visibility = visibilityMiles === undefined ? undefined : mapDistance({ value: visibilityMiles, unit: 'mi' }, units);
  return {
    icao: raw.icaoId!,
    distanceKm: Math.round(distanceKm * 10) / 10,
    weight: observationWeight(distanceKm),
    temperature: mapTemperature({ value: raw.temp!, unit: '°C' }, units),
    ...(Number.isFinite(raw.dewp) ? { dewPoint: mapTemperature({ value: raw.dewp!, unit: '°C' }, units) } : {}),
    ...(Number.isFinite(raw.wspd) ? { windSpeed: mapSpeed({ value: raw.wspd! * 1.852, unit: 'km/h' }, units) } : {}),
    ...(windDegree !== undefined ? { windDegree } : {}),
    ...(Number.isFinite(raw.altim) ? { pressureHpa: raw.altim! < 200 ? raw.altim! * 33.8639 : raw.altim } : {}),
    ...(visibility !== undefined ? { visibility } : {}),
    ...(Number.isFinite(raw.elev) ? { elevationM: raw.elev } : {}),
  };
}

/** 附近机场实况。接口抖动或没有站点时返回 null，不拖垮整屏。 */
export async function fetchNearestMetar(lat: number, lon: number, units: Units, contact?: string): Promise<MetarObs | null> {
  const minLat = (lat - 0.4).toFixed(2);
  const minLon = (lon - 0.55).toFixed(2);
  const maxLat = (lat + 0.4).toFixed(2);
  const maxLon = (lon + 0.55).toFixed(2);
  const url = `https://aviationweather.gov/api/data/metar?format=json&bbox=${minLat},${minLon},${maxLat},${maxLon}`;
  try {
    const response = await fetch(url, { headers: publicApiHeaders(contact), signal: AbortSignal.timeout(6500) });
    if (!response.ok) return null;
    return selectMetar(await response.json(), lat, lon, units, Date.now());
  } catch {
    return null;
  }
}
