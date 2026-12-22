import type { ScreenBundle } from '@day24/contract';

export type WeatherDetailKind = 'minutely' | 'air' | 'life' | 'facts' | 'coverage';

export function weatherDetailItems(data: ScreenBundle): WeatherDetailKind[] {
  return [
    data.insights?.minutely ? 'minutely' : null,
    data.air ? 'air' : null,
    data.insights?.lifeIndices.length ? 'life' : null,
    'facts',
    data.insights ? 'coverage' : null,
  ].filter((item): item is WeatherDetailKind => item !== null);
}
