import { bffProvider } from './bff';
import { mockProvider } from './mock';
import type { WeatherProvider } from './types';

export type { ScreenRequest, WeatherProvider } from './types';
export { mockProvider, bffProvider };

/**
 * 生产版本只走真实 BFF。Mock 仅供开发环境显式预览天气动效。
 */
const providerName = process.env.EXPO_PUBLIC_PROVIDER ?? 'bff';
if (providerName !== 'bff' && providerName !== 'mock') throw new Error(`unknown weather provider: ${providerName}`);
if (providerName === 'mock' && !__DEV__) throw new Error('mock weather is only available in development builds');

export const provider: WeatherProvider = providerName === 'mock' ? mockProvider : bffProvider;
