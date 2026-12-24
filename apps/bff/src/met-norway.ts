import { compassZh, sunTimes } from '@day24/core';
import { WeatherText, type HourPoint, type ScreenBundle, type ScreenQuery, type WeatherCode } from '@day24/contract';
import { aggregateForecastDays } from './forecast-days.js';
import { mapPrecipitation, mapSpeed, mapTemperature, mapWindScale } from './mappers.js';
import { getPublicJson } from './public-api.js';
import { sourceStatus } from './source-catalog.js';
import { reconcileCurrentWeather } from './weather-semantics.js';

type MetDetails = {
  air_pressure_at_sea_level?: number;
  air_temperature: number;
  apparent_air_temperature?: number;
  cloud_area_fraction?: number;
  dew_point_temperature?: number;
  relative_humidity?: number;
  ultraviolet_index_clear_sky?: number;
  wind_from_direction?: number;
  wind_speed: number;
  wind_speed_of_gust?: number;
};
type MetPeriod = { summary: { symbol_code: string }; details?: { precipitation_amount?: number } };
export type MetNorwayData = {
  properties: {
    timeseries: Array<{ time: string; data: { instant: { details: MetDetails }; next_1_hours?: MetPeriod; next_6_hours?: MetPeriod } }>;
  };
};

export async function fetchMetNorway(query: ScreenQuery, contact?: string): Promise<MetNorwayData> {
  const params = new URLSearchParams({ lat: query.lat.toFixed(4), lon: query.lon.toFixed(4) });
  return getPublicJson<MetNorwayData>(`https://api.met.no/weatherapi/locationforecast/2.0/complete?${params}`, contact);
}

export function metWeatherCode(symbol = '', isDay = true): WeatherCode {
  const code = symbol.toLowerCase();
  if (code.includes('thunder')) return 'thunder';
  if (code.includes('sleet')) return 'sleet';
  if (code.includes('heavysnow')) return 'heavySnow';
  if (code.includes('snow')) return 'snow';
  if (code.includes('heavyrain')) return 'heavyRain';
  if (code.includes('lightrain') || code.includes('drizzle')) return 'drizzle';
  if (code.includes('rain')) return 'rain';
  if (code.includes('fog')) return 'fog';
  if (code === 'cloudy') return 'overcast';
  if (code.includes('partlycloudy')) return 'cloudy';
  if (code.includes('fair')) return 'partlyCloudy';
  if (code.includes('clearsky')) return isDay && !code.endsWith('_night') ? 'clear' : 'clearNight';
  return 'unknown';
}

const direction = (value?: number) => value === undefined ? undefined : ((Math.round(value) % 360) + 360) % 360;

function mapHour(point: MetNorwayData['properties']['timeseries'][number], query: ScreenQuery): HourPoint {
  const details = point.data.instant.details;
  const next = point.data.next_1_hours ?? point.data.next_6_hours;
  const periodHours = point.data.next_1_hours ? 1 : point.data.next_6_hours ? 6 : 0;
  const condition = metWeatherCode(next?.summary.symbol_code);
  const precipitation = next?.details?.precipitation_amount;
  return {
    at: point.time, condition,
    temperature: mapTemperature({ value: details.air_temperature, unit: '°C' }, query.units),
    feelsLike: mapTemperature({ value: details.apparent_air_temperature ?? details.air_temperature, unit: '°C' }, query.units),
    precipMm: precipitation === undefined || !periodHours ? undefined : mapPrecipitation({ value: precipitation / periodHours, unit: 'mm' }, query.units),
    windSpeed: mapSpeed({ value: details.wind_speed, unit: 'm/s' }, query.units),
    windDirection: direction(details.wind_from_direction),
    uvIndex: details.ultraviolet_index_clear_sky === undefined ? undefined : Math.max(0, Math.min(15, details.ultraviolet_index_clear_sky)),
    humidity: details.relative_humidity === undefined ? undefined : Math.round(Math.max(0, Math.min(1, details.relative_humidity / 100)) * 1000) / 1000,
    cloudCover: details.cloud_area_fraction === undefined ? undefined : Math.round(Math.max(0, Math.min(1, details.cloud_area_fraction / 100)) * 1000) / 1000,
    pressure: details.air_pressure_at_sea_level,
  };
}

export function buildMetNorwayBundle(data: MetNorwayData, query: ScreenQuery, name: string): ScreenBundle {
  const series = data.properties.timeseries;
  if (!series.length) throw new Error('MET Norway returned no forecast');
  const first = series[0]!;
  const details = first.data.instant.details;
  const next = first.data.next_1_hours ?? first.data.next_6_hours;
  const condition = metWeatherCode(next?.summary.symbol_code);
  const hours = series.slice(0, query.hours).map((point) => mapHour(point, query));
  const days = aggregateForecastDays(series.slice(0, query.days * 24).map((point) => mapHour(point, query)), query.lat, query.lon, query.tz).slice(0, query.days);
  const periodHours = first.data.next_1_hours ? 1 : first.data.next_6_hours ? 6 : 0;
  const precipitation = next?.details?.precipitation_amount;
  const precipitationRate = precipitation === undefined || !periodHours ? undefined : mapPrecipitation({ value: precipitation / periodHours, unit: 'mm' }, query.units);
  const degree = direction(details.wind_from_direction) ?? 0;
  const speed = mapSpeed({ value: details.wind_speed, unit: 'm/s' }, query.units);
  const sun = sunTimes(new Date(first.time), query.lat, query.lon, query.tz);
  return {
    place: { name, tz: query.tz, lat: query.lat, lon: query.lon }, units: query.units,
    current: reconcileCurrentWeather({
      observedAt: first.time, condition, text: WeatherText[condition],
      temperature: mapTemperature({ value: details.air_temperature, unit: '°C' }, query.units),
      feelsLike: mapTemperature({ value: details.apparent_air_temperature ?? details.air_temperature, unit: '°C' }, query.units),
      humidity: details.relative_humidity === undefined ? undefined : Math.round(Math.max(0, Math.min(1, details.relative_humidity / 100)) * 1000) / 1000,
      dewPoint: details.dew_point_temperature === undefined ? undefined : mapTemperature({ value: details.dew_point_temperature, unit: '°C' }, query.units),
      pressure: details.air_pressure_at_sea_level,
      uvIndex: details.ultraviolet_index_clear_sky === undefined ? undefined : Math.max(0, Math.min(15, details.ultraviolet_index_clear_sky)),
      cloudCover: details.cloud_area_fraction === undefined ? undefined : Math.round(Math.max(0, Math.min(1, details.cloud_area_fraction / 100)) * 1000) / 1000,
      wind: { speed, gust: details.wind_speed_of_gust === undefined ? undefined : mapSpeed({ value: details.wind_speed_of_gust, unit: 'm/s' }, query.units), scale: mapWindScale(details.wind_speed * 3.6), degree, compass: compassZh(degree) },
      precip: { mmPerHour: precipitationRate, type: 'none' },
    }, query.units),
    hours, todayHours: hours.filter((hour) => new Intl.DateTimeFormat('en-CA', { timeZone: query.tz }).format(new Date(hour.at)) === new Intl.DateTimeFormat('en-CA', { timeZone: query.tz }).format(new Date(first.time))), days, air: null, alerts: [],
    sun: days[0] ? { ...sun, sunrise: days[0].sunrise, sunset: days[0].sunset } : sun,
    updatedAt: first.time,
    attribution: { text: 'MET Norway', url: 'https://www.met.no/en/' },
    insights: { lifeIndices: [], airTrend: [], coverage: { hourlyCount: hours.length, dailyCount: days.length, minutelyAvailable: false, alertsAvailable: false }, sources: [sourceStatus('met-norway', 'used')] },
  };
}
