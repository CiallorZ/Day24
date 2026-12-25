import { compassZh } from '@day24/core';
import { ScreenBundle, type DayPoint, type HourPoint, type ScreenBundle as Bundle, type ScreenQuery, type Units, type WeatherCode, type WeatherInsights } from '@day24/contract';
import { buildCaiyunBundle } from './caiyun-bundle.js';
import { buildMetNorwayBundle, fetchMetNorway } from './met-norway.js';
import { buildNwsBundle, fetchNws } from './nws.js';
import { buildOpenMeteoBundle, fetchOpenMeteo, type OpenMeteoData } from './open-meteo.js';
import { buildQweatherBundle, qweatherConfigured } from './qweather-bundle.js';
import { SOURCE_INFO, leadWeight, primaryRank, sourceStatus, type SourceId } from './source-catalog.js';
import { fetchNearestMetar, type MetarObs } from './metar.js';
import type { Env } from './types.js';
import { robustEstimate, roundEstimate, type EstimateResult, type EstimateSample } from './weather-estimator.js';
import { withPrimaryPollutant } from './hj633.js';
import { roundFraction } from './mappers.js';
import { hourPressurePair, metarQnhVote, reduceStationPressure, type PressurePair } from './pressure-reference.js';
import { plausibleUv } from './uv-plausibility.js';
import { clampGust, dropModelVisibility, isWetCondition, reconcileCurrentWeather, reconcileDayBounds, reconcileDayForecast, reconcileMinutelyWithCurrent, reconcileObservedVisibility } from './weather-semantics.js';

type SourcedBundle = { id: SourceId; bundle: Bundle; openMeteo?: OpenMeteoData };
type Row<T> = { id: SourceId; value: T };
type ToleranceKind = 'temperature' | 'speed' | 'precipitation' | 'other';

function localDate(iso: string, format: Intl.DateTimeFormat): string {
  return format.format(new Date(iso));
}

function toleranceFor(kind: ToleranceKind, value: number, units: Units): number {
  if (units === 'metric') return value;
  if (kind === 'temperature') return value * 1.8;
  if (kind === 'speed') return value * 0.621371;
  // precipitation 与 tolerance 入参统一按 mm（或 mm/h）比较，所有源 bundle 的降水字段固定毫米。
  return value;
}

function estimate<T>(rows: Row<T>[], read: (value: T) => number | undefined, tolerance: number, units: Units, lat: number, lon: number, kind: ToleranceKind = 'other', excluded?: ReadonlySet<SourceId>, leadHours = 0, extras: Array<{ source: string; value: number; weight: number }> = []): EstimateResult | null {
  const samples: EstimateSample[] = rows.flatMap((row) => {
    if (excluded?.has(row.id)) return [];
    const value = read(row.value);
    return value === undefined ? [] : [{ source: row.id, value, weight: leadWeight(row.id, lat, lon, leadHours) }];
  });
  for (const extra of extras) {
    if (Number.isFinite(extra.value) && extra.weight > 0) samples.push(extra);
  }
  return robustEstimate(samples, toleranceFor(kind, tolerance, units));
}

function direction(rows: Row<Bundle>[], lat: number, lon: number, leadHours = 0, extra?: { degree: number; weight: number }): number | undefined {
  const vectors = rows.map((row) => {
    const radians = row.value.current.wind.degree * Math.PI / 180;
    const weight = leadWeight(row.id, lat, lon, leadHours);
    return { x: Math.cos(radians) * weight, y: Math.sin(radians) * weight };
  });
  if (extra && extra.weight > 0) {
    const radians = extra.degree * Math.PI / 180;
    vectors.push({ x: Math.cos(radians) * extra.weight, y: Math.sin(radians) * extra.weight });
  }
  if (!vectors.length) return undefined;
  const x = vectors.reduce((sum, vector) => sum + vector.x, 0);
  const y = vectors.reduce((sum, vector) => sum + vector.y, 0);
  return ((Math.round(Math.atan2(y, x) * 180 / Math.PI) % 360) + 360) % 360;
}

function fuseCurrent(primary: SourcedBundle, supplements: SourcedBundle[], nowcastRateMmH?: number, metar?: MetarObs | null): { current: Bundle['current']; temperature?: EstimateResult | null; rejectedCount: number } {
  const rows = [primary, ...supplements].map((source) => ({ id: source.id, value: source.bundle }));
  const current = { ...primary.bundle.current, wind: { ...primary.bundle.current.wind }, precip: { ...primary.bundle.current.precip } };
  const units = primary.bundle.units;
  const { lat, lon } = primary.bundle.place;
  const obs = (value: number | undefined) => value === undefined || !metar?.weight ? [] : [{ source: 'metar', value, weight: metar.weight }];
  const qnh = metarQnhVote(metar?.pressureHpa, metar?.elevationM);
  const results = {
    temperature: estimate(rows, (bundle) => bundle.current.temperature, 3, units, lat, lon, 'temperature', undefined, 0, obs(metar?.temperature)),
    feelsLike: estimate(rows, (bundle) => bundle.current.feelsLike, 3, units, lat, lon, 'temperature'),
    humidity: estimate(rows, (bundle) => bundle.current.humidity, 0.15, units, lat, lon),
    dewPoint: estimate(rows, (bundle) => bundle.current.dewPoint, 3, units, lat, lon, 'temperature', undefined, 0, obs(metar?.dewPoint)),
    pressure: estimate(rows, (bundle) => bundle.current.pressure, 8, units, lat, lon, 'other', undefined, 0, obs(qnh)),
    cloudCover: estimate(rows, (bundle) => bundle.current.cloudCover, 0.35, units, lat, lon),
    visibility: estimate(rows, (bundle) => dropModelVisibility(bundle.current.condition, metar?.visibility, bundle.current.visibility, units), 5, units, lat, lon, 'speed', undefined, 0, obs(metar?.visibility)),
    windSpeed: estimate(rows, (bundle) => bundle.current.wind.speed, 12, units, lat, lon, 'speed', undefined, 0, obs(metar?.windSpeed)),
    windGust: estimate(rows, (bundle) => bundle.current.wind.gust, 15, units, lat, lon, 'speed'),
    precipitation: estimate(rows, (bundle) => bundle.current.precip.mmPerHour, 2, units, lat, lon, 'precipitation'),
  };
  if (results.temperature) current.temperature = roundEstimate(results.temperature.value);
  if (results.feelsLike) current.feelsLike = roundEstimate(results.feelsLike.value);
  if (results.humidity) current.humidity = roundFraction(results.humidity.value);
  if (results.dewPoint) current.dewPoint = roundEstimate(results.dewPoint.value);
  if (results.pressure) current.pressure = roundEstimate(results.pressure.value);
  if (results.cloudCover) current.cloudCover = roundFraction(results.cloudCover.value);
  if (results.visibility) current.visibility = roundEstimate(results.visibility.value);
  if (results.windSpeed) current.wind.speed = roundEstimate(results.windSpeed.value);
  if (results.windGust) current.wind.gust = clampGust(current.wind.speed, roundEstimate(results.windGust.value));
  else if (current.wind.gust !== undefined) current.wind.gust = clampGust(current.wind.speed, current.wind.gust);
  if (results.precipitation) current.precip.mmPerHour = roundEstimate(results.precipitation.value);
  const degree = direction(rows, lat, lon, 0, metar?.windDegree !== undefined ? { degree: metar.windDegree, weight: metar.weight } : undefined);
  if (degree !== undefined) {
    current.wind.degree = degree;
    current.wind.compass = compassZh(degree);
  }

  const openMeteo = supplements.find((source) => source.id === 'open-meteo');
  if (openMeteo?.openMeteo?.air?.current?.uv_index != null) current.uvIndex = openMeteo.bundle.current.uvIndex;
  else if (primary.id === 'caiyun') delete current.uvIndex;
  current.uvIndex = plausibleUv(current.uvIndex, lat, new Date(primary.bundle.updatedAt));
  if (current.uvIndex === undefined) {
    const realUv = supplements.find((source) => source.id !== 'caiyun' && source.bundle.current.uvIndex !== undefined);
    if (realUv?.bundle.current.uvIndex !== undefined) current.uvIndex = realUv.bundle.current.uvIndex;
  }
  const rejectedCount = Object.values(results).reduce((sum, result) => sum + (result?.rejected.length ?? 0), 0);
  return { current: reconcileCurrentWeather(current, units, nowcastRateMmH), temperature: results.temperature, rejectedCount };
}

function voteHourCondition(
  primary: HourPoint,
  rows: Array<{ id: SourceId; value: HourPoint }>,
  lat: number,
  lon: number,
  leadHours: number,
): WeatherCode {
  if (isWetCondition(primary.condition) || rows.length < 2) return primary.condition;
  let wetWeight = 0;
  let totalWeight = 0;
  const wetScores = new Map<WeatherCode, number>();
  for (const row of rows) {
    const weight = leadWeight(row.id, lat, lon, leadHours);
    totalWeight += weight;
    if (!isWetCondition(row.value.condition)) continue;
    wetWeight += weight;
    wetScores.set(row.value.condition, (wetScores.get(row.value.condition) ?? 0) + weight);
  }
  if (totalWeight <= 0 || wetWeight / totalWeight < 0.6) return primary.condition;
  return [...wetScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? primary.condition;
}

function civilDayHours(
  primary: SourcedBundle,
  supplements: SourcedBundle[],
  fusedHours: HourPoint[],
  observedDay: string,
  dayFormat: Intl.DateTimeFormat,
): HourPoint[] {
  const byTime = new Map<number, HourPoint>();
  const consider = (hour: HourPoint, overwrite = false) => {
    if (localDate(hour.at, dayFormat) !== observedDay) return;
    const key = Date.parse(hour.at);
    if (overwrite || !byTime.has(key)) byTime.set(key, hour);
  };
  for (const hour of primary.bundle.todayHours ?? []) consider(hour);
  for (const source of supplements) {
    for (const hour of source.bundle.todayHours ?? []) consider(hour);
  }
  for (const hour of fusedHours) consider(hour, true);
  return [...byTime.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 25);
}

function fuseHours(primary: SourcedBundle, supplements: SourcedBundle[]): HourPoint[] {
  const units = primary.bundle.units;
  const { lat, lon } = primary.bundle.place;
  const available = supplements.map((source) => ({ ...source, hours: new Map(source.bundle.hours.map((hour) => [Date.parse(hour.at), hour])) }));
  const openMeteo = supplements.find((source) => source.id === 'open-meteo');
  const uvTimes = new Map((openMeteo?.openMeteo?.air?.hourly?.time ?? []).map((time, index) => [time, openMeteo?.openMeteo?.air?.hourly?.uv_index?.[index]]));
  const observedMs = Date.parse(primary.bundle.current.observedAt);
  return primary.bundle.hours.map((hour) => {
    const lead = Math.max(0, (Date.parse(hour.at) - observedMs) / 3_600_000);
    const rows = [{ id: primary.id, value: hour }, ...available.flatMap((source) => {
      const match = source.hours.get(Date.parse(hour.at));
      return match ? [{ id: source.id, value: match }] : [];
    })];
    const vote = (read: (point: HourPoint) => number | undefined, tolerance: number, kind: ToleranceKind = 'other', excluded?: ReadonlySet<SourceId>) => estimate(rows, read, tolerance, units, lat, lon, kind, excluded, lead);
    const temperature = vote((point) => point.temperature, 3, 'temperature');
    const feelsLike = vote((point) => point.feelsLike, 3, 'temperature');
    const pop = vote((point) => point.pop, 0.35, 'other', new Set<SourceId>(['met-norway']));
    const precipitation = vote((point) => point.precipMm, 2, 'precipitation');
    const windSpeed = vote((point) => point.windSpeed, 12, 'speed');
    const humidity = vote((point) => point.humidity, 0.2);
    const pressure = vote((point) => point.pressure && point.pressure > 0 ? point.pressure : undefined, 8);
    const cloudCover = vote((point) => point.cloudCover, 0.35);
    const visibility = vote((point) => point.visibility && point.visibility > 0 ? point.visibility : undefined, 5, 'speed');
    const uvIndex = uvTimes.get(Date.parse(hour.at) / 1000);
    const condition = voteHourCondition(hour, rows, lat, lon, lead);
    return {
      ...hour,
      condition,
      ...(temperature ? { temperature: roundEstimate(temperature.value) } : {}),
      ...(feelsLike ? { feelsLike: roundEstimate(feelsLike.value) } : {}),
      ...(pop ? { pop: roundFraction(pop.value) } : {}),
      ...(precipitation ? { precipMm: roundEstimate(precipitation.value) } : {}),
      ...(windSpeed ? { windSpeed: roundEstimate(windSpeed.value) } : {}),
      ...(humidity ? { humidity: roundFraction(humidity.value) } : {}),
      ...(pressure ? { pressure: roundEstimate(pressure.value) } : {}),
      ...(cloudCover ? { cloudCover: roundFraction(cloudCover.value) } : {}),
      ...(visibility ? { visibility: roundEstimate(visibility.value) } : {}),
      ...(plausibleUv(uvIndex ?? undefined, primary.bundle.place.lat, new Date(hour.at)) !== undefined ? { uvIndex: plausibleUv(uvIndex ?? undefined, primary.bundle.place.lat, new Date(hour.at)) } : {}),
    };
  });
}

function fuseDays(primary: SourcedBundle, supplements: SourcedBundle[]): DayPoint[] {
  const units = primary.bundle.units;
  const { lat, lon } = primary.bundle.place;
  const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: primary.bundle.place.tz });
  const available = supplements.map((source) => ({ ...source, days: new Map(source.bundle.days.map((day) => [day.date, day])) }));
  const observedDay = dayFormat.format(new Date(primary.bundle.current.observedAt));
  const days = primary.bundle.days.map((day) => {
    const lead = Math.max(0, Math.round((Date.parse(`${day.date}T00:00:00Z`) - Date.parse(`${observedDay}T00:00:00Z`)) / 86_400_000)) * 24 + 12;
    const rows = [{ id: primary.id, value: day }, ...available.flatMap((source) => {
      const match = source.days.get(day.date);
      return match ? [{ id: source.id, value: match }] : [];
    })];
    const vote = (read: (point: DayPoint) => number | undefined, tolerance: number, kind: ToleranceKind = 'other', excluded?: ReadonlySet<SourceId>) => estimate(rows, read, tolerance, units, lat, lon, kind, excluded, lead);
    const min = vote((point) => point.min, 3, 'temperature');
    const max = vote((point) => point.max, 3, 'temperature');
    const pop = vote((point) => reconcileDayForecast(point).pop, 0.35, 'other', new Set<SourceId>(['met-norway']));
    const precipitation = vote((point) => point.precipMm, 2, 'precipitation');
    const windSpeed = vote((point) => point.windSpeed, 12, 'speed');
    const openMeteo = available.find((source) => source.id === 'open-meteo');
    const dailyIndex = openMeteo?.openMeteo?.forecast.daily.time.findIndex((time) => dayFormat.format(new Date(time * 1000)) === day.date);
    const gustMissing = dailyIndex !== undefined && dailyIndex >= 0 && openMeteo?.openMeteo?.forecast.daily.wind_gusts_10m_max[dailyIndex] == null;
    const windGust = vote((point) => point.windGust, 15, 'speed', gustMissing ? new Set<SourceId>(['open-meteo']) : undefined);
    const uvIndexMax = openMeteo?.days.get(day.date)?.uvIndexMax
      ?? (primary.id === 'caiyun' ? undefined : day.uvIndexMax)
      ?? supplements.find((source) => source.id !== 'caiyun')?.bundle.days.find((item) => item.date === day.date)?.uvIndexMax;
    const fused = reconcileDayForecast(
      day,
      rows.map((row) => ({ id: row.id, weight: leadWeight(row.id, lat, lon, lead), value: row.value })),
      pop?.value,
      precipitation?.value,
    );
    const { uvIndexMax: _ignoredUv, ...fusedRest } = fused;
    return {
      ...fusedRest,
      ...(min ? { min: roundEstimate(min.value) } : {}),
      ...(max ? { max: roundEstimate(max.value) } : {}),
      ...(precipitation ? { precipMm: roundEstimate(precipitation.value) } : {}),
      ...(windSpeed ? { windSpeed: roundEstimate(windSpeed.value) } : {}),
      ...(windGust ? { windGust: clampGust(windSpeed?.value ?? day.windSpeed ?? 0, roundEstimate(windGust.value)) } : day.windGust !== undefined && day.windSpeed !== undefined ? { windGust: clampGust(day.windSpeed, day.windGust) } : {}),
      ...(plausibleUv(uvIndexMax, primary.bundle.place.lat, new Date(`${day.date}T04:00:00Z`)) === undefined ? {} : { uvIndexMax: plausibleUv(uvIndexMax, primary.bundle.place.lat, new Date(`${day.date}T04:00:00Z`)) }),
    };
  });
  const dates = new Set(days.map((day) => day.date));
  for (const source of supplements) {
    for (const day of source.bundle.days) {
      if (!dates.has(day.date)) {
        days.push(reconcileDayForecast(day));
        dates.add(day.date);
      }
    }
  }
  return days.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 10);
}

function minutelyRank(source: SourcedBundle): number {
  const minutely = source.bundle.insights?.minutely;
  if (!minutely?.precipitation.length) return 9;
  if (minutely.source === 'caiyun' || (!minutely.source && source.id === 'caiyun')) return 0;
  if (minutely.source === 'qweather' || (!minutely.source && source.id === 'qweather')) return 1;
  if (minutely.source === 'open-meteo' || (!minutely.source && source.id === 'open-meteo')) return 2;
  return 3;
}

function currentPressurePair(openMeteo?: OpenMeteoData): PressurePair | undefined {
  if (!openMeteo) return undefined;
  return {
    ...(openMeteo.forecast.current.pressure_msl === undefined ? {} : { pressureMsl: openMeteo.forecast.current.pressure_msl }),
    ...(openMeteo.forecast.current.surface_pressure === undefined ? {} : { surfacePressure: openMeteo.forecast.current.surface_pressure }),
  };
}

function reduceCaiyunBundle(bundle: Bundle, openMeteo: OpenMeteoData | undefined, elevationM: number | undefined): Bundle {
  const pair = currentPressurePair(openMeteo);
  const currentPressure = bundle.current.pressure === undefined ? undefined : reduceStationPressure({
    stationHpa: bundle.current.pressure,
    stationTempC: bundle.units === 'imperial' ? (bundle.current.temperature - 32) / 1.8 : bundle.current.temperature,
    elevationM,
    pair,
  });
  const hours = bundle.hours.map((hour) => {
    if (hour.pressure === undefined) return hour;
    const hourPair = hourPressurePair(openMeteo?.forecast.hourly, Date.parse(hour.at)) ?? pair;
    return {
      ...hour,
      pressure: reduceStationPressure({
        stationHpa: hour.pressure,
        stationTempC: bundle.units === 'imperial' ? (hour.temperature - 32) / 1.8 : hour.temperature,
        elevationM,
        pair: hourPair,
      }),
    };
  });
  return {
    ...bundle,
    current: currentPressure === undefined ? bundle.current : { ...bundle.current, pressure: currentPressure },
    hours,
    todayHours: bundle.todayHours?.map((hour) => hours.find((item) => item.at === hour.at) ?? hour),
  };
}

function withReducedPressures(primary: SourcedBundle, supplements: SourcedBundle[]): { primary: SourcedBundle; supplements: SourcedBundle[] } {
  const openMeteo = [primary, ...supplements].find((source) => source.openMeteo)?.openMeteo;
  const elevationM = openMeteo?.forecast.elevation;
  const mapSource = (source: SourcedBundle): SourcedBundle => source.id === 'caiyun'
    ? { ...source, bundle: reduceCaiyunBundle(source.bundle, openMeteo, elevationM) }
    : source;
  return { primary: mapSource(primary), supplements: supplements.map(mapSource) };
}

export function fuseBundleSources(primary: SourcedBundle, supplements: SourcedBundle[], metar?: MetarObs | null): Bundle {
  const reduced = withReducedPressures(primary, supplements);
  primary = reduced.primary;
  supplements = reduced.supplements;
  const sources = [primary, ...supplements];
  const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: primary.bundle.place.tz });
  const observedDay = localDate(primary.bundle.current.observedAt, dayFormat);
  const minutelySource = [...sources].sort((left, right) => minutelyRank(left) - minutelyRank(right)).find((source) => minutelyRank(source) < 9);
  const rawMinutely = minutelySource?.bundle.insights?.minutely;
  const current = fuseCurrent(primary, supplements, rawMinutely?.precipitation[0], metar);
  current.current = reconcileObservedVisibility(current.current, metar?.visibility, primary.bundle.units);
  const minutely = reconcileMinutelyWithCurrent(rawMinutely, current.current, primary.bundle.units);
  const hours = fuseHours(primary, supplements);
  const todayHours = civilDayHours(primary, supplements, hours, observedDay, dayFormat);
  const days = reconcileDayBounds(fuseDays(primary, supplements), todayHours, current.current, primary.bundle.place.tz);
  const alerts = [...new Map(sources.flatMap((source) => source.bundle.alerts).map((alert) => [alert.id, alert])).values()];
  const openMeteo = supplements.find((source) => source.id === 'open-meteo') ?? (primary.id === 'open-meteo' ? primary : undefined);
  const airCarrier = sources.find((source) => source.id === 'caiyun' && source.bundle.air)
    ?? sources.find((source) => source.id === 'qweather' && source.bundle.air)
    ?? sources.find((source) => source.bundle.air);
  const air = withPrimaryPollutant(airCarrier?.bundle.air ?? null);
  const temperatureSpreadC = current.temperature ? roundEstimate(current.temperature.spread / (primary.bundle.units === 'imperial' ? 1.8 : 1)) : null;
  const agreement: NonNullable<WeatherInsights['fusion']>['agreement'] = temperatureSpreadC === null ? undefined : temperatureSpreadC <= 1.5 ? 'consistent' : temperatureSpreadC <= 3 ? 'mixed' : 'divergent';
  const confidence = sources.length === 1
    ? primary.id === 'caiyun' || primary.id === 'qweather' ? 'single-source' : 'fallback'
    : (current.temperature?.rejected.length ?? 0) > 0 || (temperatureSpreadC ?? 0) > 3 ? 'review'
      : (current.temperature?.sampleCount ?? 0) >= 3 ? 'high' : 'medium';
  const lifeIndices = primary.bundle.insights?.lifeIndices?.length
    ? primary.bundle.insights.lifeIndices
    : supplements.find((source) => source.bundle.insights?.lifeIndices?.length)?.bundle.insights?.lifeIndices ?? [];
  return ScreenBundle.parse({
    ...primary.bundle, current: current.current, hours, days, alerts,
    todayHours,
    air,
    attribution: { text: `${sources.map((source) => SOURCE_INFO[source.id].name).join(' · ')}${metar ? ' · 机场观测' : ''}`, url: SOURCE_INFO[primary.id].url },
    insights: {
      ...primary.bundle.insights,
      ...(minutely ? { minutely } : {}),
      lifeIndices,
      airTrend: airCarrier?.bundle.insights?.airTrend?.length ? airCarrier.bundle.insights.airTrend : openMeteo?.bundle.insights?.airTrend ?? [],
      coverage: {
        ...(primary.bundle.insights?.coverage ?? { minutelyAvailable: false, alertsAvailable: false }),
        minutelyAvailable: Boolean(minutely),
        alertsAvailable: alerts.length > 0 || sources.some((source) => source.bundle.insights?.coverage.alertsAvailable),
        hourlyCount: hours.length, dailyCount: days.length,
      },
      sources: sources.map((source, index) => sourceStatus(source.id, index === 0 ? 'used' : 'fallback')),
      fusion: {
        confidence, temperatureSpreadC,
        sourceCount: current.temperature?.sampleCount ?? 0,
        rejectedCount: current.rejectedCount,
        ...(agreement ? { agreement } : {}),
      },
    },
  });
}

/** 保留给现有双源测试与调用方，新的生产链路使用 fuseBundleSources。 */
export function fuseBundles(primary: Bundle, secondary: Bundle, secondaryData?: OpenMeteoData): Bundle {
  return fuseBundleSources({ id: 'caiyun', bundle: primary }, [{ id: 'open-meteo', bundle: secondary, openMeteo: secondaryData }]);
}

export async function buildFusedBundle(env: Env, query: ScreenQuery, name: string): Promise<Bundle> {
  const ids = ['qweather', 'caiyun', 'open-meteo', 'met-norway', 'nws'] as const;
  const requests = [
    qweatherConfigured(env) ? buildQweatherBundle(env, query, name).then((bundle) => ({ id: 'qweather', bundle }) satisfies SourcedBundle) : Promise.resolve(null),
    buildCaiyunBundle(env, query, name).then((bundle) => ({ id: 'caiyun', bundle }) satisfies SourcedBundle),
    fetchOpenMeteo(query).then((data) => ({ id: 'open-meteo', bundle: buildOpenMeteoBundle(data, query, name), openMeteo: data }) satisfies SourcedBundle),
    fetchMetNorway(query, env.PUBLIC_API_CONTACT).then((data) => ({ id: 'met-norway', bundle: buildMetNorwayBundle(data, query, name) }) satisfies SourcedBundle),
    fetchNws(query, env.PUBLIC_API_CONTACT).then((data) => data ? ({ id: 'nws', bundle: buildNwsBundle(data, query, name) }) satisfies SourcedBundle : null),
  ] as const;
  const metarPromise = fetchNearestMetar(query.lat, query.lon, query.units, env.PUBLIC_API_CONTACT);
  const results = await Promise.allSettled(requests);
  const metar = await metarPromise;
  const available = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
  if (!available.length) {
    const failed = results.find((result) => result.status === 'rejected');
    throw failed?.status === 'rejected' ? failed.reason : new Error('all weather sources unavailable');
  }
  const primary = [...available].sort((left, right) => {
    const rank = primaryRank(left.id, query.lat, query.lon) - primaryRank(right.id, query.lat, query.lon);
    return rank || ids.indexOf(left.id) - ids.indexOf(right.id);
  })[0]!;
  const fused = fuseBundleSources(primary, available.filter((source) => source !== primary), metar);
  fused.days = fused.days.slice(0, Math.max(query.days, primary.bundle.days.length));
  fused.insights!.coverage.dailyCount = fused.days.length;
  const active = new Set(available.map((source) => source.id));
  const minutelySource = fused.insights?.minutely?.source;
  const sources: NonNullable<WeatherInsights['sources']> = ids.map((id, index) => {
    const detail = id === minutelySource && minutelySource === 'open-meteo'
      ? '短时降水按 15 分钟粒度兜底'
      : id === minutelySource && minutelySource === 'qweather'
        ? '短时降水按 5 分钟一段'
        : undefined;
    if (active.has(id)) return sourceStatus(id, id === primary.id ? 'used' : 'fallback', detail);
    const result = results[index]!;
    if (id === 'qweather' && !qweatherConfigured(env)) return sourceStatus(id, 'unavailable', '服务端未配置 JWT 凭据', 'not-configured');
    if (result.status === 'fulfilled' && result.value === null) return sourceStatus(id, 'unavailable', '当前位置不在覆盖范围', 'out-of-coverage');
    if (id === 'caiyun' && !env.CAIYUN_APP_KEY && !env.CAIYUN_TOKEN) return sourceStatus(id, 'unavailable', '服务端未配置凭据', 'not-configured');
    if (result.status === 'rejected') console.warn(`weather source ${id} failed`, result.reason instanceof Error ? result.reason.message : String(result.reason));
    return sourceStatus(id, 'unavailable', '请求失败或数据无效', 'request-failed');
  });
  const openMeteo = available.find((source) => source.id === 'open-meteo');
  sources.push(sourceStatus('cams', openMeteo?.openMeteo?.air?.current ? 'fallback' : 'unavailable', openMeteo?.openMeteo?.air?.current ? undefined : '空气与紫外线接口未返回', openMeteo?.openMeteo?.air?.current ? undefined : 'partial'));
  fused.insights = {
    ...fused.insights,
    lifeIndices: fused.insights?.lifeIndices ?? [],
    airTrend: fused.insights?.airTrend ?? [],
    coverage: fused.insights!.coverage,
    sources,
  };
  return ScreenBundle.parse(fused);
}
