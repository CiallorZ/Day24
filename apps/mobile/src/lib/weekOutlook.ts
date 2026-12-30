import type { DayPoint, Units } from '@day24/contract';
import { forecastDayName, formatPercent } from './format';

export type WeekOutlook = {
  title: string;
  detail: string;
};

const hasValue = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value);

/**
 * 多日页只负责“这段时间怎么安排”，不再重复今日的空气与生活建议。
 * 这里只输出从逐日数据里再加工过的判断，不照抄某一行。
 */
export function buildWeekOutlook(days: readonly DayPoint[], updatedAt: string, tz: string, units: Units = 'metric'): WeekOutlook | null {
  if (days.length < 2) return null;

  const describeDay = (date: string) => {
    const label = forecastDayName(date, new Date(updatedAt), tz);
    return days.length > 7 && label.startsWith('周') ? date.slice(5).replace('-', '/') + ' ' + label : label;
  };
  const wetDays = days.filter((day) => (day.pop ?? 0) >= 0.5);
  const wettest = days.reduce<DayPoint | undefined>((best, day) => {
    const dayPop = day.pop ?? -1;
    const bestPop = best?.pop ?? -1;
    if (dayPop > bestPop) return day;
    if (dayPop < bestPop) return best;
    if (!hasValue(day.precipMm)) return best;
    if (!best || day.precipMm > (best.precipMm ?? 0)) return day;
    return best;
  }, undefined);

  let largestDrop: { index: number; value: number } | null = null;
  for (let index = 1; index < days.length; index += 1) {
    const previous = days[index - 1]!;
    const current = days[index]!;
    if (Date.parse(current.date) - Date.parse(previous.date) !== 86_400_000) continue;
    const drop = current.max - previous.max;
    if (!largestDrop || drop < largestDrop.value) largestDrop = { index, value: drop };
  }

  if (wettest && wetDays.length) {
    const label = describeDay(wettest.date);
    const rain = ['drizzle', 'rain', 'heavyRain', 'thunder'].includes(wettest.condition);
    const event = rain ? '有雨' : ['snow', 'heavySnow'].includes(wettest.condition) ? '下雪' : wettest.condition === 'sleet' ? '有雨夹雪' : '有降水';
    const count = wetDays.length;
    return {
      title: `${label}可能${event}，降水概率 ${formatPercent(wettest.pop!)}。`,
      detail: count > 1
        ? `${count} 天降水风险偏高，${rain ? '出门记得带伞。' : '出行前看看逐时预报。'}`
        : rain ? '出门记得带伞。' : '出行留意路面湿滑。',
    };
  }

  if (largestDrop && largestDrop.value <= (units === 'imperial' ? -7.2 : -4)) {
    const day = days[largestDrop.index]!;
    return {
      title: `${describeDay(day.date)}明显转凉`,
      detail: `当天最高温 ${Math.round(day.max)}°，比前一天低 ${Math.round(-largestDrop.value)}°。`,
    };
  }

  const highs = days.map(day => Math.round(day.max));
  const low = Math.min(...highs);
  const high = Math.max(...highs);
  const warmest = days[highs.indexOf(high)]!;
  return {
    title: low === high ? `每天最高温都在 ${high}° 左右。` : `${describeDay(warmest.date)}最高温可达 ${high}°。`,
    detail: `这 ${days.length} 天里，最低气温约为 ${Math.min(...days.map(day => Math.round(day.min)))}°。`,
  };
}

/** Keep a constant-temperature day visible even at the edge of the shared scale. */
export function temperatureRange(min: number, max: number, floor: number, ceiling: number) {
  const span = ceiling - floor;
  if (span <= 0) return { left: 47, width: 6 };
  const width = Math.min(100, Math.max(6, (max - min) / span * 100));
  const center = ((max + min) / 2 - floor) / span * 100;
  return { left: Math.min(100 - width, Math.max(0, center - width / 2)), width };
}
