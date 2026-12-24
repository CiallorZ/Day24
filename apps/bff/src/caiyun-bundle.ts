import { ScreenBundle, type ScreenBundle as Bundle, type ScreenQuery } from '@day24/contract';
import { sunTimes } from '@day24/core';
import type { Env } from './types.js';
import { fetchCaiyun } from './caiyun.js';
import { caiyunInsights, mapCaiyunAir, mapCaiyunAlerts, mapCaiyunCurrent, mapCaiyunDays, mapCaiyunHours } from './caiyun-mappers.js';
import { reconcileCurrentWeather, reconcileMinutelyWithCurrent } from './weather-semantics.js';

export const CAIYUN_ATTRIBUTION = { text: '数据 彩云天气', url: 'https://caiyunapp.com' };

export async function buildCaiyunBundle(env: Env, query: ScreenQuery, name: string): Promise<Bundle> {
  const response = await fetchCaiyun(env, query.lat, query.lon, query.hours, query.days);
  const result = response.result;
  const serverAt = new Date(response.server_time * 1000);
  const observedAt = serverAt.toISOString();
  const hours = mapCaiyunHours(result.hourly, query.units, query.aqiScale);
  const days = mapCaiyunDays(result.daily, query.units, query.aqiScale);
  const astronomy = result.daily.astro[0];
  const timezone = query.tz || response.timezone;
  const sun = sunTimes(serverAt, query.lat, query.lon, timezone);
  const todayHours = hours.filter((hour) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(hour.at)) === new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(serverAt));
  const insights = caiyunInsights(result, query.aqiScale);
  const current = reconcileCurrentWeather(
    mapCaiyunCurrent(result.realtime, query.units, observedAt),
    query.units,
    insights.minutely?.precipitation[0],
  );
  const minutely = reconcileMinutelyWithCurrent(insights.minutely, current, query.units);
  const alignedInsights = minutely ? { ...insights, minutely } : insights;
  const bundle: Bundle = {
    place: { name, tz: timezone, lat: query.lat, lon: query.lon }, units: query.units,
    current, hours, todayHours, days,
    air: mapCaiyunAir(result.realtime.air_quality, query.aqiScale, observedAt),
    alerts: mapCaiyunAlerts(result.alert, response.server_time),
    sun: astronomy ? { ...sun, sunrise: astronomy.sunrise.time, sunset: astronomy.sunset.time } : sun,
    insights: alignedInsights, updatedAt: observedAt, attribution: CAIYUN_ATTRIBUTION,
  };
  return ScreenBundle.parse(bundle);
}
