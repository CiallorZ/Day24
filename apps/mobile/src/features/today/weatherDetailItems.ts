import type { ScreenBundle } from '@day24/contract';
import { formatPercent, formatPrecipRate, formatTemp, formatVisibility, formatWind, formatWindFull } from '../../lib/format';

export type WeatherDetailKind = 'air' | 'life' | 'facts';
export type WeatherFact = { label: string; value: string };

export function weatherDetailItems(data: ScreenBundle): WeatherDetailKind[] {
  return [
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
  const wet = imminentRain(data) || (current.precip.mmPerHour ?? 0) > 0 || ['rain', 'heavyRain', 'drizzle', 'snow', 'heavySnow', 'sleet', 'thunder'].includes(current.condition) || next.some(h => (h.pop ?? 0) >= 0.4 || (h.precipMm ?? 0) >= 0.2);
  const dry = !wet && next.length === 6 && next.every(h => h.pop !== undefined && h.pop < 0.2);
  const uv = current.uvIndex;
  const indoor = wet || wind >= 39 || temp >= 32 || temp < 8 || (data.air?.aqi ?? 0) > 100;
  return [
    ['shirt', '穿衣', /严寒|极冷|寒冷/.test(dress) || temp < 8 ? '适宜厚外套' : temp < 19 ? '带件薄外套' : '穿轻便衣物'],
    ['uv', '防晒', uv === undefined ? '指数暂缺' : uv >= 3 ? '注意防晒' : uv === 0 ? '无需防晒' : '紫外线弱'],
    ['activity', '运动', indoor ? '宜室内运动' : '可适量活动'],
    ['car', '洗车', wet || /不宜|不适宜/.test(wash) ? '暂缓洗车' : /适宜/.test(wash) ? '适宜洗车' : '留意雨情'],
    ['umbrella', '雨具', wet ? '记得带伞' : dry ? '不用带伞' : '关注降雨'],
    ['thermometer', '感冒', /不易|少发/.test(cold) ? '不易感冒' : /易发|易感冒/.test(cold) ? '易感冒' : '注意温差'],
    ['wind', '出行', wind >= 39 ? '注意强风' : wet ? '小心路滑' : '留意路况'],
    ['hanger', '晾晒', wet || wind >= 39 ? '宜室内晾晒' : dry ? '可户外晾晒' : '留意雨情'],
    ['humidity', '舒适度', current.humidity === undefined ? '湿度暂缺' : current.humidity < 0.3 ? '室内加湿' : current.humidity > 0.8 ? '注意防潮' : '湿度适中'],
  ] as const;
}

/** 出行只看尚未过去的三小时，缺测不视为零降水。 */
export function travelOutlook(data: ScreenBundle, now: Date) {
  const hours = data.hours.filter(hour => {
    const delta = Date.parse(hour.at) - now.getTime();
    return delta >= 0 && delta <= 3 * 3600_000;
  }).slice(0, 3);
  const { current } = data;
  const wet = imminentRain(data) || (current.precip.mmPerHour ?? 0) >= 0.2
    || hours.some(h => (h.pop ?? 0) >= 0.4 || (h.precipMm ?? 0) >= 0.2);
  const conditions = [current.condition, ...hours.map(h => h.condition)];
  const title = conditions.includes('thunder') ? '有雷雨，尽量避开露天路段'
    : conditions.some(c => c === 'snow' || c === 'heavySnow' || c === 'sleet') ? '有雨雪，出行留足时间'
    : current.wind.scale >= 6 ? '风力较强，尽量少骑行'
    : wet || conditions.some(c => c === 'rain' || c === 'drizzle' || c === 'heavyRain') ? '出门带伞，留意路滑'
    : (current.uvIndex ?? 0) >= 6 ? '阳光强，出门做好遮挡'
    : hours.length === 3 && hours.every(h => h.pop !== undefined && h.pop < 0.2) ? '未来三小时降水可能性小'
    : '出门前留意天气变化';
  return { hours, title };
}

/** 只有连续的逐小时序列才能使用等间距横轴。不把实测之后整段零值画成空气突然转好。 */
export function airTrendForChart(data: ScreenBundle) {
  const trend = data.insights?.airTrend ?? [];
  if (trend.length < 2 || !data.air) return [];
  if (trend.some((p, i) => !Number.isFinite(p.aqi) || p.aqi < 0 ||
    (i > 0 && Date.parse(p.at) - Date.parse(trend[i - 1]!.at) !== 3600_000))) return [];
  if (data.air.aqi > 0 && trend.slice(1).every(p => p.aqi === 0)) return [];
  return trend;
}
