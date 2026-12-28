import { sunTimes } from '@day24/core';
import { ScreenBundle, type ScreenBundle as Bundle, type ScreenQuery } from '@day24/contract';
import type { Env } from './types.js';
import { isNightAt, mapAir, mapCurrent, mapDay, mapHour, mapWarning, type QwAir, type QwCurrent, type QwDay, type QwHour, type QwWarning } from './mappers.js';
import { createUpstream, PATHS } from './qweather.js';
import { sourceStatus } from './source-catalog.js';
import { describeMinutely, reconcileCurrentWeather, reconcileMinutelyWithCurrent } from './weather-semantics.js';

export const QWEATHER_ATTRIBUTION = { text: '数据 和风天气', url: 'https://www.qweather.com/' };

type MinutelyBody = {
  code?: string;
  summary?: string;
  minutely?: Array<{ precip?: string | number; type?: string }>;
};

export function qweatherConfigured(env: Env): boolean {
  return Boolean(env.QWEATHER_API_HOST?.trim() && env.QWEATHER_DEVELOPER_ID?.trim() && env.QWEATHER_PROJECT_ID?.trim() && env.QWEATHER_KEY_ID?.trim() && env.QWEATHER_PRIVATE_KEY_PEM?.includes('PRIVATE KEY'));
}

/** 分钟降水只覆盖中国。框外不发请求，避免把「无数据」记成源故障。 */
export function qweatherMinutelyCovered(lat: number, lon: number): boolean {
  return lat >= 17 && lat <= 54.5 && lon >= 73 && lon <= 135.1;
}

function minutelyRates(body: MinutelyBody): { precipitation: number[]; description?: string } | null {
  if (body.code && body.code !== '200') return null;
  const precipitation = (body.minutely ?? []).slice(0, 24).flatMap((point) => {
    const amount = typeof point.precip === 'number' ? point.precip : Number(point.precip);
    return Number.isFinite(amount) ? [Math.round(amount * 12 * 10) / 10] : [];
  });
  if (precipitation.length < 4) return null;
  return { precipitation, description: describeMinutely(precipitation, 5) };
}

export async function buildQweatherBundle(env: Env, query: ScreenQuery, name: string): Promise<Bundle> {
  if (!qweatherConfigured(env)) throw new Error('qweather jwt is not configured');
  const upstream = createUpstream(env);
  const [currentBody, hourlyBody, dailyBody] = await Promise.all([
    upstream.getJson<QwCurrent>(PATHS.current(query.lat, query.lon)),
    upstream.getJson<{ hours?: QwHour[] }>(PATHS.hourly(query.lat, query.lon, query.hours)),
    upstream.getJson<{ days?: QwDay[] }>(PATHS.daily(query.lat, query.lon, query.days)),
  ]);
  if (!currentBody?.validTime || !currentBody.temperature || !hourlyBody.hours?.length) throw new Error('qweather forecast incomplete');

  const [airResult, alertResult, minutelyResult] = await Promise.allSettled([
    upstream.getJson<QwAir>(PATHS.air(query.lat, query.lon)),
    upstream.getJson<{ alerts?: QwWarning[] }>(PATHS.warning(query.lat, query.lon)),
    qweatherMinutelyCovered(query.lat, query.lon)
      ? upstream.getJson<MinutelyBody>(PATHS.minutely(query.lat, query.lon))
      : Promise.reject(new Error('qweather minutely out of coverage')),
  ]);

  const observedAt = new Date(currentBody.validTime);
  const sun = sunTimes(Number.isNaN(observedAt.getTime()) ? new Date() : observedAt, query.lat, query.lon, query.tz);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: query.tz }).format(Number.isNaN(observedAt.getTime()) ? new Date() : observedAt);
  const days = (dailyBody.days ?? []).slice(0, query.days).flatMap((day, index) => {
    try {
      return [mapDay(day, query.units, query.tz)];
    } catch (error) {
      console.warn('qweather daily forecast skipped', index, error instanceof Error ? error.message : String(error));
      return [];
    }
  });
  const todayForecast = days.find((day) => day.date === today);
  const sunrise = todayForecast?.sunrise && todayForecast.sunrise !== '--:--' ? todayForecast.sunrise : sun.sunrise;
  const sunset = todayForecast?.sunset && todayForecast.sunset !== '--:--' ? todayForecast.sunset : sun.sunset;
  const hours = hourlyBody.hours.slice(0, query.hours).map((hour) => mapHour(hour, query.units, isNightAt(new Date(hour.forecastTime), sunrise, sunset, query.tz)));
  const rawMinutely = minutelyResult.status === 'fulfilled' ? minutelyRates(minutelyResult.value) : null;
  const alerts = alertResult.status === 'fulfilled' ? (alertResult.value.alerts ?? []).map((alert, index) => mapWarning(alert, index)) : [];
  const current = reconcileCurrentWeather(
    mapCurrent(currentBody, query.units, isNightAt(Number.isNaN(observedAt.getTime()) ? new Date() : observedAt, sunrise, sunset, query.tz)),
    query.units,
    rawMinutely?.precipitation[0],
  );
  const minutely = reconcileMinutelyWithCurrent(rawMinutely ? {
    ...rawMinutely,
    probability: [],
    accumulation: [],
    stepMinutes: 5,
    source: 'qweather',
  } : undefined, current, query.units);
  const air = airResult.status === 'fulfilled' && airResult.value.indexes?.length ? mapAir(airResult.value, query.aqiScale) : null;

  return ScreenBundle.parse({
    place: { name, tz: query.tz, lat: query.lat, lon: query.lon },
    units: query.units,
    current,
    hours,
    todayHours: hours.filter((hour) => new Intl.DateTimeFormat('en-CA', { timeZone: query.tz }).format(new Date(hour.at)) === today),
    days,
    air,
    alerts,
    sun: { ...sun, sunrise, sunset },
    updatedAt: Number.isNaN(observedAt.getTime()) ? new Date().toISOString() : observedAt.toISOString(),
    attribution: QWEATHER_ATTRIBUTION,
    insights: {
      lifeIndices: [],
      airTrend: [],
      ...(minutely ? { minutely } : {}),
      coverage: {
        hourlyCount: hours.length,
        dailyCount: days.length,
        minutelyAvailable: Boolean(minutely),
        alertsAvailable: alertResult.status === 'fulfilled',
      },
      sources: [sourceStatus('qweather', 'used', minutely ? '短时降水按 5 分钟一段' : undefined)],
    },
  });
}
