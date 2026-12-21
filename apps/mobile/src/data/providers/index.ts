import { bffProvider } from './bff';
import { mockProvider } from './mock';
import type { WeatherProvider } from './types';

export type { ScreenRequest, WeatherProvider } from './types';
export { mockProvider, bffProvider };

/**
 * 数据源选择只在这一个地方发生。
 * EXPO_PUBLIC_PROVIDER=bff 时走真数据；默认 mock，保证 clone 下来就能跑。
 */
export const provider: WeatherProvider =
  (process.env.EXPO_PUBLIC_PROVIDER ?? 'mock') === 'bff' ? bffProvider : mockProvider;
