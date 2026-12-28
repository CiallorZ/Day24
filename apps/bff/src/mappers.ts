/**
 * 上游 JSON → 领域模型。**这是全项目唯一做单位换算与天气码翻译的地方。**
 *
 * 依赖的字段名以和风 v1 文档为准；若 T-0.6 核对时发现字段差异，
 * 只需要改本文件（界面与客户端契约都不动）——这正是分层的意义。
 */
import type { AirQuality, CurrentWeather, DayPoint, HourPoint, Units, WeatherCode, Alert } from '@day24/contract';
import { WeatherText } from '@day24/contract';
import { compassZh, windForce } from '@day24/core';
import { withPrimaryPollutant } from './hj633.js';

/* ---------------- 上游 DTO（仅声明用到的字段） ---------------- */

export type QwValue = { value: number; unit: string };
export type QwCurrent = {
  validTime: string;
  condition: { text: string; code: string };
  temperature: QwValue;
  feelsLike: QwValue;
  humidity: number;
  wind: { direction: { degree: number; compass: string }; speed: QwValue; scale: number };
  windGust?: QwValue;
  precipitation: { amount: QwValue; intensity: QwValue; type: string };
  pressure: QwValue;
  visibility: QwValue;
  dewPoint: QwValue;
  cloudCover?: number;
  uvIndex?: number;
};
export type QwHour = {
  forecastTime: string;
  condition: { text: string; code: string };
  temperature: QwValue;
  feelsLike: QwValue;
  humidity?: number;
  wind: { direction?: { degree: number; compass?: string }; speed: QwValue; scale?: number };
  windGust?: QwValue;
  precipitation: { amount?: QwValue; intensity?: QwValue; probability?: number; type?: string };
  pressure?: QwValue;
  visibility?: QwValue;
  dewPoint?: QwValue;
  cloudCover?: number;
  uvIndex?: number;
};
export type QwDay = {
  forecastDate?: string;
  forecastStartTime?: string;
  sunrise?: string;
  sunset?: string;
  astro?: { sunrise?: string; sunset?: string };
  conditionDay?: { text: string; code: string };
  condition?: { text: string; code: string };
  daytime?: {
    condition?: { text: string; code: string };
    precipitation?: { probability?: number; amount?: QwValue };
    wind?: { direction?: { degree: number }; speed?: QwValue };
    windGustMax?: QwValue;
    humidity?: number;
    cloudCover?: number;
  };
  tempMax?: QwValue;
  tempMin?: QwValue;
  temperatureMax?: QwValue;
  temperatureMin?: QwValue;
  precipitation?: { probability?: number; amount?: QwValue };
  uvIndexMax?: number;
};
export type QwAir = {
  indexes?: Array<{ code?: string; aqi: number; category: string; primaryPollutant?: { name?: string } | null }>;
  pollutants?: Array<{ code: string; name?: string; concentration: QwValue }>;
};
export type QwWarning = {
  id?: string;
  title?: string;
  headline?: string;
  typeName?: string;
  eventType?: { name?: string; code?: string };
  severityColor?: string;
  color?: { code?: string };
  issuedTime?: string;
  endTime?: string;
  expireTime?: string;
  description?: string;
  status?: string;
  senderName?: string;
  sender?: string;
};

/* ---------------- 单位换算（客户端不做数学） ---------------- */

const c2f = (c: number) => c * 1.8 + 32;
const km2mi = (km: number) => km * 0.621371;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * ⚠️ 上游每个数值都自带 `unit` 字段，**换算必须以它为准**，
 * 不能假设「风速就是 m/s」—— 那会让 14 km/h 变成 50.4 km/h。
 */
const toC = (v: QwValue) => (v.unit === '°F' || v.unit === 'F' ? (v.value - 32) / 1.8 : v.value);
const toKmh = (v: QwValue) =>
  v.unit === 'm/s' ? v.value * 3.6 : v.unit === 'mph' ? v.value * 1.609344 : v.value;
const toKm = (v: QwValue) => (v.unit === 'mi' ? v.value * 1.609344 : v.unit === 'm' ? v.value / 1000 : v.value);
const toMm = (v: QwValue) =>
  v.unit === 'cm' ? v.value * 10 : v.unit === 'in' ? v.value * 25.4 : v.unit === 'mm/h' || v.unit === 'mm' ? v.value : v.value;

/** 温度：目标单位由 bundle.units 决定 */
const temp = (v: QwValue, u: Units) => round1(u === 'metric' ? toC(v) : c2f(toC(v)));
/** 风速：metric → km/h，imperial → mph */
const speed = (v: QwValue, u: Units) => {
  const kmh = toKmh(v);
  return round1(u === 'metric' ? kmh : kmh * 0.621371);
};
/** 能见度：metric → km，imperial → mi */
const dist = (v: QwValue, u: Units) => {
  const km = toKm(v);
  return round1(u === 'metric' ? km : km2mi(km));
};

/** 公共气象源也统一复用这里的单位换算，客户端始终只读 bundle.units。 */
export const mapTemperature = temp;
export const mapSpeed = speed;
export const mapDistance = dist;
/** 降水量固定返回毫米（mm 或 mm/h），与 bundle.units 无关，不提前折算成 inch 以免精度丢失。 */
export const mapPrecipitation = (v: QwValue) => round1(toMm(v));
export const mapPressure = (pascal: number) => round1(pascal / 100);
export const mapWindScale = windForce;
export const mapWindScaleValue = (value: number, u: Units) => mapWindScale(u === 'metric' ? value : value / 0.621371);

/* ---------------- 天气现象：100+ 上游码 → 12 个内部码 ---------------- */

export function toWeatherCode(raw: string | undefined, isNight = false): WeatherCode {
  const code = Number(raw ?? 999);
  if (!Number.isFinite(code)) return 'unknown';

  if (code === 100) return isNight ? 'clearNight' : 'clear';
  if (code === 150) return 'clearNight';
  if (code === 101 || code === 102 || code === 103) return 'partlyCloudy';
  if (code === 151 || code === 152 || code === 153) return 'partlyCloudy'; // 夜间少云仍用「少云」图标
  if (code === 104) return 'overcast';

  if (code >= 300 && code <= 399) {
    if (code === 302 || code === 303 || code === 304) return 'thunder';
    if (code === 309 || code === 350) return 'drizzle';
    if (code === 313 || code === 404) return 'sleet';
    return 'rain';
  }
  if (code >= 400 && code <= 499) {
    if (code === 404 || code === 405 || code === 406 || code === 456 || code === 457) return 'sleet';
    return 'snow';
  }
  if (code >= 500 && code <= 515) {
    if (code === 502 || code === 511 || code === 512 || code === 513) return 'fog'; // 霾
    if (code >= 503 && code <= 508) return 'windy'; // 沙尘
    return 'fog';
  }
  if (code === 900 || code === 901) return isNight ? 'clearNight' : 'clear';
  return 'unknown';
}

export const roundFraction = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000;

const fraction = (value: number | undefined): number | undefined => {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return roundFraction(value > 1 ? value / 100 : value);
};

const unitProbability = (value: number | undefined): number | undefined => {
  if (value === undefined || !Number.isFinite(value)) return undefined;
  return roundFraction(value > 1 ? value / 100 : value);
};

function clock(value: string | undefined, tz: string): string {
  if (!value) return '--:--';
  if (/^\d{2}:\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

function localDay(iso: string, tz: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(date);
}

/* ---------------- 映射函数 ---------------- */

export function mapCurrent(dto: QwCurrent, units: Units, isNight: boolean): CurrentWeather {
  const code = toWeatherCode(dto.condition.code, isNight);
  return {
    observedAt: dto.validTime,
    condition: code,
    text: dto.condition.text || WeatherText[code],
    temperature: temp(dto.temperature, units),
    feelsLike: temp(dto.feelsLike, units),
    humidity: fraction(dto.humidity),
    dewPoint: temp(dto.dewPoint, units),
    pressure: dto.pressure.value,
    visibility: dist(dto.visibility, units),
    ...(dto.uvIndex === undefined || !Number.isFinite(dto.uvIndex) ? {} : { uvIndex: Math.max(0, Math.min(15, Math.round(dto.uvIndex))) }),
    ...(fraction(dto.cloudCover) === undefined ? {} : { cloudCover: fraction(dto.cloudCover) }),
    wind: {
      speed: speed(dto.wind.speed, units),
      gust: speed(dto.windGust ?? dto.wind.speed, units),
      scale: dto.wind.scale,
      degree: dto.wind.direction.degree,
      compass: compassZh(dto.wind.direction.degree),
    },
    precip: {
      mmPerHour: toMm(dto.precipitation.intensity),
      type: (dto.precipitation.type as CurrentWeather['precip']['type']) ?? 'none',
    },
  };
}

export function mapHour(dto: QwHour, units: Units, isNight: boolean): HourPoint {
  const degree = dto.wind.direction?.degree;
  return {
    at: dto.forecastTime,
    condition: toWeatherCode(dto.condition.code, isNight),
    temperature: temp(dto.temperature, units),
    feelsLike: temp(dto.feelsLike, units),
    pop: unitProbability(dto.precipitation.probability),
    precipMm: dto.precipitation.amount ? toMm(dto.precipitation.amount) : undefined,
    windSpeed: speed(dto.wind.speed, units),
    ...(degree === undefined ? {} : { windDirection: ((Math.round(degree) % 360) + 360) % 360 }),
    uvIndex: dto.uvIndex === undefined ? undefined : Math.max(0, Math.min(15, Math.round(dto.uvIndex))),
    ...(fraction(dto.humidity) === undefined ? {} : { humidity: fraction(dto.humidity) }),
    ...(fraction(dto.cloudCover) === undefined ? {} : { cloudCover: fraction(dto.cloudCover) }),
    ...(dto.visibility ? { visibility: dist(dto.visibility, units) } : {}),
    ...(dto.pressure ? { pressure: dto.pressure.value } : {}),
  };
}

export function mapDay(dto: QwDay, units: Units, tz = 'UTC'): DayPoint {
  const daytime = dto.daytime;
  const cond = dto.conditionDay ?? dto.condition ?? daytime?.condition ?? { text: '', code: '999' };
  const code = toWeatherCode(cond.code);
  const start = dto.forecastDate ?? dto.forecastStartTime ?? '';
  const date = dto.forecastDate ? start.slice(0, 10) : localDay(start, tz);
  const max = dto.tempMax ?? dto.temperatureMax;
  const min = dto.tempMin ?? dto.temperatureMin;
  if (!max || !min || !Number.isFinite(max.value) || !Number.isFinite(min.value) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('qweather day incomplete');
  const precip = daytime?.precipitation ?? dto.precipitation;
  const wind = daytime?.wind?.speed;
  const gust = daytime?.windGustMax;
  const direction = daytime?.wind?.direction?.degree;
  return {
    date,
    condition: code,
    text: cond.text || WeatherText[code],
    min: temp(min, units),
    max: temp(max, units),
    ...(unitProbability(precip?.probability) === undefined ? {} : { pop: unitProbability(precip?.probability) }),
    ...(precip?.amount && Number.isFinite(precip.amount.value) ? { precipMm: toMm(precip.amount) } : {}),
    ...(dto.uvIndexMax == null ? {} : { uvIndexMax: Math.max(0, Math.min(15, Math.round(dto.uvIndexMax))) }),
    sunrise: clock(dto.sunrise ?? dto.astro?.sunrise, tz),
    sunset: clock(dto.sunset ?? dto.astro?.sunset, tz),
    ...(fraction(daytime?.humidity) === undefined ? {} : { humidity: fraction(daytime?.humidity) }),
    ...(fraction(daytime?.cloudCover) === undefined ? {} : { cloudCover: fraction(daytime?.cloudCover) }),
    ...(wind && Number.isFinite(wind.value) ? { windSpeed: speed(wind, units) } : {}),
    ...(gust && Number.isFinite(gust.value) ? { windGust: speed(gust, units) } : {}),
    ...(direction == null ? {} : { windDirection: ((Math.round(direction) % 360) + 360) % 360 }),
  };
}

const POLLUTANT_KEYS = ['pm2_5', 'pm10', 'o3', 'no2', 'so2', 'co'] as const;
type PollutantKey = (typeof POLLUTANT_KEYS)[number];
const POLLUTANT_ALIAS: Record<string, PollutantKey> = {
  pm2p5: 'pm2_5', pm25: 'pm2_5', pm2_5: 'pm2_5',
  pm10: 'pm10',
  o3: 'o3', no2: 'no2', so2: 'so2', co: 'co',
};

export function mapAir(dto: QwAir, scale: 'cn' | 'us'): AirQuality {
  const wanted = scale === 'us' ? 'us-epa' : 'cn-mee';
  const idx = dto.indexes?.find((i) => (i.code ?? '').startsWith(wanted)) ?? dto.indexes?.[0];
  const pollutants = (dto.pollutants ?? [])
    .map((p) => {
      const key = POLLUTANT_ALIAS[(p.code ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '')] ?? null;
      return key ? { key, value: p.concentration.value, unit: p.concentration.unit } : null;
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  return withPrimaryPollutant({
    at: new Date().toISOString(),
    aqi: idx?.aqi ?? 0,
    scale,
    category: idx?.category ?? '—',
    primary: idx?.primaryPollutant?.name ?? null,
    pollutants,
  })!;
}



const LEVELS: Record<string, Alert['level']> = {
  // 上游可能给「Yellow」「黄色」「黄」，三种都要认
  蓝: 'blue', 黄: 'yellow', 橙: 'orange', 红: 'red',
  蓝色: 'blue', 黄色: 'yellow', 橙色: 'orange', 红色: 'red',
  blue: 'blue', yellow: 'yellow', orange: 'orange', red: 'red',
};

export function mapWarning(dto: QwWarning, i = 0): Alert {
  const title = dto.headline ?? dto.title ?? '天气预警';
  const fromColor = dto.color?.code ?? dto.severityColor ?? '';
  const fromTitle = title.match(/蓝|黄|橙|红/)?.[0] ?? '';
  const raw = (fromColor || fromTitle).toLowerCase();
  const colour = raw || 'unknown';
  return {
    id: dto.id ?? `w-${i}`,
    title,
    level: LEVELS[colour] ?? 'unknown',
    type: dto.eventType?.name ?? dto.typeName ?? '',
    issuedAt: dto.issuedTime ?? new Date().toISOString(),
    expiresAt: dto.expireTime ?? dto.endTime ?? null,
    source: dto.senderName ?? dto.sender,
    description: dto.description ?? '',
  };
}

/** 夜间判定：日落之后或日出之前（由调用方传入当日的日出日落时间） */
export function isNightAt(at: Date, sunrise: string, sunset: string, tz: string): boolean {
  const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });
  const now = fmt.format(at);
  return now < sunrise || now >= sunset;
}
