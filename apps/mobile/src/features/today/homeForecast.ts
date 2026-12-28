import type { HourPoint, ScreenBundle } from '@day24/contract';
import { activeAlerts } from '../../lib/alertCenter';

const hourMs = 3600_000;
export function localDay(now: Date, tz: string) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)?.value).join('-');
}

export function forecastDayName(date: string, now: Date, tz: string) {
  const today = localDay(now, tz);
  if (date === today) return '今天';
  if (Date.parse(date) - Date.parse(today) === 24 * hourMs) return '明天';
  return '周' + ('日一二三四五六'[new Date(date).getUTCDay()] ?? '—');
}

export function alertAge(issuedAt: string, now: Date) {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(issuedAt)) / 60_000));
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return '刚刚更新';
  return (minutes < 60 ? minutes + ' 分钟' : Math.floor(minutes / 60) + ' 小时') + '前更新';
}

/** 只绘制当前小时及以后的记录。缺测时留空，不连接跨缺口的温度。 */
export function hourlyPlot(points: HourPoint[], now: Date) {
  const hours = points.filter(h => {
    const delta = Date.parse(h.at) - now.getTime();
    return delta > -hourMs && delta < 24 * hourMs;
  }).slice(0, 24);
  if (!hours.length) return [];
  const min = Math.min(...hours.map(h => h.temperature));
  const max = Math.max(...hours.map(h => h.temperature));
  return hours.map((hour, index) => ({
    hour,
    fraction: min === max ? 0.5 : (max - hour.temperature) / (max - min),
    connected: index > 0 && Date.parse(hour.at) - Date.parse(hours[index - 1]!.at) === hourMs,
  }));
}

/** 降水数组代表一段段时间。过期、缺测和部分覆盖都不能推断未来两小时无雨。 */
export function rainWindow(data: ScreenBundle, now: Date) {
  const raw = data.insights?.minutely;
  const step = raw?.stepMinutes ?? 1;
  const age = Math.max(0, Math.floor((now.getTime() - Date.parse(data.updatedAt)) / 60000));
  const offset = Math.floor(age / step);
  const rates = raw?.precipitation.slice(offset, offset + Math.ceil(120 / step)) ?? [];
  const minutes = Math.min(120, rates.length * step - age % step);
  const wet = rates.some(rate => rate > 0) || (data.current.precip.mmPerHour ?? 0) > 0
    || ['rain', 'heavyRain', 'sleet', 'drizzle', 'snow', 'heavySnow', 'thunder'].includes(data.current.condition);
  const complete = minutes >= 120;
  const caution = activeAlerts(data.alerts, now).length > 0 || data.current.wind.scale >= 6
    || (data.air?.aqi ?? 0) > 100 || ['dust', 'fog', 'haze'].includes(data.current.condition);
  if (minutes <= 0 || rates.some(rate => !Number.isFinite(rate) || rate < 0) || !Number.isFinite(age) || age > 60 || data.insights?.coverage.minutelyAvailable === false) {
    return { title: '短时降水暂缺', hint: '查看逐时降水概率', rates: [], dry: false };
  }
  const span = minutes === 120 ? '2 小时' : minutes + ' 分钟';
  const dry = !wet && rates.every(rate => rate === 0);
  const title = dry ? span + '内无降雨' : rates.every(rate => rate === 0) ? '当前有降水'
    : (offset === 0 && raw?.description) || span + '内有降水';
  const hint = !dry ? '出行留意路面湿滑' : !complete ? '请留意后续雨情' : caution ? '出行前留意天气变化' : '放心出行吧';
  return { title, hint, rates, dry };
}
