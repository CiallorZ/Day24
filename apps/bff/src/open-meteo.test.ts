import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle, type ScreenQuery } from '@day24/contract';
import { mockProvider } from '../../../apps/mobile/src/data/providers/mock.js';
import { buildOpenMeteoBundle, openMeteoWeatherCode, type OpenMeteoData } from './open-meteo.js';
import { buildFusedBundle, fuseBundles } from './weather-fusion.js';

const query: ScreenQuery = { lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai', hours: 1, days: 1, units: 'metric', aqiScale: 'us', lang: 'zh' };
const data: OpenMeteoData = {
  forecast: {
    timezone: 'Asia/Shanghai',
    current: { time: 1797897600, temperature_2m: 22, relative_humidity_2m: 60, apparent_temperature: 23, dew_point_2m: 14, is_day: 1, precipitation: 0, weather_code: 0, cloud_cover: 20, surface_pressure: 1008, wind_speed_10m: 12, wind_direction_10m: 10, wind_gusts_10m: 31 },
    hourly: {
      time: [1797897600], temperature_2m: [22], apparent_temperature: [23], relative_humidity_2m: [60], precipitation_probability: [10], precipitation: [0], weather_code: [0], is_day: [1], cloud_cover: [20], visibility: [16000], surface_pressure: [1008], wind_speed_10m: [12], wind_direction_10m: [10],
    },
    daily: {
      time: [1797868800], weather_code: [0], temperature_2m_max: [25], temperature_2m_min: [16], sunrise: [1797901200], sunset: [1797940800], uv_index_max: [7], precipitation_probability_max: [10], precipitation_sum: [0], wind_speed_10m_max: [16], wind_gusts_10m_max: [31], wind_direction_10m_dominant: [10],
    },
  },
  air: {
    current: { time: 1797897600, us_aqi: 58, pm10: 24, pm2_5: 12, carbon_monoxide: 700, nitrogen_dioxide: 18, sulphur_dioxide: 3, ozone: 32, uv_index: 6 },
    hourly: { time: [1797897600], uv_index: [6], us_aqi: [58] },
  },
};

test('Open-Meteo 独立兜底通过契约，CAMS 补充紫外线、美标 AQI 与阵风', () => {
  const bundle = buildOpenMeteoBundle(data, query, '佛山');
  assert.equal(ScreenBundle.safeParse(bundle).success, true);
  assert.equal(bundle.current.dewPoint, 14);
  assert.equal(bundle.current.wind.gust, 31);
  assert.equal(bundle.current.uvIndex, 6);
  assert.equal(bundle.air?.aqi, 58);
  assert.equal(bundle.air?.pollutants.find((item) => item.key === 'co')?.value, 0.7);
  assert.equal(bundle.insights?.airTrend[0]?.aqi, 58);
  assert.equal(buildOpenMeteoBundle(data, { ...query, aqiScale: 'cn' }, '佛山').air?.scale, 'us');
  assert.equal(bundle.insights?.fusion?.confidence, 'fallback');
  assert.equal(openMeteoWeatherCode(0, false), 'clearNight');
  assert.equal(openMeteoWeatherCode(82), 'heavyRain');
});

test('融合在小分歧时加权，补充紫外线与阵风并保留完整预报日期', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.current.temperature = 20;
  primary.current.wind.degree = 350;
  primary.current.wind.gust = undefined;
  primary.days = primary.days.slice(0, 1);
  const secondary = buildOpenMeteoBundle(data, query, '佛山');
  secondary.days.push({ ...secondary.days[0]!, date: '2026-12-23' });
  const fused = fuseBundles(primary, secondary, data);
  assert.equal(fused.current.temperature, 20.5);
  assert.equal(fused.current.wind.degree, 355);
  assert.equal(fused.current.wind.gust, 31);
  assert.equal(fused.current.uvIndex, 6);
  assert.equal(fused.days.length, 2);
  assert.equal(fused.insights?.fusion?.confidence, 'medium');
  assert.equal(ScreenBundle.safeParse(fused).success, true);
});

test('温差超过 3°C 时保留实况主源并标记复核，不平均异常值', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.current.temperature = 20;
  const secondary = buildOpenMeteoBundle(data, query, '佛山');
  secondary.current.temperature = 28;
  const fused = fuseBundles(primary, secondary, data);
  assert.equal(fused.current.temperature, 20);
  assert.equal(fused.insights?.fusion?.confidence, 'review');
  assert.equal(fused.insights?.fusion?.temperatureSpreadC, 8);
});

test('辅助源缺少紫外线或阵风时保留主源有效值', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.hours[0]!.uvIndex = 5;
  primary.days[0]!.windGust = 27;
  const missingData = structuredClone(data);
  missingData.air!.hourly!.uv_index = [null];
  missingData.forecast.daily.wind_gusts_10m_max = [null];
  const secondary = buildOpenMeteoBundle(missingData, query, '佛山');
  const fused = fuseBundles(primary, secondary, missingData);
  assert.equal(fused.hours[0]!.uvIndex, 5);
  assert.equal(fused.days.find((day) => day.date === primary.days[0]!.date)?.windGust, 27);
});

test('主源空气缺测时同时接管 CAMS 空气与趋势', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'nyc', name: '纽约', lat: 40.7128, lon: -74.006, tz: 'America/New_York' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.air = null;
  primary.insights = { lifeIndices: [], airTrend: [], coverage: { hourlyCount: primary.hours.length, dailyCount: primary.days.length, minutelyAvailable: false, alertsAvailable: false } };
  const secondary = buildOpenMeteoBundle(data, query, '纽约');
  const fused = fuseBundles(primary, secondary, data);
  assert.equal(fused.air?.aqi, 58);
  assert.equal(fused.air?.scale, 'us');
  assert.equal(fused.insights?.airTrend[0]?.aqi, 58);
});

test('彩云不可用时 Open-Meteo 接管整屏并保留来源诊断', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('caiyunapp.com')) return new Response('upstream unavailable', { status: 503 });
    if (url.includes('api.met.no')) return new Response('upstream unavailable', { status: 503 });
    return Response.json(url.includes('air-quality-api') ? data.air : data.forecast);
  };
  try {
    const bundle = await buildFusedBundle({
      DAY24_CACHE: { get: async () => null, put: async () => {} }, QWEATHER_API_HOST: '', QWEATHER_PROJECT_ID: '', QWEATHER_KEY_ID: '', QWEATHER_PRIVATE_KEY_PEM: '', CAIYUN_APP_KEY: 'test-key', CAIYUN_AUTH_MODE: 'token',
    }, query, '佛山');
    assert.equal(bundle.current.temperature, 22);
    assert.equal(bundle.insights?.fusion?.confidence, 'fallback');
    assert.equal(bundle.insights?.sources?.find((item) => item.id === 'open-meteo')?.status, 'fallback');
    assert.equal(ScreenBundle.safeParse(bundle).success, true);
  } finally {
    globalThis.fetch = original;
  }
});
