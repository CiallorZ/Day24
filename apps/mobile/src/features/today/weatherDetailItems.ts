import type { ScreenBundle } from '@day24/contract';
import { formatPercent, formatPrecipRate, formatTemp, formatVisibility, formatWind, formatWindFull } from '../../lib/format';

export type WeatherDetailKind = 'minutely' | 'air' | 'life' | 'facts';
export type WeatherFact = { label: string; value: string };

export function weatherDetailItems(data: ScreenBundle): WeatherDetailKind[] {
  return [
    data.insights?.minutely ? 'minutely' : null,
    data.air ? 'air' : null,
    data.insights?.lifeIndices.some((item) => item.key !== 'ultraviolet') ? 'life' : null,
    'facts',
  ].filter((item): item is WeatherDetailKind => item !== null);
}

/** 风况信息较长，单独占整行；其余读数保持两列网格，避免单位被挤到孤立一行。 */
export function weatherFactDetails(data: ScreenBundle): { wind: WeatherFact; metrics: WeatherFact[] } {
  const wind = {
    label: '风',
    value: `${formatWindFull(data.current.wind.compass, data.current.wind.scale)} · ${formatWind(data.current.wind.speed, data.units)}`,
  };
  const metrics: WeatherFact[] = [
    { label: '相对湿度', value: data.current.humidity === undefined ? '暂缺' : formatPercent(data.current.humidity) },
    { label: '阵风', value: data.current.wind.gust === undefined ? '暂缺' : formatWind(data.current.wind.gust, data.units) },
    { label: '海平面气压', value: data.current.pressure === undefined ? '暂缺' : `${Math.round(data.current.pressure)} hPa` },
    { label: '能见度', value: data.current.visibility === undefined ? '暂缺' : formatVisibility(data.current.visibility, data.units) },
    { label: '云量', value: data.current.cloudCover === undefined ? '暂缺' : formatPercent(data.current.cloudCover) },
    { label: '露点', value: data.current.dewPoint === undefined ? '暂缺' : formatTemp(data.current.dewPoint, data.units) },
  ];
  if (data.current.precip.mmPerHour !== undefined && data.current.precip.mmPerHour > 0) {
    metrics.push({ label: '降水强度', value: formatPrecipRate(data.current.precip.mmPerHour, data.units) });
  }
  return { wind, metrics };
}
