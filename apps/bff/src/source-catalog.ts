import type { WeatherInsights } from '@day24/contract';

export type SourceId = 'caiyun' | 'open-meteo' | 'cams' | 'qweather' | 'met-norway' | 'nws';
export type SourceStatus = NonNullable<WeatherInsights['sources']>[number];

/**
 * 目录权重只是没坐标时的底稿。真正投票用 sourceWeight(lat, lon)：
 * 彩云是主锚，和风是辅锚，其余来源按用户所在区域降权。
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

export function sourceStatus(id: SourceId, status: SourceStatus['status'], detail?: string, reason?: SourceStatus['reason']): SourceStatus {
  return { id, ...SOURCE_INFO[id], status, ...(detail ? { detail } : {}), ...(reason ? { reason } : {}) };
}
