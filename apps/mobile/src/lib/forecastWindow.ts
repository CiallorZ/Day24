import { forecastDayName, localDay, formatClock, formatPercent } from './format';

export function forecastWindow<T>(hours: readonly T[], nowIndex: number) {
  const start = Math.max(0, Math.floor(nowIndex));
  const upcoming = hours.slice(start);
  return {
    upcoming,
    details: upcoming.filter((_, index) => index % 6 === 0).slice(0, 8),
  };
}

export function temperatureAccessibilityLabel(temperatures: readonly number[]) {
  if (!temperatures.length) return undefined;
  return `未来 ${temperatures.length} 小时温度，最低 ${Math.round(Math.min(...temperatures))} 度，最高 ${Math.round(Math.max(...temperatures))} 度`;
}

export function forecastAxis(count: number, width: number, fontScale: number, start: string) {
  const available = width / Math.max(1, fontScale) - (start.length > 5 ? 48 : 0);
  const size = Math.min(count, 5, Math.floor(available / 60));
  if (size < 2) return [];
  // Prefer whole half-days for a full forecast, never label a nonexistent final hour.
  const span = count % (size - 1) === 0 ? count : count - 1;
  return Array.from({ length: size }, (_, i) => {
    const offset = Math.min(count - 1, Math.round(i * span / (size - 1)));
    return i === 0 ? start : offset + ' 小时后';
  });
}

export function forecastTime(at: string, now: Date, tz: string, hour12: boolean) {
  const date = localDay(new Date(at), tz);
  return forecastDayName(date, now, tz) + ' ' + formatClock(at, tz, hour12);
}

export type RainHour = { at: string; pop?: number };

export function rainSeries(hours: readonly RainHour[]) {
  const values = hours.map(hour => hour.pop === undefined ? null : Math.round(hour.pop * 100));
  let peak = -1;
  let known = 0;
  let low = 101;
  values.forEach((value, i) => {
    if (value === null) return;
    known++;
    low = Math.min(low, value);
    if (peak < 0 || hours[i]!.pop! > hours[peak]!.pop!) peak = i;
  });
  const complete = known === values.length;
  const flat = peak >= 0 && low === values[peak];
  return { values, peak, known, complete, flat };
}

export function rainSummary(hours: readonly RainHour[], time: (at: string) => string, series = rainSeries(hours)) {
  const { known, peak, flat, complete } = series;
  if (!known) return undefined;
  const hour = hours[peak]!;
  const probability = formatPercent(hour.pop!);
  if (known === 1) return time(hour.at) + ' · ' + probability;
  if (flat) return (complete ? '各时段均为 ' : '已知时段均为 ') + probability;
  return time(hour.at) + ' · 最高 ' + probability;
}

export function rainIndex(x: number, width: number, count: number) {
  return Math.max(0, Math.min(count - 1, Math.floor(x * count / Math.max(1, width))));
}

export const CURVE_INSET = 10;

/** 温度按折线采样点定位，首尾留白不参与均分。 */
export function temperatureIndex(x: number, width: number, count: number) {
  const fraction = (x - CURVE_INSET) / Math.max(1, width - 2 * CURVE_INSET);
  return Math.max(0, Math.min(count - 1, Math.round(fraction * (count - 1))));
}

/** 过期快照或小时缺口不把上一条记录当成当前时段。 */
export function firstForecastIndex(hours: readonly RainHour[], now: Date) {
  const index = hours.findIndex(hour => Date.parse(hour.at) > now.getTime() - 3_600_000);
  return index < 0 ? hours.length : index;
}
