import { sunTimes } from '@day24/core';
import { WeatherText, type DayPoint, type HourPoint } from '@day24/contract';

const localDate = (iso: string, timezone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(iso));
const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;
const round = (value: number) => Math.round(value * 10) / 10;
const maximum = (values: Array<number | undefined>) => {
  const present = values.filter((value): value is number => value !== undefined);
  return present.length ? Math.max(...present) : undefined;
};

/** 只有逐时数据的国家气象源，在 BFF 内聚合逐日，不把转换责任推给客户端。 */
export function aggregateForecastDays(hours: HourPoint[], lat: number, lon: number, timezone: string): DayPoint[] {
  const groups = new Map<string, HourPoint[]>();
  for (const hour of hours) {
    const date = localDate(hour.at, timezone);
    groups.set(date, [...(groups.get(date) ?? []), hour]);
  }
  return [...groups.entries()].map(([date, points]) => {
    const wettest = [...points].sort((a, b) => (b.precipMm ?? 0) - (a.precipMm ?? 0) || (b.pop ?? 0) - (a.pop ?? 0))[0]!;
    const condition = (wettest.precipMm ?? 0) > 0 ? wettest.condition : points[Math.floor(points.length / 2)]!.condition;
    const sun = sunTimes(new Date(`${date}T12:00:00Z`), lat, lon, timezone);
    const humidity = average(points.flatMap((point) => point.humidity === undefined ? [] : [point.humidity]));
    const cloudCover = average(points.flatMap((point) => point.cloudCover === undefined ? [] : [point.cloudCover]));
    const visibility = average(points.flatMap((point) => point.visibility === undefined ? [] : [point.visibility]));
    const precipValues = points.flatMap((point) => point.precipMm === undefined ? [] : [point.precipMm]);
    const precipMm = precipValues.length ? precipValues.reduce((sum, value) => sum + value, 0) : undefined;
    return {
      date, condition, text: WeatherText[condition],
      min: Math.min(...points.map((point) => point.temperature)), max: Math.max(...points.map((point) => point.temperature)),
      pop: maximum(points.map((point) => point.pop)),
      uvIndexMax: maximum(points.map((point) => point.uvIndex)),
      sunrise: sun.sunrise, sunset: sun.sunset,
      ...(humidity === undefined ? {} : { humidity }),
      ...(cloudCover === undefined ? {} : { cloudCover }),
      ...(visibility === undefined ? {} : { visibility: round(visibility) }),
      windSpeed: Math.max(...points.map((point) => point.windSpeed)),
      ...(wettest.windDirection === undefined ? {} : { windDirection: wettest.windDirection }),
      ...(precipMm === undefined ? {} : { precipMm: round(precipMm) }),
    };
  });
}
