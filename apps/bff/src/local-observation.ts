import { observationWeight } from './source-catalog.js';

const MINUTE_MS = 60_000;
export const MAX_STATION_DISTANCE_KM = 35;

export type LocalObservation = {
  source: 'metar' | 'nws';
  station: string;
  distanceKm: number;
  observedAt: number;
  elevationM?: number;
  temperature?: number;
  dewPoint?: number;
  humidity?: number;
  pressure?: number;
  visibility?: number;
  windSpeed?: number;
  windGust?: number;
  cloudCover?: number;
  windDegree?: number;
};

export type ObservationField = Exclude<keyof LocalObservation, 'source' | 'station' | 'distanceKm' | 'observedAt' | 'elevationM'>;

export function stationDistanceKm(lat: number, lon: number, stationLat: number, stationLon: number): number {
  if (!Number.isFinite(stationLat) || Math.abs(stationLat) > 90
    || !Number.isFinite(stationLon) || Math.abs(stationLon) > 180) return Infinity;
  const rad = Math.PI / 180;
  const h = Math.sin((stationLat - lat) * rad / 2) ** 2
    + Math.cos(lat * rad) * Math.cos(stationLat * rad) * Math.sin((stationLon - lon) * rad / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(Math.max(0, h))));
}

export function stationWeight(distanceKm: number, observedAt: number, now: number): number {
  const ageMinutes = (now - observedAt) / MINUTE_MS;
  if (!Number.isFinite(ageMinutes) || ageMinutes < -5 || ageMinutes > 90) return 0;
  return observationWeight(distanceKm) * Math.exp(-Math.max(0, ageMinutes) / 90);
}

export function chooseObservation(
  observations: LocalObservation[], field: ObservationField, now: number, elevationM?: number,
) {
  const candidates = observations.flatMap((observation) => {
    const value = observation[field];
    if (value === undefined || !Number.isFinite(value)) return [];
    const elevationGap = elevationM !== undefined && observation.elevationM !== undefined
      ? Math.abs(elevationM - observation.elevationM) : undefined;
    // 海平面气压已在映射层归一，其余读数受站点与当前位置的地形差异影响。
    if (field !== 'pressure' && elevationGap !== undefined && elevationGap > 200) return [];
    const weight = stationWeight(observation.distanceKm, observation.observedAt, now);
    if (!weight) return [];
    const anchors = observation.distanceKm <= 12 && now - observation.observedAt <= 45 * MINUTE_MS
      && (field === 'pressure' || (elevationGap !== undefined && elevationGap <= 120));
    return [{ observation, value, weight, anchors }];
  });
  return candidates.sort((a, b) => b.weight - a.weight
    || a.observation.distanceKm - b.observation.distanceKm
    || b.observation.observedAt - a.observation.observedAt
    || a.observation.station.localeCompare(b.observation.station))[0];
}
