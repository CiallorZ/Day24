import { sunTimes } from '@day24/core';
import { WeatherText, type AirQuality, type DayPoint, type HourPoint, type ScreenBundle, type ScreenQuery, type WeatherCode, type WeatherInsights } from '@day24/contract';
import { compassZh, windForce } from '@day24/core';
import { UpstreamError } from './qweather.js';
import { describeMinutely, reconcileCurrentWeather, reconcileMinutelyWithCurrent } from './weather-semantics.js';

type Values = Array<number | null>;

export type OpenMeteoAir = {
  current?: {
    time: number;
    us_aqi?: number;
    pm10?: number;
    pm2_5?: number;
    carbon_monoxide?: number;
    nitrogen_dioxide?: number;
    sulphur_dioxide?: number;
    ozone?: number;
    uv_index?: number;
  };
  hourly?: { time: number[]; uv_index?: Values; us_aqi?: Values };
};

export type OpenMeteoForecast = {
  latitude?: number;
  longitude?: number;
  timezone: string;
  utc_offset_seconds?: number;
  elevation?: number;
  current: {
    time: number;
    temperature_2m: number;
    relative_humidity_2m: number;
    apparent_temperature: number;
    dew_point_2m: number;
    is_day: number;
    precipitation: number;
    weather_code: number;
    cloud_cover: number;
    surface_pressure: number;
    pressure_msl?: number;
    wind_speed_10m: number;
    wind_direction_10m: number;
    wind_gusts_10m: number;
  };
  hourly: {
    time: number[];
    temperature_2m: Values;
    apparent_temperature: Values;
    relative_humidity_2m: Values;
    precipitation_probability: Values;
    precipitation: Values;
    weather_code: Values;
    is_day: Values;
    cloud_cover: Values;
    visibility: Values;
    surface_pressure: Values;
    pressure_msl?: Values;
    wind_speed_10m: Values;
    wind_direction_10m: Values;
  };
  daily: {
    time: number[];
    weather_code: Values;
    temperature_2m_max: Values;
    temperature_2m_min: Values;
    sunrise: Values;
    sunset: Values;
    uv_index_max: Values;
    precipitation_probability_max: Values;
    precipitation_sum: Values;
    wind_speed_10m_max: Values;
    wind_gusts_10m_max: Values;
    wind_direction_10m_dominant: Values;
  };
  minutely_15?: {
    time: number[];
    precipitation?: Values;
    precipitation_probability?: Values;
  };
};

export type OpenMeteoData = { forecast: OpenMeteoForecast; air?: OpenMeteoAir };

const CURRENT = 'temperature_2m,relative_humidity_2m,apparent_temperature,dew_point_2m,is_day,precipitation,weather_code,cloud_cover,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const HOURLY = 'temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,is_day,cloud_cover,visibility,surface_pressure,pressure_msl,wind_speed_10m,wind_direction_10m';
const DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant';
const MINUTELY_STEP_MINUTES = 15;
const MINUTELY_POINTS = 9;

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(6500) });
  const body = await response.text();
  if (!response.ok) throw new UpstreamError(response.status, new URL(url).hostname, body);
  return JSON.parse(body) as T;
}

export async function fetchOpenMeteo(query: ScreenQuery): Promise<OpenMeteoData> {
  const shared = new URLSearchParams({ latitude: String(query.lat), longitude: String(query.lon), timezone: 'auto', timeformat: 'unixtime', wind_speed_unit: 'kmh' });
  const forecastQuery = new URLSearchParams(shared);
  forecastQuery.set('current', CURRENT);
  forecastQuery.set('hourly', HOURLY);
  forecastQuery.set('daily', DAILY);
  forecastQuery.set('minutely_15', 'precipitation,precipitation_probability');
  forecastQuery.set('forecast_minutely_15', '12');
  forecastQuery.set('forecast_hours', String(query.hours));
  forecastQuery.set('past_hours', '24');
  forecastQuery.set('forecast_days', String(Math.max(1, query.days)));
  const airQuery = new URLSearchParams(shared);
  airQuery.set('current', 'us_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,uv_index');
  airQuery.set('hourly', 'uv_index,us_aqi');
  airQuery.set('forecast_hours', String(query.hours));
  airQuery.set('domains', 'cams_global');
  const [forecast, air] = await Promise.allSettled([
    getJson<OpenMeteoForecast>(`https://api.open-meteo.com/v1/forecast?${forecastQuery}`),
    getJson<OpenMeteoAir>(`https://air-quality-api.open-meteo.com/v1/air-quality?${airQuery}`),
  ]);
  if (forecast.status === 'rejected') throw forecast.reason;
  return { forecast: forecast.value, air: air.status === 'fulfilled' ? air.value : undefined };
}

const round = (value: number) => Math.round(value * 10) / 10;
const at = (seconds: number) => new Date(seconds * 1000).toISOString();
const number = (values: Values | undefined, index: number, fallback = 0) => values?.[index] ?? fallback;
const optionalNumber = (values: Values | undefined, index: number) => values?.[index] ?? undefined;
const ratio = (value: number | undefined) => value === undefined ? undefined : Math.round(Math.max(0, Math.min(1, value / 100)) * 1000) / 1000;
const temperature = (value: number, units: ScreenQuery['units']) => round(units === 'metric' ? value : value * 1.8 + 32);
const speed = (value: number, units: ScreenQuery['units']) => round(units === 'metric' ? value : value * 0.621371);
/** 降水量固定保留毫米（上游 precipitation 单位为 mm），与显示单位无关。 */
const amount = (value: number) => round(value);
const distance = (meters: number, units: ScreenQuery['units']) => round(units === 'metric' ? meters / 1000 : meters / 1609.344);
const direction = (value: number) => ((Math.round(value) % 360) + 360) % 360;
const localDate = (seconds: number, timezone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(seconds * 1000));
const localTime = (seconds: number, timezone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(seconds * 1000));

export function openMeteoWeatherCode(code: number, isDay = true): WeatherCode {
  if (code === 0) return isDay ? 'clear' : 'clearNight';
  if (code === 1) return 'partlyCloudy';
  if (code === 2) return 'cloudy';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if ([51, 53, 55, 80].includes(code)) return 'drizzle';
  if ([56, 57, 66, 67].includes(code)) return 'sleet';
  if ([61, 63, 81].includes(code)) return 'rain';
  if ([65, 82].includes(code)) return 'heavyRain';
  if ([71, 73, 77, 85].includes(code)) return 'snow';
  if ([75, 86].includes(code)) return 'heavySnow';
  if ([95, 96, 99].includes(code)) return 'thunder';
  return 'unknown';
}

function mapHours(data: OpenMeteoData, query: ScreenQuery): HourPoint[] {
  const { forecast } = data;
  const hourly = forecast.hourly;
  const uvTimes = new Map(data.air?.hourly?.time.map((time, index) => [time, data.air?.hourly?.uv_index?.[index]]) ?? []);
  return hourly.time.map((time, index) => {
    const precipitation = optionalNumber(hourly.precipitation, index);
    const visibility = optionalNumber(hourly.visibility, index);
    const uvIndex = uvTimes.get(time);
    return {
      at: at(time),
      condition: openMeteoWeatherCode(number(hourly.weather_code, index), number(hourly.is_day, index, 1) === 1),
      temperature: temperature(number(hourly.temperature_2m, index), query.units),
      feelsLike: temperature(number(hourly.apparent_temperature, index), query.units),
      pop: ratio(optionalNumber(hourly.precipitation_probability, index)),
      precipMm: precipitation === undefined ? undefined : amount(precipitation),
      windSpeed: speed(number(hourly.wind_speed_10m, index), query.units),
      windDirection: direction(number(hourly.wind_direction_10m, index)),
      uvIndex: uvIndex == null ? undefined : Math.max(0, Math.min(15, uvIndex)),
      humidity: ratio(optionalNumber(hourly.relative_humidity_2m, index)),
      cloudCover: ratio(optionalNumber(hourly.cloud_cover, index)),
      visibility: visibility === undefined ? undefined : distance(visibility, query.units),
      pressure: optionalNumber(hourly.pressure_msl, index) ?? optionalNumber(hourly.surface_pressure, index),
    };
  });
}

function mapDays(data: OpenMeteoData, query: ScreenQuery): DayPoint[] {
  const { daily, timezone, utc_offset_seconds: offset } = data.forecast;
  return daily.time.flatMap((time, index) => {
    const min = optionalNumber(daily.temperature_2m_min, index);
    const max = optionalNumber(daily.temperature_2m_max, index);
    if (!Number.isFinite(time) || min === undefined || max === undefined || !Number.isFinite(min) || !Number.isFinite(max) || min > max) return [];
    // 逐日时间戳按响应的固定偏移切日，跨夏令时回拨时仍保留连续的本地日期。
    const date = offset === undefined ? localDate(time, timezone) : at(time + offset).slice(0, 10);
    const code = optionalNumber(daily.weather_code, index);
    const condition = code === undefined ? 'unknown' : openMeteoWeatherCode(code);
    const sunrise = optionalNumber(daily.sunrise, index);
    const sunset = optionalNumber(daily.sunset, index);
    const wind = optionalNumber(daily.wind_speed_10m_max, index);
    const gust = optionalNumber(daily.wind_gusts_10m_max, index);
    const degree = optionalNumber(daily.wind_direction_10m_dominant, index);
    const precip = optionalNumber(daily.precipitation_sum, index);
    const uv = optionalNumber(daily.uv_index_max, index);
    return [{
      date, condition, text: WeatherText[condition],
      min: temperature(min, query.units), max: temperature(max, query.units),
      pop: ratio(optionalNumber(daily.precipitation_probability_max, index)),
      precipMm: precip === undefined ? undefined : amount(precip),
      uvIndexMax: uv === undefined ? undefined : Math.max(0, Math.min(15, uv)),
      sunrise: sunrise === undefined ? '--:--' : localTime(sunrise, timezone),
      sunset: sunset === undefined ? '--:--' : localTime(sunset, timezone),
      windSpeed: wind === undefined ? undefined : speed(wind, query.units),
      windGust: gust === undefined ? undefined : speed(Math.max(gust, wind ?? gust), query.units),
      windDirection: degree === undefined ? undefined : direction(degree),
    }];
  });
}

function usAqiCategory(aqi: number): string {
  if (aqi <= 50) return '优';
  if (aqi <= 100) return '中等';
  if (aqi <= 150) return '敏感人群不健康';
  if (aqi <= 200) return '不健康';
  if (aqi <= 300) return '非常不健康';
  return '危险';
}

/**
 * Open-Meteo 15 分钟降水是“前 15 分钟累计量（mm）”，这里换算成 mm/h 与彩云
 * precipitation_2h 保持同一单位；时间戳取严格晚于 current.time 的第一格，
 * 让第 0 格代表当前/即将开始的 15 分钟，而不是已经过去的时段。
 */
export function mapOpenMeteoMinutely(data: OpenMeteoData): NonNullable<WeatherInsights['minutely']> | undefined {
  const source = data.forecast.minutely_15;
  if (!source || !Array.isArray(source.time) || !Array.isArray(source.precipitation)) return undefined;
  const start = source.time.findIndex((time) => time > data.forecast.current.time);
  if (start < 0) return undefined;
  const precipitation: number[] = [];
  for (let index = start; index < Math.min(source.time.length, start + MINUTELY_POINTS); index += 1) {
    const value = source.precipitation[index];
    if (typeof value !== 'number' || !Number.isFinite(value)) break;
    precipitation.push(round(Math.max(0, value) * (60 / MINUTELY_STEP_MINUTES)));
  }
  if (precipitation.length < 4) return undefined;

  return {
    description: describeMinutely(precipitation, MINUTELY_STEP_MINUTES),
    precipitation,
    probability: [],
    accumulation: [],
    stepMinutes: MINUTELY_STEP_MINUTES,
    source: 'open-meteo',
  };
}

function mapAir(data: OpenMeteoData): AirQuality | null {
  const current = data.air?.current;
  if (!current || current.us_aqi === undefined) return null;
  const aqi = Math.round(current.us_aqi);
  const pollutants = [
    { key: 'pm2_5' as const, value: current.pm2_5, unit: 'µg/m³' },
    { key: 'pm10' as const, value: current.pm10, unit: 'µg/m³' },
    { key: 'o3' as const, value: current.ozone, unit: 'µg/m³' },
    { key: 'no2' as const, value: current.nitrogen_dioxide, unit: 'µg/m³' },
    { key: 'so2' as const, value: current.sulphur_dioxide, unit: 'µg/m³' },
    { key: 'co' as const, value: current.carbon_monoxide === undefined ? undefined : current.carbon_monoxide / 1000, unit: 'mg/m³' },
  ].flatMap((item) => item.value === undefined ? [] : [{ ...item, value: item.value }]);
  return {
    at: at(current.time), aqi, scale: 'us', category: usAqiCategory(aqi), primary: null,
    pollutants,
  };
}

export function buildOpenMeteoBundle(data: OpenMeteoData, query: ScreenQuery, name: string): ScreenBundle {
  const { forecast } = data;
  const current = forecast.current;
  const allHours = mapHours(data, query);
  const observedAt = at(current.time);
  const observedMs = current.time * 1000;
  const hours = allHours.filter((hour) => Date.parse(hour.at) >= observedMs - 30 * 60 * 1000).slice(0, query.hours);
  const days = mapDays(data, query);
  const condition = openMeteoWeatherCode(current.weather_code, current.is_day === 1);
  const observedDay = localDate(current.time, forecast.timezone);
  const today = days.find((day) => day.date === observedDay);
  const sun = sunTimes(new Date(observedAt), query.lat, query.lon, forecast.timezone);
  const hasCams = data.air?.current !== undefined;
  const rawMinutely = mapOpenMeteoMinutely(data);
  const currentWeather = reconcileCurrentWeather({
    observedAt, condition, text: WeatherText[condition],
    temperature: temperature(current.temperature_2m, query.units), feelsLike: temperature(current.apparent_temperature, query.units),
    humidity: Math.round(Math.max(0, Math.min(1, current.relative_humidity_2m / 100)) * 1000) / 1000, dewPoint: temperature(current.dew_point_2m, query.units),
    pressure: round(current.pressure_msl ?? current.surface_pressure), visibility: hours[0]?.visibility,
    uvIndex: data.air?.current?.uv_index == null ? undefined : Math.max(0, Math.min(15, data.air.current.uv_index)), cloudCover: Math.round(Math.max(0, Math.min(1, current.cloud_cover / 100)) * 1000) / 1000,
    wind: { speed: speed(current.wind_speed_10m, query.units), gust: Math.max(speed(current.wind_gusts_10m, query.units), speed(current.wind_speed_10m, query.units)), scale: windForce(current.wind_speed_10m), degree: direction(current.wind_direction_10m), compass: compassZh(current.wind_direction_10m) },
    precip: { mmPerHour: amount(current.precipitation), type: 'none' },
  }, query.units, rawMinutely?.precipitation[0]);
  const minutely = reconcileMinutelyWithCurrent(rawMinutely, currentWeather, query.units);
  return {
    place: { name, tz: forecast.timezone, lat: query.lat, lon: query.lon }, units: query.units,
    current: currentWeather,
    hours, todayHours: allHours.filter((hour) => localDate(Date.parse(hour.at) / 1000, forecast.timezone) === observedDay).slice(0, 25),
    days, air: mapAir(data), alerts: [],
    sun: {
      ...sun,
      sunrise: today && today.sunrise !== '--:--' ? today.sunrise : sun.sunrise,
      sunset: today && today.sunset !== '--:--' ? today.sunset : sun.sunset,
    },
    updatedAt: observedAt,
    attribution: { text: hasCams ? 'Open-Meteo · CAMS' : 'Open-Meteo', url: 'https://open-meteo.com/' },
    insights: {
      lifeIndices: [],
      airTrend: (data.air?.hourly?.time ?? []).flatMap((time, index) => {
        const aqi = data.air?.hourly?.us_aqi?.[index];
        return aqi == null ? [] : [{ at: at(time), aqi: Math.round(aqi) }];
      }),
      ...(minutely ? { minutely } : {}),
      coverage: { hourlyCount: hours.length, dailyCount: days.length, minutelyAvailable: Boolean(minutely), alertsAvailable: false },
      sources: [
        { id: 'open-meteo', name: 'Open-Meteo', url: 'https://open-meteo.com/', status: 'fallback' },
        { id: 'cams', name: 'Copernicus CAMS', url: 'https://atmosphere.copernicus.eu/', status: hasCams ? 'used' : 'unavailable' },
      ],
      fusion: { confidence: 'fallback', temperatureSpreadC: null },
    },
  };
}
