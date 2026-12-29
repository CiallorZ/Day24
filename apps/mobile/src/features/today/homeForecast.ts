import type { HourPoint, ScreenBundle } from '@day24/contract';
import { activeAlerts } from '../../lib/alertCenter';

const hourMs = 3600_000;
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
  const remainder = age % step;
  const rates = raw?.precipitation.slice(offset, offset + Math.ceil((120 + remainder) / step)) ?? [];
  const minutes = Math.min(120, rates.length * step - remainder);
  const wetNow = (data.current.precip.mmPerHour ?? 0) > 0
    || ['rain', 'heavyRain', 'sleet', 'drizzle', 'snow', 'heavySnow', 'thunder'].includes(data.current.condition);
  const complete = minutes >= 120;
  const caution = activeAlerts(data.alerts, now).length > 0 || data.current.wind.scale >= 6
    || (data.air?.aqi ?? 0) > 100 || ['dust', 'fog', 'haze'].includes(data.current.condition);
  if (minutes <= 0 || rates.some(rate => !Number.isFinite(rate) || rate < 0) || !Number.isFinite(age) || age > 60 || data.insights?.coverage.minutelyAvailable === false) {
    return { title: '降水预报暂缺', hint: '', rates: [], minutes: 0, dry: false };
  }
  const span = minutes === 120 ? '2 小时' : minutes + ' 分钟';
  const dry = !wetNow && rates.every(rate => rate === 0);
  const firstWet = rates.findIndex(rate => rate > 0);
  const title = dry ? span + '内无降雨' : wetNow ? '当前有降水'
    : firstWet > 0 ? '约 ' + (firstWet * step - remainder) + ' 分钟后有降水' : span + '内有降水';
  const hint = !dry ? '路面可能湿滑，出行慢些' : !complete ? '更晚的时段可看逐小时预报' : caution ? '出行前留意天气变化' : '放心出行吧';
  // 预报值覆盖整个采样区间，末点对应区间末尾，首段扣除已过去的时间。
  const curve = dry ? rates : Array.from({ length: minutes + 1 }, (_, i) =>
    rates[Math.floor((Math.min(i, minutes - 1) + remainder) / step)]!);
  return { title, hint, rates: curve, minutes, dry, showHint: !dry || !complete || caution };
}

/** 首页只提示正在发生或一小时内即将出现的降水。常规预报与微量痕迹不占据留白。 */
export function rainNotice(rain: ReturnType<typeof rainWindow>, data: ScreenBundle): string | null {
  if (rain.dry || !rain.minutes) return null;
  const nowWet = (data.current.precip.mmPerHour ?? 0) >= 0.1
    || ['rain', 'heavyRain', 'sleet', 'drizzle', 'snow', 'heavySnow'].includes(data.current.condition);
  if (nowWet) return '当前有降水';
  const first = rain.rates.slice(0, Math.min(61, rain.minutes)).findIndex(v => v >= 0.1);
  if (first < 0) return null;
  return first ? '约 ' + first + ' 分钟后有降水' : '附近有降水';
}

/** 首屏给三天预报和浮动导航预留位置。矮屏、大字号下优先保证内容自然展开。 */
export function forecastTop(availableHeight: number, bottom: number) {
  return Math.max(0, Math.min(620, availableHeight - bottom - 252));
}
