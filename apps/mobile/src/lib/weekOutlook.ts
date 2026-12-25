import type { DayPoint } from '@day24/contract';
import { dayLabel } from './format';

export type WeekOutlook = {
  title: string;
  detail: string;
};

const hasValue = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value);

/**
 * 多日页只负责“这段时间怎么安排”，不再重复今日的空气与生活建议。
 * 这里只输出从逐日数据里再加工过的判断，不照抄某一行。
 */
export function buildWeekOutlook(days: readonly DayPoint[], updatedAt: string, tz: string): WeekOutlook | null {
  if (days.length < 2) return null;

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
    const drop = current.max - previous.max;
    if (!largestDrop || drop < largestDrop.value) largestDrop = { index, value: drop };
  }

  if (wetDays.length >= 3) {
    const day = wettest && (wettest.pop ?? 0) >= 0.5 ? wettest : wetDays[0]!;
    return {
      title: `${dayLabel(day.date, updatedAt, tz)}前后雨水最明显，出门常备一把伞。`,
      detail: '这段时间雨水偏多，路面湿滑时把脚步放慢一点。',
    };
  }

  if (wetDays.length > 0) {
    const day = wettest && (wettest.pop ?? 0) >= 0.5 ? wettest : wetDays[0]!;
    return {
      title: `${dayLabel(day.date, updatedAt, tz)}可能有雨，伞放在门口更安心。`,
      detail: '其余时间适合安排户外活动，出门前再看一眼逐时预报。',
    };
  }

  if (largestDrop && largestDrop.value <= -4) {
    const day = days[largestDrop.index]!;
    return {
      title: `${dayLabel(day.date, updatedAt, tz)}会明显转凉，早晚多带一件。`,
      detail: '白天和夜里的体感差得多，薄外套比短袖更稳妥。',
    };
  }

  return {
    title: '这段时间天气起伏不大，按平常的节奏出门就好。',
    detail: '没有明显降水时，记得把水杯带在身边。',
  };
}
