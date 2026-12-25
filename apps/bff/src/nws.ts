import { compassZh, sunTimes } from '@day24/core';
import { WeatherText, type Alert, type CurrentWeather, type HourPoint, type ScreenBundle, type ScreenQuery, type WeatherCode } from '@day24/contract';
import { aggregateForecastDays } from './forecast-days.js';
import { mapDistance, mapPrecipitation, mapPressure, mapSpeed, mapTemperature, mapWindScaleValue } from './mappers.js';
import { getPublicJson } from './public-api.js';
import { sourceStatus } from './source-catalog.js';
import { nwsSeaLevelPressure } from './pressure-reference.js';
import { reconcileCurrentWeather } from './weather-semantics.js';

type Quantity = { value: number | null; unitCode: string };
type Period = {
  startTime: string;
  isDaytime?: boolean;
  temperature: number;
  temperatureUnit: string;
  probabilityOfPrecipitation?: Quantity;
  dewpoint?: Quantity;
  relativeHumidity?: Quantity;
  windSpeed?: string;
  windDirection?: string;
  shortForecast?: string;
};
type Observation = {
  properties: {
    timestamp: string;
    textDescription?: string;
    temperature?: Quantity;
    dewpoint?: Quantity;
    relativeHumidity?: Quantity;
    heatIndex?: Quantity;
    windChill?: Quantity;
    windDirection?: Quantity;
    windSpeed?: Quantity;
    windGust?: Quantity;
    barometricPressure?: Quantity;
    seaLevelPressure?: Quantity;
    visibility?: Quantity;
    precipitationLastHour?: Quantity;
    cloudLayers?: Array<{ amount?: string }>;
  };
};
export type NwsData = {
  hourly: { properties: { updateTime?: string; periods: Period[] } };
  observation?: Observation;
  stationElevationM?: number;
  alerts?: { features: Array<{ id: string; properties: { event?: string; severity?: string; headline?: string; sent?: string; effective?: string; expires?: string; ends?: string; description?: string; instruction?: string; senderName?: string } }> };
};

export function isNwsCovered(lat: number, lon: number): boolean {
  const conus = lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66;
  const alaska = lat >= 51 && lat <= 72 && lon >= -170 && lon <= -130;
  const hawaii = lat >= 18 && lat <= 23 && lon >= -161 && lon <= -154;
  const puertoRico = lat >= 17 && lat <= 19 && lon >= -68 && lon <= -65;
  return conus || alaska || hawaii || puertoRico;
}

export async function fetchNws(query: ScreenQuery, contact?: string): Promise<NwsData | null> {
  if (!isNwsCovered(query.lat, query.lon)) return null;
  const point = await getPublicJson<{ properties: { forecastHourly: string; observationStations: string } }>(`https://api.weather.gov/points/${query.lat.toFixed(4)},${query.lon.toFixed(4)}`, contact);
  const alertsUrl = `https://api.weather.gov/alerts/active?point=${query.lat.toFixed(4)},${query.lon.toFixed(4)}`;
  const [hourly, alerts, stations] = await Promise.allSettled([
    getPublicJson<NwsData['hourly']>(point.properties.forecastHourly, contact),
    getPublicJson<NonNullable<NwsData['alerts']>>(alertsUrl, contact),
    getPublicJson<{ features: Array<{ id: string }> }>(point.properties.observationStations, contact),
  ]);
  if (hourly.status === 'rejected') throw hourly.reason;
  let observation: Observation | undefined;
  let stationElevationM: number | undefined;
  const station = stations.status === 'fulfilled' ? stations.value.features[0]?.id : undefined;
  if (station) {
    try {
      observation = await getPublicJson<Observation>(`${station}/observations/latest`, contact);
    } catch {
      observation = undefined;
    }
    try {
      const meta = await getPublicJson<{ properties?: { elevation?: { value?: number | null; unitCode?: string } } }>(station, contact);
      const elevation = meta.properties?.elevation;
      if (elevation?.value != null && Number.isFinite(elevation.value)) {
        stationElevationM = elevation.unitCode?.includes('ft') ? elevation.value * 0.3048 : elevation.value;
      }
    } catch {
      stationElevationM = undefined;
    }
  }
  return { hourly: hourly.value, alerts: alerts.status === 'fulfilled' ? alerts.value : undefined, observation, stationElevationM };
}

export function nwsWeatherCode(text = ''): WeatherCode {
  const value = text.toLowerCase();
  if (/thunder|tornado/.test(value)) return 'thunder';
  if (/sleet|freezing rain|wintry mix/.test(value)) return 'sleet';
  if (/heavy snow|blizzard/.test(value)) return 'heavySnow';
  if (/snow|flurr/.test(value)) return 'snow';
  if (/heavy rain|downpour/.test(value)) return 'heavyRain';
  if (/drizzle|light rain/.test(value)) return 'drizzle';
  if (/rain|shower/.test(value)) return 'rain';
  if (/fog|mist/.test(value)) return 'fog';
  if (/haze|smoke/.test(value)) return 'haze';
  if (/dust|sand/.test(value)) return 'dust';
  if (/overcast/.test(value)) return 'overcast';
  if (/mostly cloudy|considerable cloud/.test(value)) return 'cloudy';
  if (/partly cloudy|partly sunny/.test(value)) return 'partlyCloudy';
  if (/clear|sunny|fair/.test(value)) return 'clear';
  return 'unknown';
}

const temperature = (quantity: Quantity | undefined, query: ScreenQuery) => quantity?.value === null || quantity === undefined
  ? undefined
  : mapTemperature({ value: quantity.value, unit: quantity.unitCode.endsWith('degF') ? '°F' : '°C' }, query.units);
const direction = (value?: number | null) => value === undefined || value === null ? undefined : ((Math.round(value) % 360) + 360) % 360;
const speed = (quantity: Quantity | undefined, query: ScreenQuery) => {
  if (quantity?.value === null || quantity === undefined) return undefined;
  const unit = quantity.unitCode.includes('m_s') ? 'm/s' : quantity.unitCode.includes('mi_i') ? 'mph' : 'km/h';
  return mapSpeed({ value: quantity.value, unit }, query.units);
};
const percentage = (quantity: Quantity | undefined) => quantity?.value == null ? undefined : Math.round(Math.max(0, Math.min(1, quantity.value / 100)) * 1000) / 1000;
const precipitation = (quantity: Quantity | undefined) => {
  if (quantity?.value == null) return undefined;
  // NWS 上游可能给 inch，先归一成毫米再进契约（mmPerHour / precipMm 固定 mm）。
  return mapPrecipitation({ value: quantity.value, unit: quantity.unitCode.includes('in') ? 'in' : 'mm' });
};
const compass = (value?: string) => {
  if (!value) return undefined;
  const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = points.indexOf(value.toUpperCase());
  return index < 0 ? undefined : index * 22.5;
};
const windString = (value: string | undefined, query: ScreenQuery) => {
  const match = value?.match(/([\d.]+)\s*(mph|km\/h|m\/s|kt|kn)?/i);
  if (!match) return undefined;
  const raw = Number(match[1]);
  const unit = match[2]?.toLowerCase() === 'kt' || match[2]?.toLowerCase() === 'kn' ? 'kt' : match[2] ?? 'km/h';
  return mapSpeed({ value: unit === 'kt' ? raw * 1.852 : raw, unit: unit === 'kt' ? 'km/h' : unit }, query.units);
};
const cloudCover = (layers: Observation['properties']['cloudLayers']) => {
  const values = layers?.flatMap((layer) => {
    const amount = layer.amount?.toUpperCase();
    if (amount === 'OVC' || amount === 'VV') return [1];
    if (amount === 'BKN') return [0.75];
    if (amount === 'SCT') return [0.375];
    if (amount === 'FEW') return [0.125];
    if (amount === 'CLR' || amount === 'SKC') return [0];
    return [];
  });
  return values?.length ? Math.max(...values) : undefined;
};

function mapPeriod(period: Period, query: ScreenQuery): HourPoint {
  const mapped = nwsWeatherCode(period.shortForecast);
  const condition = mapped === 'clear' && period.isDaytime === false ? 'clearNight' : mapped;
  return {
    at: period.startTime, condition,
    temperature: mapTemperature({ value: period.temperature, unit: period.temperatureUnit }, query.units),
    feelsLike: mapTemperature({ value: period.temperature, unit: period.temperatureUnit }, query.units),
    pop: percentage(period.probabilityOfPrecipitation),
    windSpeed: windString(period.windSpeed, query) ?? 0,
    windDirection: compass(period.windDirection),
    humidity: percentage(period.relativeHumidity),
  };
}

function observationCurrent(observation: Observation, period: Period, query: ScreenQuery, stationElevationM?: number): CurrentWeather {
  const value = observation.properties;
  const condition = nwsWeatherCode(value.textDescription);
  const temp = temperature(value.temperature, query) ?? mapTemperature({ value: period.temperature, unit: period.temperatureUnit }, query.units);
  const degree = direction(value.windDirection?.value) ?? 0;
  const seaLevelHpa = value.seaLevelPressure?.value == null ? undefined : mapPressure(value.seaLevelPressure.value);
  const stationHpa = value.barometricPressure?.value == null ? undefined : mapPressure(value.barometricPressure.value);
  const stationTempC = value.temperature?.value == null
    ? undefined
    : value.temperature.unitCode.endsWith('degF') ? (value.temperature.value - 32) / 1.8 : value.temperature.value;
  const pressure = nwsSeaLevelPressure({ seaLevelHpa, stationHpa, stationTempC, elevationM: stationElevationM });
  return reconcileCurrentWeather({
    observedAt: value.timestamp, condition, text: value.textDescription || WeatherText[condition],
    temperature: temp, feelsLike: temperature(value.heatIndex, query) ?? temperature(value.windChill, query) ?? temp,
    humidity: percentage(value.relativeHumidity) ?? percentage(period.relativeHumidity),
    dewPoint: temperature(value.dewpoint, query) ?? temperature(period.dewpoint, query),
    pressure,
    visibility: value.visibility?.value == null ? undefined : mapDistance({ value: value.visibility.value, unit: 'm' }, query.units),
    cloudCover: cloudCover(value.cloudLayers),
    wind: { speed: speed(value.windSpeed, query) ?? windString(period.windSpeed, query) ?? 0, gust: speed(value.windGust, query), scale: mapWindScaleValue(speed(value.windSpeed, query) ?? windString(period.windSpeed, query) ?? 0, query.units), degree, compass: compassZh(degree) },
    precip: { mmPerHour: precipitation(value.precipitationLastHour), type: 'none' },
  }, query.units);
}

function forecastCurrent(period: Period, query: ScreenQuery, observedAt: string): CurrentWeather {
  const mapped = nwsWeatherCode(period.shortForecast);
  const condition = mapped === 'clear' && period.isDaytime === false ? 'clearNight' : mapped;
  const degree = compass(period.windDirection) ?? 0;
  const wind = windString(period.windSpeed, query) ?? 0;
  return reconcileCurrentWeather({
    observedAt, condition, text: period.shortForecast || WeatherText[condition],
    temperature: mapTemperature({ value: period.temperature, unit: period.temperatureUnit }, query.units),
    feelsLike: mapTemperature({ value: period.temperature, unit: period.temperatureUnit }, query.units),
    humidity: percentage(period.relativeHumidity),
    dewPoint: temperature(period.dewpoint, query),
    wind: { speed: wind, scale: mapWindScaleValue(wind, query.units), degree, compass: compassZh(degree) },
    precip: { type: 'none' },
  }, query.units);
}

function mapAlerts(data: NwsData, observedAt: string): Alert[] {
  return (data.alerts?.features ?? []).map((feature) => {
    const alert = feature.properties;
    const level = alert.severity === 'Extreme' ? 'red' : alert.severity === 'Severe' ? 'orange' : alert.severity === 'Moderate' ? 'yellow' : alert.severity === 'Minor' ? 'blue' : 'unknown';
    return {
      id: feature.id, title: alert.headline || alert.event || 'NWS weather alert', level,
      type: alert.event || 'Weather alert', issuedAt: alert.sent || alert.effective || observedAt, expiresAt: alert.ends || alert.expires || null,
      source: alert.senderName || 'NOAA NWS', description: [alert.description, alert.instruction].filter(Boolean).join('\n\n'),
    };
  });
}

export function buildNwsBundle(data: NwsData, query: ScreenQuery, name: string): ScreenBundle {
  const periods = data.hourly.properties.periods;
  if (!periods.length) throw new Error('NWS returned no hourly forecast');
  const hours = periods.slice(0, query.hours).map((period) => mapPeriod(period, query));
  const days = aggregateForecastDays(periods.slice(0, query.days * 24).map((period) => mapPeriod(period, query)), query.lat, query.lon, query.tz).slice(0, query.days);
  const observedAt = data.observation?.properties.timestamp || data.hourly.properties.updateTime || periods[0]!.startTime;
  const sun = sunTimes(new Date(observedAt), query.lat, query.lon, query.tz);
  const current = data.observation ? observationCurrent(data.observation, periods[0]!, query, data.stationElevationM) : forecastCurrent(periods[0]!, query, observedAt);
  return {
    place: { name, tz: query.tz, lat: query.lat, lon: query.lon }, units: query.units,
    current, hours, todayHours: hours.filter((hour) => new Intl.DateTimeFormat('en-CA', { timeZone: query.tz }).format(new Date(hour.at)) === new Intl.DateTimeFormat('en-CA', { timeZone: query.tz }).format(new Date(observedAt))), days, air: null, alerts: mapAlerts(data, observedAt),
    sun: days[0] ? { ...sun, sunrise: days[0].sunrise, sunset: days[0].sunset } : sun,
    updatedAt: observedAt,
    attribution: { text: 'NOAA NWS', url: 'https://www.weather.gov/' },
    insights: { lifeIndices: [], airTrend: [], coverage: { hourlyCount: hours.length, dailyCount: days.length, minutelyAvailable: false, alertsAvailable: data.alerts !== undefined }, sources: [sourceStatus('nws', 'used')] },
  };
}
