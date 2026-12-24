import type { WeatherInsights } from '@day24/contract';

export type SourceId = 'caiyun' | 'open-meteo' | 'cams' | 'qweather' | 'met-norway' | 'nws';
export type SourceStatus = NonNullable<WeatherInsights['sources']>[number];

export const SOURCE_INFO: Record<SourceId, { name: string; url: string; weight: number }> = {
  caiyun: { name: '彩云天气', url: 'https://caiyunapp.com/', weight: 1 },
  'open-meteo': { name: 'Open-Meteo', url: 'https://open-meteo.com/', weight: 1 / 3 },
  cams: { name: 'Copernicus CAMS', url: 'https://atmosphere.copernicus.eu/', weight: 0.8 },
  'met-norway': { name: 'MET Norway', url: 'https://www.met.no/en/', weight: 0.75 },
  nws: { name: 'NOAA NWS', url: 'https://www.weather.gov/', weight: 0.9 },
  qweather: { name: '和风天气', url: 'https://www.qweather.com/', weight: 1.15 },
};

export function sourceStatus(id: SourceId, status: SourceStatus['status'], detail?: string, reason?: SourceStatus['reason']): SourceStatus {
  return { id, ...SOURCE_INFO[id], status, ...(detail ? { detail } : {}), ...(reason ? { reason } : {}) };
}
