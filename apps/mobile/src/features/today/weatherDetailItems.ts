import type { ScreenBundle } from '@day24/contract';
import { formatPercent, formatPrecipRate, formatTemp, formatVisibility, formatWind, formatWindFull } from '../../lib/format';

export type WeatherDetailKind = 'minutely' | 'air' | 'life' | 'facts';
export type WeatherFact = { label: string; value: string };

export function weatherDetailItems(data: ScreenBundle): WeatherDetailKind[] {
  return [
    data.insights?.minutely ? 'minutely' : null,
    data.air ? 'air' : null,
    'life',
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

export function imminentRain(data: ScreenBundle) {
  return data.insights?.minutely?.precipitation.some(rate => rate >= 0.2) ?? false;
}

export function lifeTiles(data: ScreenBundle) {
  const { current, hours, insights } = data;
  const value = (key: string) => insights?.lifeIndices.find(item => item.key === key)?.description ?? '';
  const wash = value('carWashing');
  const cold = value('coldRisk');
  const dress = value('dressing');
  const temp = data.units === 'imperial' ? (current.feelsLike - 32) / 1.8 : current.feelsLike;
  const wind = current.wind.speed * (data.units === 'imperial' ? 1.609344 : 1);
  const next = hours.slice(0, 6);
  const wet = imminentRain(data) || (current.precip.mmPerHour ?? 0) > 0 || ['rain', 'drizzle', 'snow', 'sleet', 'thunder'].includes(current.condition) || next.some(h => (h.pop ?? 0) >= 0.4 || (h.precipMm ?? 0) >= 0.2);
  const dry = !wet && next.length === 6 && next.every(h => h.pop !== undefined && h.pop < 0.2);
  const uv = current.uvIndex;
  const indoor = wet || wind >= 39 || temp >= 32 || temp < 0 || (data.air?.aqi ?? 0) > 100;
  return [
    ['layers', '穿衣', /严寒|极冷|寒冷/.test(dress) || temp < 8 ? '宜穿厚外套' : temp < 19 ? '带件薄外套' : '穿轻便衣物'],
    ['uv', '防晒', uv === undefined ? '指数暂缺' : uv >= 3 ? '注意防晒' : '紫外线弱'],
    ['air', '运动', indoor ? '宜室内运动' : '可适量活动'],
    ['drop', '洗车', wet || /不宜|不适宜/.test(wash) ? '暂缓洗车' : /适宜/.test(wash) ? '适宜洗车' : '留意雨情'],
    ['umbrella', '雨具', wet ? '记得带伞' : dry ? '可不带伞' : '关注降雨'],
    ['thermometer', '感冒', /不易|少发/.test(cold) ? '不易感冒' : /易发/.test(cold) ? '较易感冒' : '注意温差'],
    ['wind', '出行', wind >= 39 ? '注意强风' : wet ? '小心路滑' : '留意路况'],
    ['sun', '晾晒', wet || wind >= 39 ? '宜室内晾晒' : dry ? '可户外晾晒' : '留意雨情'],
    ['humidity', '舒适度', current.humidity === undefined ? '湿度暂缺' : current.humidity < 0.3 ? '室内加湿' : current.humidity > 0.8 ? '注意防潮' : '湿度适中'],
  ] as const;
}
