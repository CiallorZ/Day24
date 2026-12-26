import type { ScreenBundle } from '@day24/contract';

export type NoticeItem = {
  id: string;
  text: string;
};

const PRECIP_THRESHOLD = 0.2;

/** 差值（°F 温差）换算回摄氏温差；1e-6 容差吸收华氏往返浮点误差，保证物理等价的阈值判定一致。 */
const EPSILON = 1e-6;

const isWetCondition = (condition: ScreenBundle['current']['condition']) =>
  ['drizzle', 'rain', 'thunder', 'snow', 'sleet', 'heavyRain', 'heavySnow'].includes(condition);

type PrecipKind = 'snow' | 'mixed' | 'rain' | 'unknown';

function precipKind(type: ScreenBundle['current']['precip']['type'], condition?: ScreenBundle['current']['condition']): PrecipKind {
  if (type === 'snow' || condition === 'snow' || condition === 'heavySnow') return 'snow';
  if (type === 'mixed' || type === 'ice' || condition === 'sleet') return 'mixed';
  if (type === 'rain' || condition === 'drizzle' || condition === 'rain' || condition === 'thunder' || condition === 'heavyRain') return 'rain';
  return 'unknown';
}

function precipNoun(kind: PrecipKind): string {
  if (kind === 'snow') return '雪';
  if (kind === 'mixed') return '雨夹雪';
  if (kind === 'rain') return '雨';
  return '降水';
}

function precipIntensityLabel(mmPerHour: number | undefined, kind: PrecipKind): string {
  // mmPerHour 契约固定为 mm/h，不再乘 25.4。
  if (kind === 'snow') {
    if (mmPerHour === undefined) return '降雪';
    if (mmPerHour < 1) return '小雪';
    if (mmPerHour < 4) return '中雪';
    return '大雪';
  }
  if (kind === 'mixed') return '雨夹雪';
  if (mmPerHour === undefined) return '有降水';
  if (kind === 'unknown') return '有降水';
  if (mmPerHour < 1) return '细雨';
  if (mmPerHour < 4) return '小到中雨';
  if (mmPerHour < 8) return '中雨';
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
  const imperial = data.units === 'imperial';
  const toC = (value: number) => (imperial ? (value - 32) / 1.8 : value);
  const deltaC = (value: number) => (imperial ? value / 1.8 : value);
  const low = today?.min ?? (data.todayHours?.length ? Math.min(...data.todayHours.map((hour) => hour.temperature)) : undefined);
  const high = today?.max ?? (todayHours.length ? Math.max(...todayHours.map((hour) => hour.temperature)) : data.current.temperature);
  const swing = low !== undefined ? Math.round(high) - Math.round(low) : undefined;
  const swingC = low !== undefined ? deltaC(high - low) : undefined;
  const feelsDeltaC = deltaC(data.current.feelsLike - data.current.temperature);

  const tempBits = [
    low !== undefined ? `今日 ${Math.round(low)}°–${Math.round(high)}°` : `现在 ${Math.round(data.current.temperature)}°`,
    swing !== undefined && swingC !== undefined && swingC >= 8 - EPSILON ? `温差 ${swing}°` : undefined,
    Math.abs(feelsDeltaC) >= 2 - EPSILON ? `体感 ${Math.round(data.current.feelsLike)}°` : undefined,
  ].filter(Boolean);
  items.push({ id: 'temperature', text: tempBits.join(' · ') });

  const minutely = data.insights?.minutely;
  const step = minutely?.stepMinutes ?? 1;
  // minutely.precipitation 与 mmPerHour 均固定 mm/h。
  const threshold = PRECIP_THRESHOLD;
  const rainingNow = (data.current.precip.mmPerHour ?? 0) >= threshold || isWetCondition(data.current.condition);
  if (rainingNow) {
    const untilDry = minutely ? minutesUntilDry(minutely.precipitation, step, threshold) : undefined;
    const kind = precipKind(data.current.precip.type, data.current.condition);
    const intensity = precipIntensityLabel(data.current.precip.mmPerHour, kind);
    const stop = untilDry === undefined
      ? undefined
      : untilDry === 0
        ? '即将停下'
        : `${formatWait(untilDry, step > 1)}后渐停`;
    items.push({ id: 'rain', text: [`现在${intensity}`, stop].filter(Boolean).join(' · ') });
  } else if (minutely?.precipitation.length) {
    const untilWet = minutesUntilWet(minutely.precipitation, step, threshold);
    if (untilWet !== undefined) {
      const kind = precipKind(data.current.precip.type, data.current.condition);
      const noun = precipNoun(kind);
      items.push({
        id: 'rain',
        text: untilWet === 0 ? `短时将有${noun}` : `${formatWait(untilWet, step > 1)}后可能有${noun}`,
      });
    }
  } else {
    const soon = data.hours.find((hour) => {
      const delta = Date.parse(hour.at) - now.getTime();
      return delta >= -30 * 60_000 && delta <= 6 * 3600_000 && (hour.pop ?? 0) >= 0.4;
    });
    if (soon) items.push({ id: 'rain', text: `接下来几小时可能有${precipNoun(precipKind(data.current.precip.type, soon.condition))}` });
  }

  // 用摄氏半度阈值比较（等价于 Math.round(c) <= 0 / >= 35，但避免 0.5 舍入边界跨单位抖动）。
  if (low !== undefined && toC(low) < 0.5 - EPSILON) {
    items.push({ id: 'freeze', text: `最低 ${Math.round(low)}°，路面可能结冰` });
  }
  if (toC(high) >= 34.5 - EPSILON) {
    items.push({ id: 'heat', text: `最高 ${Math.round(high)}°，午后注意防暑` });
  }

  const laterTemps = data.hours.slice(0, 6).map((hour) => hour.temperature);
  if (laterTemps.length >= 2) {
    const drop = data.current.temperature - Math.min(...laterTemps);
    const rise = Math.max(...laterTemps) - data.current.temperature;
    if (deltaC(drop) >= 5 - EPSILON) items.push({ id: 'drop', text: `几小时内降温约 ${Math.round(drop)}°` });
    else if (deltaC(rise) >= 5 - EPSILON) items.push({ id: 'rise', text: `几小时内升温约 ${Math.round(rise)}°` });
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
