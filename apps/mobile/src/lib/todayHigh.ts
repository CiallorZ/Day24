import type { HourPoint } from '@day24/contract';

type HourTemperature = Pick<HourPoint, 'at' | 'temperature'>;

export type TodayHigh = {
  value: number;
  hour?: HourTemperature;
};

/**
 * 今日最高温以日预报为口径。
 * 夜间逐时数据只覆盖剩余时段时，不能把当前温度误标成全天最高时段；
 * 只有逐时样本按界面取整口径确实达到日最高，才返回对应的时段。
 */
export function resolveTodayHigh({
  dailyMax,
  currentTemperature,
  hours,
}: {
  dailyMax?: number;
  currentTemperature?: number;
  hours: readonly HourTemperature[];
}): TodayHigh {
  const observed = [
    ...hours.map((hour) => hour.temperature).filter(Number.isFinite),
    ...(currentTemperature !== undefined && Number.isFinite(currentTemperature) ? [currentTemperature] : []),
  ];
  const fallback = observed.length ? Math.max(...observed) : 0;
  const hasDailyMax = dailyMax !== undefined && Number.isFinite(dailyMax);
  const value = hasDailyMax ? dailyMax : fallback;
  if (!hasDailyMax) return { value };

  const target = Math.round(value);
  const hour = hours.find((item) => Number.isFinite(item.temperature) && Math.round(item.temperature) === target);
  return hour ? { value, hour } : { value };
}
