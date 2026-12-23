import type { ScreenBundle } from '@day24/contract';

export type WeatherDetailKind = 'minutely' | 'air' | 'life' | 'facts';

export function weatherDetailItems(data: ScreenBundle): WeatherDetailKind[] {
  return [
    data.insights?.minutely ? 'minutely' : null,
    data.air ? 'air' : null,
    data.insights?.lifeIndices.some((item) => item.key !== 'ultraviolet') ? 'life' : null,
    'facts',
  ].filter((item): item is WeatherDetailKind => item !== null);
}
