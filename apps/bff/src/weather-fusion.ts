import { compassZh, windForce } from '@day24/core';
import { MAX_FORECAST_DAYS, ScreenBundle, type DayPoint, type HourPoint, type ScreenBundle as Bundle, type ScreenQuery, type Units, type WeatherCode, type WeatherInsights } from '@day24/contract';
import { buildCaiyunBundle } from './caiyun-bundle.js';
import { buildMetNorwayBundle, fetchMetNorway } from './met-norway.js';
import { buildNwsBundle, fetchNws, nwsLocalObservation } from './nws.js';
import { buildOpenMeteoBundle, fetchOpenMeteo, type OpenMeteoData } from './open-meteo.js';
import { buildQweatherBundle, qweatherConfigured } from './qweather-bundle.js';
import { SOURCE_INFO, leadWeight, primaryRank, sourceStatus, type SourceId } from './source-catalog.js';
import { fetchNearestMetar, type MetarObs } from './metar.js';
import { chooseObservation, stationDistanceKm, type LocalObservation, type ObservationField } from './local-observation.js';
import type { Env } from './types.js';
import { robustEstimate, roundEstimate, type EstimateResult, type EstimateSample } from './weather-estimator.js';
import { withPrimaryPollutant } from './hj633.js';
import { roundFraction } from './mappers.js';
import { hourPressurePair, metarQnhVote, reduceStationPressure, type PressurePair } from './pressure-reference.js';
import { plausibleUv } from './uv-plausibility.js';
import { clampGust, dropModelVisibility, isWetCondition, reconcileCurrentWeather, reconcileDayBounds, reconcileDayForecast, reconcileMinutelyWithCurrent, reconcileObservedVisibility } from './weather-semantics.js';

type SourcedBundle = { id: SourceId; bundle: Bundle; openMeteo?: OpenMeteoData; observation?: LocalObservation };
type Row<T> = { id: SourceId; value: T; spatialWeight?: number };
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

function estimate<T>(rows: Row<T>[], read: (value: T) => number | undefined, tolerance: number, units: Units, lat: number, lon: number, kind: ToleranceKind = 'other', excluded?: ReadonlySet<SourceId>, leadHours = 0, extra?: EstimateSample, anchored = false): EstimateResult | null {
  const samples: EstimateSample[] = rows.flatMap((row) => {
    if (excluded?.has(row.id)) return [];
    const value = read(row.value);
    return value === undefined ? [] : [{ source: row.id, value, weight: leadWeight(row.id, lat, lon, leadHours) * (row.spatialWeight ?? 1) }];
  });
  if (extra) samples.push(extra);
  return robustEstimate(samples, toleranceFor(kind, tolerance, units), anchored ? extra : undefined);
}

function direction(rows: Row<Bundle>[], lat: number, lon: number, leadHours = 0, extra?: { degree: number; weight: number }): number | undefined {
  const vectors = rows.map((row) => {
    const radians = row.value.current.wind.degree * Math.PI / 180;
    const weight = leadWeight(row.id, lat, lon, leadHours) * (row.spatialWeight ?? 1);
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

function fuseCurrent(primary: SourcedBundle, supplements: SourcedBundle[], nowcastRateMmH: number | undefined, metar: MetarObs | null | undefined, now: number) {
  const sources = [primary, ...supplements];
  const current = { ...primary.bundle.current, wind: { ...primary.bundle.current.wind }, precip: { ...primary.bundle.current.precip } };
  const units = primary.bundle.units;
  const { lat, lon } = primary.bundle.place;
  const rows = sources.map((source) => {
    const grid = source.openMeteo?.forecast;
    const offset = grid?.latitude !== undefined && grid.longitude !== undefined
      ? stationDistanceKm(lat, lon, grid.latitude, grid.longitude) : 0;
    // 格点中心偏了半个网格仍属常见现象。越过 10 km 才逐步降低实况票重。
    const spatialWeight = Number.isFinite(offset) ? 1 / (1 + Math.max(0, offset - 10) / 20) : 1;
    return { id: source.id, value: source.bundle, spatialWeight };
  });
  const observations = sources.flatMap((source) => source.observation ? [source.observation] : []);
  if (metar) observations.push({
    source: 'metar', station: metar.icao, distanceKm: metar.distanceKm, observedAt: metar.observedAt, elevationM: metar.elevationM,
    temperature: metar.temperature, dewPoint: metar.dewPoint, windSpeed: metar.windSpeed, windDegree: metar.windDegree,
    pressure: metarQnhVote(metar.pressureHpa, metar.elevationM), visibility: metar.visibility,
  });
  const elevation = sources.find((source) => source.openMeteo)?.openMeteo?.forecast.elevation;
  const stationFor = (field: ObservationField) => chooseObservation(observations, field, now, elevation);
  const tempStation = stationFor('temperature');
  const visibilityStation = stationFor('visibility');
  const windStation = stationFor('windDegree');
  const currentNumber = (
    field: (bundle: Bundle) => number | undefined,
    tolerance: number,
    kind: ToleranceKind = 'other',
    station?: ReturnType<typeof stationFor>,
  ) => {
    const extra = station ? { source: station.observation.source + '-station', value: station.value, weight: station.weight } : undefined;
    return estimate(rows, field, tolerance, units, lat, lon, kind, undefined, 0, extra, station?.anchors);
  };
  const results = {
    temperature: currentNumber((bundle) => bundle.current.temperature, 3, 'temperature', tempStation),
    feelsLike: currentNumber((bundle) => bundle.current.feelsLike, 3, 'temperature'),
    humidity: currentNumber((bundle) => bundle.current.humidity, 0.15, 'other', stationFor('humidity')),
    dewPoint: currentNumber((bundle) => bundle.current.dewPoint, 3, 'temperature', stationFor('dewPoint')),
    pressure: currentNumber((bundle) => bundle.current.pressure, 8, 'other', stationFor('pressure')),
    cloudCover: currentNumber((bundle) => bundle.current.cloudCover, 0.35, 'other', stationFor('cloudCover')),
    visibility: currentNumber((bundle) => dropModelVisibility(bundle.current.condition, visibilityStation?.value, bundle.current.visibility, units), 5, 'speed', visibilityStation),
    windSpeed: currentNumber((bundle) => bundle.current.wind.speed, 12, 'speed', stationFor('windSpeed')),
    windGust: currentNumber((bundle) => bundle.current.wind.gust, 15, 'speed', stationFor('windGust')),
    precipitation: currentNumber((bundle) => bundle.current.precip.mmPerHour, 2, 'precipitation'),
  };
  if (results.temperature) current.temperature = roundEstimate(results.temperature.value);
  if (results.feelsLike) current.feelsLike = roundEstimate(results.feelsLike.value);
  if (results.humidity) current.humidity = roundFraction(results.humidity.value);
  if (results.dewPoint) current.dewPoint = roundEstimate(results.dewPoint.value);
  if (results.pressure) current.pressure = roundEstimate(results.pressure.value);
  if (results.cloudCover) current.cloudCover = roundFraction(results.cloudCover.value);
  if (results.visibility) current.visibility = roundEstimate(results.visibility.value);
  if (results.windSpeed) current.wind.speed = roundEstimate(results.windSpeed.value);
  current.wind.scale = windForce(current.wind.speed, units);
  if (results.windGust) current.wind.gust = clampGust(current.wind.speed, roundEstimate(results.windGust.value));
  else if (current.wind.gust !== undefined) current.wind.gust = clampGust(current.wind.speed, current.wind.gust);
  if (results.precipitation) current.precip.mmPerHour = roundEstimate(results.precipitation.value);
  const degree = direction(rows, lat, lon, 0, windStation ? { degree: windStation.value, weight: windStation.weight } : undefined);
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
  const temperatureObservation = tempStation && !results.temperature?.rejected.includes(tempStation.observation.source + '-station')
    ? tempStation.observation : undefined;
  const reconciled = reconcileCurrentWeather(current, units, nowcastRateMmH);
  return {
    current: reconcileObservedVisibility(reconciled, visibilityStation?.value, units),
    temperature: results.temperature, temperatureObservation, rejectedCount,
  };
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

function fuseDays(primary: SourcedBundle, supplements: SourcedBundle[], observedDay: string, requestedDays?: number): DayPoint[] {
  const units = primary.bundle.units;
  const { lat, lon } = primary.bundle.place;
  // 日期已经是地点本地日。用日历序号计算间隔，避免跨夏令时把一天算成 23 或 25 小时。
  const start = Date.parse(observedDay);
  const byDate = new Map<string, Row<DayPoint>[]>();
  for (const source of [primary, ...supplements]) {
    for (const day of source.bundle.days) {
      const date = Date.parse(day.date);
      if (!Number.isFinite(date) || new Date(date).toISOString().slice(0, 10) !== day.date) continue;
      if (!Number.isFinite(day.min) || !Number.isFinite(day.max) || day.min > day.max) continue;
      if (requestedDays !== undefined && (date < start || date >= start + requestedDays * 86_400_000)) continue;
      const rows = byDate.get(day.date) ?? [];
      if (rows.some((row) => row.id === source.id)) continue;
      rows.push({ id: source.id, value: day });
      byDate.set(day.date, rows);
    }
  }

  return [...byDate.keys()].sort().slice(0, MAX_FORECAST_DAYS).map((date) => {
    const rows = byDate.get(date)!;
    const base = rows[0]!.value;
    const sky = base.condition === 'unknown' ? rows.find((row) => row.value.condition !== 'unknown')?.value : undefined;
    const day = sky ? { ...base, condition: sky.condition, text: sky.text } : base;
    const lead = Math.max(0, (Date.parse(date) - start) / 86_400_000) * 24 + 12;
    const vote = (read: (point: DayPoint) => number | undefined, tolerance: number, kind: ToleranceKind = 'other', excluded?: ReadonlySet<SourceId>) => estimate(rows, read, tolerance, units, lat, lon, kind, excluded, lead);
    const min = vote((point) => point.min, 3, 'temperature');
    const max = vote((point) => point.max, 3, 'temperature');
    const pop = vote((point) => reconcileDayForecast(point).pop, 0.35, 'other', new Set<SourceId>(['met-norway']));
    const precipitation = vote((point) => point.precipMm, 2, 'precipitation');
    const windSpeed = vote((point) => point.windSpeed, 12, 'speed');
    const windGust = vote((point) => point.windGust, 15, 'speed');
    const uvIndexMax = rows.find((row) => row.id === 'open-meteo')?.value.uvIndexMax
      ?? rows.find((row) => row.id !== 'caiyun' && row.value.uvIndexMax !== undefined)?.value.uvIndexMax;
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

export function fuseBundleSources(primary: SourcedBundle, supplements: SourcedBundle[], metar?: MetarObs | null, now = Date.now(), requestedDays?: number): Bundle {
  const reduced = withReducedPressures(primary, supplements);
  primary = reduced.primary;
  supplements = reduced.supplements;
  const sources = [primary, ...supplements];
  const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: primary.bundle.place.tz });
  const observedDay = localDate(primary.bundle.current.observedAt, dayFormat);
  const minutelySource = [...sources].sort((left, right) => minutelyRank(left) - minutelyRank(right)).find((source) => minutelyRank(source) < 9);
  const rawMinutely = minutelySource?.bundle.insights?.minutely;
  const current = fuseCurrent(primary, supplements, rawMinutely?.precipitation[0], metar, now);
  const minutely = reconcileMinutelyWithCurrent(rawMinutely, current.current, primary.bundle.units);
  const hours = fuseHours(primary, supplements);
  const todayHours = civilDayHours(primary, supplements, hours, observedDay, dayFormat);
  const days = reconcileDayBounds(fuseDays(primary, supplements, observedDay, requestedDays), todayHours, current.current, primary.bundle.place.tz);
  const alerts = [...new Map(sources.flatMap((source) => source.bundle.alerts).map((alert) => [alert.id, alert])).values()];
  const openMeteo = supplements.find((source) => source.id === 'open-meteo') ?? (primary.id === 'open-meteo' ? primary : undefined);
  const airCarrier = sources.find((source) => source.id === 'caiyun' && source.bundle.air)
    ?? sources.find((source) => source.id === 'qweather' && source.bundle.air)
    ?? sources.find((source) => source.bundle.air);
  const air = withPrimaryPollutant(airCarrier?.bundle.air ?? null);
  const temperatureSpreadC = current.temperature ? roundEstimate(current.temperature.spread / (primary.bundle.units === 'imperial' ? 1.8 : 1)) : null;
  const agreement: NonNullable<WeatherInsights['fusion']>['agreement'] = temperatureSpreadC === null ? undefined : temperatureSpreadC <= 1.5 ? 'consistent' : temperatureSpreadC <= 3 ? 'mixed' : 'divergent';
  const confidence = sources.length === 1 && (current.temperature?.sampleCount ?? 0) <= 1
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
    attribution: { text: `${sources.map((source) => SOURCE_INFO[source.id].name).join(' · ')}${current.temperatureObservation?.source === 'metar' ? ' · 机场观测' : ''}`, url: SOURCE_INFO[primary.id].url },
    insights: {
      ...primary.bundle.insights,
      ...(minutely ? { minutely } : {}),
      lifeIndices,
      // 趋势沿用实况的 AQI 标尺，不能在国标读数下拼接美标曲线。
      airTrend: airCarrier?.bundle.insights?.airTrend?.length ? airCarrier.bundle.insights.airTrend
        : air && air.scale === openMeteo?.bundle.air?.scale ? openMeteo.bundle.insights?.airTrend ?? [] : [],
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
        ...(current.temperatureObservation ? {
          temperatureObservation: {
            source: current.temperatureObservation.source,
            distanceKm: roundEstimate(current.temperatureObservation.distanceKm),
            observedAt: new Date(current.temperatureObservation.observedAt).toISOString(),
          },
        } : {}),
      },
    },
  });
}

/** 保留给现有双源测试与调用方，新的生产链路使用 fuseBundleSources。 */
export function fuseBundles(primary: Bundle, secondary: Bundle, secondaryData?: OpenMeteoData): Bundle {
  return fuseBundleSources({ id: 'caiyun', bundle: primary }, [{ id: 'open-meteo', bundle: secondary, openMeteo: secondaryData }]);
}

const ids = ['qweather', 'caiyun', 'open-meteo', 'met-norway', 'nws'] as const;
const DOMESTIC_MERGE_MS = 80;
type SourceRequest = Promise<SourcedBundle | null>;

function fuseAvailable(query: ScreenQuery, available: SourcedBundle[], metar?: MetarObs | null) {
  // 同优先级保持请求目录顺序，不按网络返回先后决定主源。
  const primary = [...available].sort((left, right) =>
    primaryRank(left.id, query.lat, query.lon) - primaryRank(right.id, query.lat, query.lon))[0]!;
  const requestedDays = Math.min(MAX_FORECAST_DAYS, Math.max(query.days, primary.bundle.days.length));
  const fused = fuseBundleSources(primary, available.filter((source) => source !== primary), metar, Date.now(), requestedDays);
  return { primary, fused };
}

async function domesticBundle(query: ScreenQuery, requests: readonly [SourceRequest, SourceRequest]): Promise<Bundle | null> {
  // 全量分支保留原始异常和来源诊断。首个结束的是缺源或失败时，继续等另一家。
  const domestic = requests.map((request) => request.catch(() => null));
  const first = await Promise.race(domestic);
  const both = Promise.all(domestic);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const results = first ? await Promise.race([
      both,
      new Promise<SourcedBundle[]>((resolve) => {
        timer = setTimeout(() => resolve([first]), DOMESTIC_MERGE_MS);
      }),
    ]) : await both;
    const available = results.filter((source) => source !== null);
    return available.length ? fuseAvailable(query, available).fused : null;
  } finally {
    clearTimeout(timer);
  }
}

/** 两阶段只启动一组请求，普通调用不额外计算首屏。 */
export function startWeatherFusion(env: Env, query: ScreenQuery, name: string) {
  const domestic = [
    qweatherConfigured(env) ? buildQweatherBundle(env, query, name).then((bundle) => ({ id: 'qweather', bundle }) satisfies SourcedBundle) : Promise.resolve(null),
    buildCaiyunBundle(env, query, name).then((bundle) => ({ id: 'caiyun', bundle }) satisfies SourcedBundle),
  ] as const;
  const requests = [
    ...domestic,
    fetchOpenMeteo(query).then((data) => ({ id: 'open-meteo', bundle: buildOpenMeteoBundle(data, query, name), openMeteo: data }) satisfies SourcedBundle),
    fetchMetNorway(query, env.PUBLIC_API_CONTACT).then((data) => ({ id: 'met-norway', bundle: buildMetNorwayBundle(data, query, name) }) satisfies SourcedBundle),
    fetchNws(query, env.PUBLIC_API_CONTACT).then((data) => data ? ({
      id: 'nws',
      bundle: buildNwsBundle({ ...data, observation: undefined }, query, name),
      observation: nwsLocalObservation(data, query),
    }) satisfies SourcedBundle : null),
  ] as const;
  const metarPromise = fetchNearestMetar(query.lat, query.lon, query.units, env.PUBLIC_API_CONTACT);
  const full = Promise.all([Promise.allSettled(requests), metarPromise])
    .then(([results, metar]) => finishFusion(env, query, results, metar));
  let initial: Promise<Bundle | null> | undefined;
  return {
    full,
    initial: () => initial ??= domesticBundle(query, domestic).catch((error) => {
      console.warn('initial weather fusion failed', error instanceof Error ? error.message : String(error));
      return null;
    }),
  };
}

export async function buildFusedBundle(env: Env, query: ScreenQuery, name: string): Promise<Bundle> {
  return startWeatherFusion(env, query, name).full;
}

function finishFusion(env: Env, query: ScreenQuery, results: PromiseSettledResult<SourcedBundle | null>[], metar: MetarObs | null): Bundle {
  const available = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
  if (!available.length) {
    const failed = results.find((result) => result.status === 'rejected');
    throw failed?.status === 'rejected' ? failed.reason : new Error('all weather sources unavailable');
  }
  const { primary, fused } = fuseAvailable(query, available, metar);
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
