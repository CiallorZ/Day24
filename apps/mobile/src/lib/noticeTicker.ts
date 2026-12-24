import type { ScreenBundle } from '@day24/contract';

export type NoticeItem = {
  id: string;
  text: string;
};

const PRECIP_THRESHOLD = 0.2;

const isWetCondition = (condition: ScreenBundle['current']['condition']) =>
  ['drizzle', 'rain', 'thunder', 'snow', 'sleet', 'heavyRain', 'heavySnow'].includes(condition);

function rainIntensityLabel(mmPerHour: number | undefined, units: ScreenBundle['units']): string {
  if (mmPerHour === undefined) return '有降水';
  const metric = units === 'metric' ? mmPerHour : mmPerHour * 25.4;
  if (metric < 1) return '细雨';
  if (metric < 4) return '小到中雨';
  if (metric < 8) return '中雨';
  return '雨势偏大';
}

function minutesUntilDry(precipitation: number[], stepMinutes: number, threshold: number): number | undefined {
  if (!precipitation.length) return undefined;
  if ((precipitation[0] ?? 0) < threshold) return 0;
  for (let index = 1; index < precipitation.length; index += 1) {
    if ((precipitation[index] ?? 0) < threshold) return index * stepMinutes;
  }
  return precipitation.length * stepMinutes;
}

function minutesUntilWet(precipitation: number[], stepMinutes: number, threshold: number): number | undefined {
  for (let index = 0; index < precipitation.length; index += 1) {
    if ((precipitation[index] ?? 0) >= threshold) return index * stepMinutes;
  }
  return undefined;
}

function formatWait(minutes: number, approx: boolean): string {
  if (minutes <= 0) return '很快';
  if (minutes < 60) return `${approx ? '约 ' : ''}${minutes} 分钟`;
  const hours = Math.round(minutes / 60);
  return `${approx ? '约 ' : ''}${hours} 小时`;
}

export function buildNoticeTicker(data: ScreenBundle, now: Date): NoticeItem[] {
  const items: NoticeItem[] = [];
  const today = data.days[0];
  const todayHours = data.todayHours ?? data.hours;
  const low = todayHours.length ? Math.min(...todayHours.map((hour) => hour.temperature)) : today?.min;
  const high = today?.max ?? (todayHours.length ? Math.max(...todayHours.map((hour) => hour.temperature)) : data.current.temperature);
  const swing = low !== undefined ? Math.round(high) - Math.round(low) : undefined;
  const feelsDelta = data.current.feelsLike - data.current.temperature;

  const tempBits = [
    low !== undefined ? `今日 ${Math.round(low)}°–${Math.round(high)}°` : `现在 ${Math.round(data.current.temperature)}°`,
    swing !== undefined && swing >= 8 ? `温差 ${swing}°` : undefined,
    Math.abs(feelsDelta) >= 2 ? `体感 ${Math.round(data.current.feelsLike)}°` : undefined,
  ].filter(Boolean);
  items.push({ id: 'temperature', text: tempBits.join(' · ') });

  const minutely = data.insights?.minutely;
  const step = minutely?.stepMinutes ?? 1;
  const threshold = data.units === 'metric' ? PRECIP_THRESHOLD : PRECIP_THRESHOLD / 25.4;
  const rainingNow = (data.current.precip.mmPerHour ?? 0) >= threshold || isWetCondition(data.current.condition);
  if (rainingNow) {
    const untilDry = minutely ? minutesUntilDry(minutely.precipitation, step, threshold) : undefined;
    const intensity = rainIntensityLabel(data.current.precip.mmPerHour, data.units);
    const stop = untilDry === undefined
      ? undefined
      : untilDry === 0
        ? '即将停下'
        : `${formatWait(untilDry, step > 1)}后渐停`;
    items.push({ id: 'rain', text: [`现在${intensity}`, stop].filter(Boolean).join(' · ') });
  } else if (minutely?.precipitation.length) {
    const untilWet = minutesUntilWet(minutely.precipitation, step, threshold);
    if (untilWet !== undefined) {
      items.push({
        id: 'rain',
        text: untilWet === 0 ? '短时将有降水' : `${formatWait(untilWet, step > 1)}后可能有雨`,
      });
    }
  } else {
    const soon = data.hours.find((hour) => {
      const delta = Date.parse(hour.at) - now.getTime();
      return delta >= -30 * 60_000 && delta <= 6 * 3600_000 && (hour.pop ?? 0) >= 0.4;
    });
    if (soon) items.push({ id: 'rain', text: '接下来几小时可能有雨' });
  }

  if (low !== undefined && Math.round(low) <= 0) {
    items.push({ id: 'freeze', text: `最低 ${Math.round(low)}°，路面可能结冰` });
  }
  if (Math.round(high) >= 35) {
    items.push({ id: 'heat', text: `最高 ${Math.round(high)}°，午后注意防暑` });
  }

  const laterTemps = data.hours.slice(0, 6).map((hour) => hour.temperature);
  if (laterTemps.length >= 2) {
    const drop = data.current.temperature - Math.min(...laterTemps);
    const rise = Math.max(...laterTemps) - data.current.temperature;
    if (drop >= 5) items.push({ id: 'drop', text: `几小时内降温约 ${Math.round(drop)}°` });
    else if (rise >= 5) items.push({ id: 'rise', text: `几小时内升温约 ${Math.round(rise)}°` });
  }

  if (data.current.wind.scale >= 6 || (data.current.wind.gust ?? 0) >= (data.units === 'metric' ? 39 : 24)) {
    items.push({ id: 'wind', text: `${data.current.wind.compass}风 ${data.current.wind.scale} 级，出门留意` });
  }

  const uv = data.current.uvIndex ?? today?.uvIndexMax;
  if (uv !== undefined && uv >= 6) {
    items.push({ id: 'uv', text: `紫外线${uv >= 8 ? '偏强' : '中等偏高'}，记得防晒` });
  }

  const unique = items.filter((item, index) => items.findIndex((other) => other.text === item.text) === index);
  return unique.slice(0, 6);
}

export function shouldRotateNotices(items: readonly NoticeItem[], reducedMotion: boolean): boolean {
  return items.length > 1 && !reducedMotion;
}
