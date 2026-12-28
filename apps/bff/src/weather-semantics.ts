import { WeatherText, type CurrentWeather, type DayPoint, type HourPoint, type Units, type WeatherCode, type WeatherInsights } from '@day24/contract';

/**
 * 有效降水阈值（mm/h）。
 *
 * 0.1 mm/h 是 Open-Meteo 15 分钟模式降水和彩云实况的最小刻度，常由 0.025 mm/15min
 * 的痕迹量凑出来，直接判成「正在下雨」会出现「阴 / 少云」与「当前有小雨」并存。
 * 统一取 0.2 mm/h：低于它视为无明显降水，达到或超过它才进入降水现象、短时描述与推送。
 */
export const PRECIP_THRESHOLD_MM_H = 0.2;

const RAIN: ReadonlySet<WeatherCode> = new Set(['drizzle', 'rain', 'heavyRain', 'thunder']);
const SNOW: ReadonlySet<WeatherCode> = new Set(['snow', 'heavySnow']);
const MIXED: ReadonlySet<WeatherCode> = new Set(['sleet']);
const DRY_SKY: ReadonlySet<WeatherCode> = new Set(['clear', 'clearNight', 'partlyCloudy', 'cloudy', 'overcast', 'unknown']);
const WET_CONDITIONS: ReadonlySet<WeatherCode> = new Set([...RAIN, ...SNOW, ...MIXED]);
/** 雾、霾、沙尘、大风不是降水现象：可以并存微量降水，但不能改写成「正在下雨」。 */
const NON_PRECIP: ReadonlySet<WeatherCode> = new Set(['fog', 'haze', 'dust', 'windy']);

export type MinutelyForecast = NonNullable<WeatherInsights['minutely']>;

function rainIntensityLabel(rateMmPerHour: number): string {
  if (rateMmPerHour >= 16) return '暴雨';
  if (rateMmPerHour >= 8) return '大雨';
  if (rateMmPerHour >= 2.5) return '中雨';
  return '小雨';
}

function snowIntensityLabel(condition: WeatherCode): string {
  return condition === 'heavySnow' ? '强降雪' : condition === 'sleet' ? '雨夹雪' : '雪';
}

function roundRate(value: number): number {
  return Math.round(value * 10) / 10;
}

function toBundleRate(metricMmH: number): number {
  return roundRate(metricMmH);
}

/** 短时「现在」点的现象名：雾霾与微量降水并存时两边都说清楚。 */
export function minutelyNowLabel(current: CurrentWeather, rateMmPerHour: number): string {
  if (current.condition === 'thunder') return current.text;
  if (SNOW.has(current.condition) || MIXED.has(current.condition)) return snowIntensityLabel(current.condition);
  const intensity = rainIntensityLabel(rateMmPerHour);
  if (current.condition === 'fog') return `雾，伴有${intensity}`;
  if (current.condition === 'haze') return `霾，伴有${intensity}`;
  if (current.condition === 'dust') return `沙尘，伴有${intensity}`;
  if (current.condition === 'windy') return `大风，伴有${intensity}`;
  return intensity;
}

export function isRainCode(condition: WeatherCode): boolean {
  return RAIN.has(condition);
}

export function isWetCondition(condition: WeatherCode): boolean {
  return WET_CONDITIONS.has(condition);
}

/** 有效降水阈值固定为 0.2 mm/h；mmPerHour 与 minutely.precipitation 均固定毫米，与显示单位无关。 */
export function precipThresholdForUnits(): number {
  return PRECIP_THRESHOLD_MM_H;
}

/** 达到有效降水阈值时，把「晴 / 少云 / 多云 / 阴 / 未知」按强度升级成对应的降水现象。 */
export function wetConditionForRate(rateMmPerHour: number): WeatherCode {
  if (rateMmPerHour < 2.5) return 'drizzle';
  if (rateMmPerHour < 8) return 'rain';
  return 'heavyRain';
}

/**
 * 统一当前天气现象口径：
 * - 现象明确是雨 / 雪 / 雨夹雪时，`precip.type` 跟现象走；
 * - 现象是晴或多云，但当前或分钟级临近降水达到阈值时，升级为小雨 / 雨 / 强降雨；
 * - 证据不足时保留上游现象，不把 0.1 mm/h 量级的模式噪声写成「小雨」。
 *
 * `nowcastRateMmH` 只接受公制 mm/h（短时降水序列统一为 mm/h），用于让
 * 「现在 · …」与「短时降水：当前有…」共用同一份降水证据。
 */
export function reconcileCurrentWeather(
  current: CurrentWeather,
  _units: Units,
  nowcastRateMmH?: number,
): CurrentWeather {
  // mmPerHour 契约固定为 mm/h，无需按 units 乘除 25.4。
  const observedMetric = current.precip.mmPerHour !== undefined && Number.isFinite(current.precip.mmPerHour)
    ? current.precip.mmPerHour
    : undefined;
  const nowcast = nowcastRateMmH !== undefined && Number.isFinite(nowcastRateMmH) ? Math.max(0, nowcastRateMmH) : undefined;
  const evidence = [observedMetric, nowcast].filter((value): value is number => value !== undefined);
  const peak = evidence.length ? Math.max(...evidence) : undefined;
  const wetNow = peak !== undefined && peak >= PRECIP_THRESHOLD_MM_H;
  const observedWet = observedMetric !== undefined && observedMetric >= PRECIP_THRESHOLD_MM_H;

  let condition = current.condition;
  let text = current.text;
  if (wetNow && DRY_SKY.has(condition)) {
    condition = wetConditionForRate(peak);
    text = WeatherText[condition];
  }

  let type: CurrentWeather['precip']['type'] = 'none';
  if (SNOW.has(condition)) type = 'snow';
  else if (MIXED.has(condition)) type = 'mixed';
  else if (RAIN.has(condition) || (wetNow && !NON_PRECIP.has(condition))) type = 'rain';
  else if (wetNow && NON_PRECIP.has(condition)) type = 'rain';

  let mmPerHour = current.precip.mmPerHour;
  if (wetNow && peak !== undefined && !observedWet) mmPerHour = toBundleRate(peak);

  if (
    condition === current.condition
    && text === current.text
    && type === current.precip.type
    && mmPerHour === current.precip.mmPerHour
  ) return current;
  return { ...current, condition, text, precip: { ...current.precip, mmPerHour, type } };
}

/**
 * 按短时降水序列生成统一口径的短时描述。
 * 当前点达到阈值时只按当前强度命名（可传入实况现象名覆盖），未来开始降雨才取该降水段峰值。
 */
export function describeMinutely(precipitation: number[], stepMinutes: number, currentLabel?: string): string {
  const step = Math.max(1, Math.round(stepMinutes));
  const wet = (index: number) => (precipitation[index] ?? 0) >= PRECIP_THRESHOLD_MM_H;
  const firstDryStart = (from: number): number | undefined => {
    let index = from;
    while (index < precipitation.length) {
      if (wet(index)) {
        index += 1;
        continue;
      }
      let dry = 0;
      while (index + dry < precipitation.length && !wet(index + dry)) dry += 1;
      if (dry * step >= 10) return index;
      index += dry;
    }
    return undefined;
  };
  const firstWetStart = (): number | undefined => {
    let index = 1;
    while (index < precipitation.length) {
      if (!wet(index)) {
        index += 1;
        continue;
      }
      let rain = 0;
      while (index + rain < precipitation.length && wet(index + rain)) rain += 1;
      if (rain * step >= 5) return index;
      index += rain;
    }
    return undefined;
  };

  if (wet(0)) {
    const stop = firstDryStart(0);
    const intensity = currentLabel ?? rainIntensityLabel(precipitation[0] ?? 0);
    return stop === undefined
      ? `当前有${intensity}，未来两小时还会持续。`
      : `当前有${intensity}，预计约 ${stop * step} 分钟后转停。`;
  }
  const startIndex = firstWetStart();
  if (startIndex === undefined) return '未来两小时没有明显降水。';
  const stop = firstDryStart(startIndex);
  const intensity = rainIntensityLabel(Math.max(...precipitation.slice(startIndex, stop ?? precipitation.length)));
  const duration = stop === undefined ? undefined : (stop - startIndex) * step;
  const lead = `预计约 ${startIndex * step} 分钟后开始下${intensity}`;
  return duration === undefined ? `${lead}，可能持续一段时间。` : `${lead}，持续约 ${duration} 分钟。`;
}

/**
 * 实况已判定在下雨时，把短时序列的「现在」点与实况强度对齐并重写描述。
 *
 * 短时降水可能来自另一家模型（例如彩云实况在下雨、Open-Meteo 15 分钟模式首点为 0）。
 * 只放宽、不抹平：实况达到阈值时以实况强度作为「现在」点；实况现象为雨但强度缺测或低于
 * 阈值时以阈值托底，避免首屏出现「现在 · 小雨」与「未来两小时没有明显降水」并存。
 * 雪、雨夹雪等非降雨现象保持原短时序列。
 */
export function reconcileMinutelyWithCurrent(
  minutely: MinutelyForecast | undefined,
  current: CurrentWeather,
  _units: Units,
): MinutelyForecast | undefined {
  if (!minutely || minutely.precipitation.length < 4) return minutely;

  const observedMetric = current.precip.mmPerHour !== undefined && Number.isFinite(current.precip.mmPerHour)
    ? current.precip.mmPerHour
    : undefined;
  const observedWet = observedMetric !== undefined && observedMetric >= PRECIP_THRESHOLD_MM_H;
  const seriesWet = (minutely.precipitation[0] ?? 0) >= PRECIP_THRESHOLD_MM_H;
  const wetCondition = RAIN.has(current.condition) || SNOW.has(current.condition) || MIXED.has(current.condition);
  const obscuringWet = NON_PRECIP.has(current.condition) && (seriesWet || observedWet);

  let precipitation = minutely.precipitation;
  if (!seriesWet && (wetCondition || obscuringWet)) {
    const nowRate = observedWet ? observedMetric : PRECIP_THRESHOLD_MM_H;
    precipitation = [roundRate(nowRate), ...minutely.precipitation.slice(1)];
  }

  const step = Math.max(1, Math.round(minutely.stepMinutes ?? 1));
  const nowRate = precipitation[0] ?? 0;
  const shouldRewrite = nowRate >= PRECIP_THRESHOLD_MM_H || wetCondition || obscuringWet || precipitation !== minutely.precipitation;
  if (!shouldRewrite) return minutely;

  const label = nowRate >= PRECIP_THRESHOLD_MM_H ? minutelyNowLabel(current, nowRate) : undefined;
  const description = describeMinutely(precipitation, step, label);
  if (precipitation === minutely.precipitation && description === minutely.description) return minutely;
  return { ...minutely, precipitation, description };
}

export type DayForecastRow = { id: string; weight: number; value: DayPoint };

function wetConditionSeverity(condition: WeatherCode): number {
  const order: Partial<Record<WeatherCode, number>> = {
    drizzle: 1, rain: 2, snow: 2, sleet: 3, thunder: 3, heavyRain: 4, heavySnow: 4,
  };
  return order[condition] ?? 0;
}

/**
 * 统一日级预报口径：
 * - 单源「降水现象 + 0% 概率」是概率字段与现象字段的冲突，不把 0% 当成确定不下；
 *   该源的概率视为缺测，让其他来源的有效概率参与融合（正的低概率保留原值）。
 * - 融合后降水概率达到 50%（或概率缺测但日降水量达到 1 mm），
 *   而主源白天现象仍是晴/多云时，用给出降水现象的高权重来源升级日现象与文案。
 * - 融合结果若仍是降水现象且概率为 0，则丢弃该 0，不把「小雨 0%」展示给用户。
 */
export function reconcileDayForecast(
  primary: DayPoint,
  rows: DayForecastRow[] = [],
  pop?: number,
  precipMm?: number,
): DayPoint {
  let condition = primary.condition;
  let text = primary.text;
  const wetEvidence = pop !== undefined && Number.isFinite(pop)
    ? pop >= 0.5
    : precipMm !== undefined && Number.isFinite(precipMm) && precipMm >= 1;
  if (!isWetCondition(condition) && wetEvidence) {
    const scores = new Map<WeatherCode, number>();
    for (const row of rows) {
      if (!isWetCondition(row.value.condition)) continue;
      scores.set(row.value.condition, (scores.get(row.value.condition) ?? 0) + row.weight);
    }
    const best = [...scores.entries()].sort((a, b) => b[1] - a[1] || wetConditionSeverity(b[0]) - wetConditionSeverity(a[0]))[0];
    if (best) {
      condition = best[0];
      text = WeatherText[condition];
    }
  }
  const wet = isWetCondition(condition);
  const next: DayPoint = { ...primary, condition, text };
  if (pop !== undefined && Number.isFinite(pop)) {
    if (wet && pop === 0) delete next.pop;
    else next.pop = Math.max(0, Math.min(1, pop));
  } else if (wet && next.pop === 0) {
    delete next.pop;
  }
  return next;
}

const HAZE_VISIBILITY_CAP_KM = 10;
const FOG_VISIBILITY_CAP_KM = 1;

export function visibilityCapKm(condition: WeatherCode, units: Units): number | undefined {
  const cap = condition === 'haze' ? HAZE_VISIBILITY_CAP_KM : condition === 'fog' ? FOG_VISIBILITY_CAP_KM : undefined;
  if (cap === undefined) return undefined;
  return units === 'metric' ? cap : cap / 1.609344;
}

/** 观测能见度已落入霾 10 km / 雾 1 km 上限时，丢掉仍报晴空距离的模式能见度。 */
export function dropModelVisibility(
  condition: WeatherCode,
  observationVisibility: number | undefined,
  modelVisibility: number | undefined,
  units: Units,
): number | undefined {
  if (modelVisibility === undefined) return undefined;
  const cap = visibilityCapKm(condition, units);
  if (cap === undefined || observationVisibility === undefined || !Number.isFinite(observationVisibility)) return modelVisibility;
  if (observationVisibility <= cap && modelVisibility > cap) return undefined;
  return modelVisibility;
}

export function reconcileObservedVisibility(
  current: CurrentWeather,
  observationVisibility: number | undefined,
  units: Units,
): CurrentWeather {
  const cap = visibilityCapKm(current.condition, units);
  if (cap === undefined) return current;
  if (observationVisibility !== undefined && Number.isFinite(observationVisibility) && observationVisibility <= cap) {
    if (current.visibility === undefined || current.visibility > cap) {
      return { ...current, visibility: observationVisibility };
    }
  }
  return current;
}

const DAYTIME_CONDITIONS: ReadonlySet<WeatherCode> = new Set(['haze', 'fog', 'dust', 'drizzle', 'rain', 'heavyRain', 'thunder', 'snow', 'heavySnow', 'sleet']);

/** 日最高覆盖实况与当日逐时；至少 6 小时且 ≥60% 同现象时，日现象跟逐时走。晚上只剩几小时时，用实况避免「少云」盖住白天的霾或雨。 */
export function reconcileDayBounds(
  days: DayPoint[],
  hours: HourPoint[],
  current: CurrentWeather,
  tz: string,
): DayPoint[] {
  const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: tz });
  const today = dayFormat.format(new Date(current.observedAt));
  const byDate = new Map<string, HourPoint[]>();
  for (const hour of hours) {
    const date = dayFormat.format(new Date(hour.at));
    const group = byDate.get(date) ?? [];
    group.push(hour);
    byDate.set(date, group);
  }
  return days.map((day) => {
    const dayHours = byDate.get(day.date) ?? [];
    const temps = [
      ...dayHours.map((hour) => hour.temperature).filter(Number.isFinite),
      ...(day.date === today && Number.isFinite(current.temperature) ? [current.temperature] : []),
    ];
    const next = { ...day };
    if (temps.length) next.max = Math.max(day.max, ...temps);
    if (dayHours.length >= 6) {
      const counts = new Map<WeatherCode, number>();
      for (const hour of dayHours) counts.set(hour.condition, (counts.get(hour.condition) ?? 0) + 1);
      const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
      const winner = ranked[0];
      if (winner && winner[1] / dayHours.length >= 0.6) {
        next.condition = winner[0];
        next.text = WeatherText[winner[0]];
      }
    } else if (day.date === today && DAYTIME_CONDITIONS.has(current.condition) && DRY_SKY.has(next.condition)) {
      next.condition = current.condition;
      next.text = current.text || WeatherText[current.condition];
    }
    return next;
  });
}

export function clampGust(speed: number, gust: number | undefined): number | undefined {
  if (gust === undefined || !Number.isFinite(gust)) return gust;
  if (!Number.isFinite(speed)) return gust;
  return Math.max(gust, speed);
}
