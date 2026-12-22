import { ScreenBundle, type ScreenBundle as Bundle, type ScreenQuery, type WeatherInsights } from '@day24/contract';
import { buildCaiyunBundle } from './caiyun-bundle.js';
import type { Env } from './types.js';
import { buildOpenMeteoBundle, fetchOpenMeteo, type OpenMeteoData } from './open-meteo.js';

const round = (value: number) => Math.round(value * 10) / 10;
const blend = (primary: number, secondary: number, primaryWeight = 0.75) => round(primary * primaryWeight + secondary * (1 - primaryWeight));
const source = (id: 'caiyun' | 'open-meteo' | 'cams', status: 'used' | 'fallback' | 'unavailable') => ({
  id, status,
  name: id === 'caiyun' ? '彩云天气' : id === 'open-meteo' ? 'Open-Meteo' : 'Copernicus CAMS',
  url: id === 'caiyun' ? 'https://caiyunapp.com/' : id === 'open-meteo' ? 'https://open-meteo.com/' : 'https://atmosphere.copernicus.eu/',
});

function circularDirection(primary: number, secondary: number): number {
  const radians = Math.PI / 180;
  const x = Math.cos(primary * radians) * 0.8 + Math.cos(secondary * radians) * 0.2;
  const y = Math.sin(primary * radians) * 0.8 + Math.sin(secondary * radians) * 0.2;
  return ((Math.round(Math.atan2(y, x) / radians) % 360) + 360) % 360;
}

function singleSource(bundle: Bundle, openMeteoAvailable: boolean): Bundle {
  const sources = [source('caiyun', 'used'), source('open-meteo', openMeteoAvailable ? 'used' : 'unavailable')];
  return {
    ...bundle,
    insights: {
      ...bundle.insights,
      lifeIndices: bundle.insights?.lifeIndices ?? [], airTrend: bundle.insights?.airTrend ?? [],
      coverage: bundle.insights?.coverage ?? { hourlyCount: bundle.hours.length, dailyCount: bundle.days.length, minutelyAvailable: false, alertsAvailable: false },
      sources, fusion: { confidence: 'single-source', temperatureSpreadC: null },
    },
  };
}

export function fuseBundles(primary: Bundle, secondary: Bundle, secondaryData?: OpenMeteoData): Bundle {
  const spread = Math.abs(primary.current.temperature - secondary.current.temperature);
  const spreadC = primary.units === 'metric' ? spread : spread / 1.8;
  const current = { ...primary.current, wind: { ...primary.current.wind } };
  if (spreadC <= 3) {
    current.temperature = blend(primary.current.temperature, secondary.current.temperature);
    current.feelsLike = blend(primary.current.feelsLike, secondary.current.feelsLike);
    current.humidity = Math.max(0, Math.min(1, blend(primary.current.humidity, secondary.current.humidity, 0.8)));
    current.pressure = blend(primary.current.pressure, secondary.current.pressure, 0.8);
    current.cloudCover = Math.max(0, Math.min(1, blend(primary.current.cloudCover, secondary.current.cloudCover, 0.8)));
    current.wind.speed = blend(primary.current.wind.speed, secondary.current.wind.speed, 0.8);
    current.wind.degree = circularDirection(primary.current.wind.degree, secondary.current.wind.degree);
  }
  current.dewPoint = secondary.current.dewPoint;
  current.wind.gust = secondary.current.wind.gust;
  if ((secondaryData?.air?.current?.uv_index ?? 0) > 0 || primary.current.uvIndex === 0) current.uvIndex = secondary.current.uvIndex;

  const secondaryHours = new Map(secondary.hours.map((hour) => [hour.at, hour]));
  const secondaryUv = new Map((secondaryData?.air?.hourly?.time ?? []).map((time, index) => [time, secondaryData?.air?.hourly?.uv_index?.[index]]));
  const hours = primary.hours.map((hour) => {
    const supplement = secondaryHours.get(hour.at);
    const uvIndex = secondaryUv.get(Date.parse(hour.at) / 1000);
    return supplement && uvIndex != null && Number.isFinite(uvIndex) ? { ...hour, uvIndex } : hour;
  });
  const primaryDates = new Set(primary.days.map((day) => day.date));
  const secondaryDays = new Map(secondary.days.map((day) => [day.date, day]));
  const secondaryDayIndices = new Map(secondary.days.map((day, index) => [day.date, index]));
  const days = primary.days.map((day) => {
    const supplement = secondaryDays.get(day.date);
    const dailyIndex = secondaryDayIndices.get(day.date);
    const hasGust = dailyIndex !== undefined && secondaryData?.forecast.daily.wind_gusts_10m_max[dailyIndex] != null;
    return supplement ? { ...day, uvIndexMax: supplement.uvIndexMax, windGust: hasGust ? supplement.windGust : day.windGust } : day;
  });
  days.push(...secondary.days.filter((day) => !primaryDates.has(day.date)));
  days.sort((a, b) => a.date.localeCompare(b.date));
  const usedSources: NonNullable<WeatherInsights['sources']> = [source('caiyun', 'used'), source('open-meteo', 'used')];
  if (secondaryData?.air?.current) usedSources.push(source('cams', 'used'));
  return ScreenBundle.parse({
    ...primary, current, hours, days,
    air: primary.air ?? secondary.air,
    attribution: { text: usedSources.map((item) => item.name).join(' · '), url: 'https://open-meteo.com/' },
    insights: {
      ...primary.insights,
      lifeIndices: primary.insights?.lifeIndices ?? [], airTrend: primary.insights?.airTrend ?? [],
      coverage: { ...(primary.insights?.coverage ?? { minutelyAvailable: false, alertsAvailable: false }), hourlyCount: hours.length, dailyCount: days.length },
      sources: usedSources,
      fusion: { confidence: spreadC > 3 ? 'review' : spreadC <= 1.5 ? 'high' : 'medium', temperatureSpreadC: round(spreadC) },
    },
  });
}

export async function buildFusedBundle(env: Env, query: ScreenQuery, name: string): Promise<Bundle> {
  const [caiyun, openMeteo] = await Promise.allSettled([buildCaiyunBundle(env, query, name), fetchOpenMeteo(query)]);
  if (caiyun.status === 'fulfilled') {
    if (openMeteo.status === 'fulfilled') {
      try {
        const secondary = buildOpenMeteoBundle(openMeteo.value, query, name);
        return fuseBundles(caiyun.value, secondary, openMeteo.value);
      } catch {
        return ScreenBundle.parse(singleSource(caiyun.value, false));
      }
    }
    return ScreenBundle.parse(singleSource(caiyun.value, false));
  }
  if (openMeteo.status === 'fulfilled') return buildOpenMeteoBundle(openMeteo.value, query, name);
  throw caiyun.reason;
}
