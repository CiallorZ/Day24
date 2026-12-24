import type { WeatherInsights } from '@day24/contract';

export type SourceId = 'caiyun' | 'open-meteo' | 'cams' | 'qweather' | 'met-norway' | 'nws';
export type SourceStatus = NonNullable<WeatherInsights['sources']>[number];

/**
 * 目录权重只是没坐标时的底稿。真正投票用 leadWeight(lat, lon, leadHours)。
 */
export const SOURCE_INFO: Record<SourceId, { name: string; url: string; weight: number }> = {
  caiyun: { name: '彩云天气', url: 'https://caiyunapp.com/', weight: 1.6 },
  qweather: { name: '和风天气', url: 'https://www.qweather.com/', weight: 1.05 },
  nws: { name: 'NOAA NWS', url: 'https://www.weather.gov/', weight: 0.9 },
  'met-norway': { name: 'MET Norway', url: 'https://www.met.no/en/', weight: 0.35 },
  'open-meteo': { name: 'Open-Meteo', url: 'https://open-meteo.com/', weight: 0.3 },
  cams: { name: 'Copernicus CAMS', url: 'https://atmosphere.copernicus.eu/', weight: 0.4 },
};

/** 彩云 / 和风的局地优势区，与和风分钟降水覆盖同一框。 */
export function inEastAsiaServiceArea(lat: number, lon: number): boolean {
  return lat >= 17 && lat <= 54.5 && lon >= 73 && lon <= 135.1;
}

/** 挪威气象局区域模式明显强于其全球后处理的范围。 */
export function inNordicServiceArea(lat: number, lon: number): boolean {
  return lat >= 54 && lat <= 81.5 && lon >= -25 && lon <= 32;
}

/** 与 nws.ts isNwsCovered 同一框，避免目录和取数互相引用。 */
export function inNwsServiceArea(lat: number, lon: number): boolean {
  const conus = lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66;
  const alaska = lat >= 51 && lat <= 72 && lon >= -170 && lon <= -130;
  const hawaii = lat >= 18 && lat <= 23 && lon >= -161 && lon <= -154;
  const puertoRico = lat >= 17 && lat <= 19 && lon >= -68 && lon <= -65;
  return conus || alaska || hawaii || puertoRico;
}

/** 这个点上，该来源有多少票。主锚始终高于辅锚，辅锚高于区外模式。 */
export function sourceWeight(id: SourceId, lat: number, lon: number): number {
  const eastAsia = inEastAsiaServiceArea(lat, lon);
  switch (id) {
    case 'caiyun':
      return eastAsia ? 1.6 : 1.2;
    case 'qweather':
      return eastAsia ? 1.05 : 0.72;
    case 'nws':
      return inNwsServiceArea(lat, lon) ? 1 : 0.25;
    case 'met-norway':
      return inNordicServiceArea(lat, lon) ? 1 : 0.35;
    case 'open-meteo':
      return 0.3;
    case 'cams':
      return 0.4;
  }
}

/** 主上下文顺序：彩云，其次和风，再是当地官方，最后才是全球模式。 */
export function primaryRank(id: SourceId, lat: number, lon: number): number {
  if (id === 'caiyun') return 0;
  if (id === 'qweather') return 1;
  if (id === 'nws' && inNwsServiceArea(lat, lon)) return 2;
  if (id === 'met-norway' && inNordicServiceArea(lat, lon)) return 2;
  if (id === 'nws' || id === 'met-norway') return 3;
  if (id === 'open-meteo') return 4;
  return 5;
}

export type SourceRole = 'local' | 'official' | 'model';

/** 局地实况会随预报时效变钝；官方网格一直有票；全球模式越往后越该说话。 */
export function sourceRole(id: SourceId, lat: number, lon: number): SourceRole {
  if (id === 'caiyun' || id === 'qweather') return 'local';
  if (id === 'nws' && inNwsServiceArea(lat, lon)) return 'official';
  if (id === 'met-norway' && inNordicServiceArea(lat, lon)) return 'official';
  return 'model';
}

function leadFactor(role: SourceRole, leadHours: number): number {
  const hours = Math.max(0, Math.min(leadHours, 72));
  if (role === 'official') return 1;
  if (role === 'local') return Math.exp(-hours / 18);
  const rise = 1 - Math.exp(-hours / 12);
  return 0.5 + rise * 1.9;
}

/**
 * 这个时效上该给多少票。
 * 区外 MET Norway 是 ECMWF 后处理，不跟 Open-Meteo 一起升权，避免同一家模式投两票。
 */
export function leadWeight(id: SourceId, lat: number, lon: number, leadHours = 0): number {
  const base = sourceWeight(id, lat, lon);
  if (id === 'met-norway' && !inNordicServiceArea(lat, lon)) {
    return base * 0.5 * Math.exp(-Math.max(0, leadHours) / 36);
  }
  return base * leadFactor(sourceRole(id, lat, lon), leadHours);
}

/** 机场观测只校正当前。越远票越少，超过 35 km 不参与。 */
export function observationWeight(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0 || distanceKm > 35) return 0;
  return Math.max(0.15, 0.9 - (distanceKm / 35) * 0.7);
}

export function sourceStatus(id: SourceId, status: SourceStatus['status'], detail?: string, reason?: SourceStatus['reason']): SourceStatus {
  return { id, ...SOURCE_INFO[id], status, ...(detail ? { detail } : {}), ...(reason ? { reason } : {}) };
}
