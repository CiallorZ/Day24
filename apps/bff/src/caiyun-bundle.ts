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
  const timezone = query.tz || response.timezone;
  const sun = sunTimes(serverAt, query.lat, query.lon, timezone);
  const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: timezone });
  const today = dayFormat.format(serverAt);
  const astronomy = result.daily.astro?.find((item) => item.date.slice(0, 10) === today);
  const todayHours = hours.filter((hour) => dayFormat.format(new Date(hour.at)) === today);
  const insights = caiyunInsights(result, query.aqiScale);
  insights.coverage.dailyCount = days.length;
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
    sun: { ...sun, sunrise: astronomy?.sunrise?.time ?? sun.sunrise, sunset: astronomy?.sunset?.time ?? sun.sunset },
    insights: alignedInsights, updatedAt: observedAt, attribution: CAIYUN_ATTRIBUTION,
  };
  return ScreenBundle.parse(bundle);
}
