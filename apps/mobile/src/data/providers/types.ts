import type { AqiScale, Place, ScreenBundle, Units, WeatherCode } from '@day24/contract';

export type ScreenRequest = {
  place: Place;
  hours: number;
  days: number;
  units: Units;
  aqiScale: AqiScale;
  signal?: AbortSignal;
  mockWeather?: WeatherCode;
  mockAgeMinutes?: number;
};

/**
 * 数据源契约：BFF 与本地 mock 都实现它。
 * 界面层只认 ScreenBundle —— 换源（和风 / 彩云 / WeatherKit）界面零改动。
 */
export interface WeatherProvider {
  readonly id: 'mock' | 'bff';
  getScreen(req: ScreenRequest): Promise<ScreenBundle>;
  search(query: string, signal?: AbortSignal): Promise<Place[]>;
}
