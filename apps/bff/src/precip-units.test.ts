/**
 * P0-3 回归测试：mmPerHour / precipMm 契约固定为毫米，与 bundle.units 无关。
 * 覆盖和风、Open-Meteo、彩云、MET Norway、NWS 五路 mapper 与融合层。
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenQuery, type Units } from '@day24/contract';
import { mapCurrent, mapHour, mapPrecipitation, type QwCurrent, type QwHour } from './mappers.js';
import { buildOpenMeteoBundle, type OpenMeteoData } from './open-meteo.js';
import { mapCaiyunCurrent, mapCaiyunDays, mapCaiyunHours } from './caiyun-mappers.js';
import type { CaiyunResponse } from './caiyun.js';
import { buildMetNorwayBundle, type MetNorwayData } from './met-norway.js';
import { buildNwsBundle, type NwsData } from './nws.js';

const query = (units: Units) => ScreenQuery.parse({ lat: '39.9', lon: '116.4', tz: 'Asia/Shanghai', hours: '24', days: '3', units, aqiScale: 'cn' });

const qwCurrent: QwCurrent = {
  validTime: '2026-12-20T12:00+08:00',
  condition: { text: '小雨', code: '305' },
  temperature: { value: 20, unit: '°C' },
  feelsLike: { value: 19, unit: '°C' },
  humidity: 0.8,
  wind: { direction: { degree: 135, compass: '东南' }, speed: { value: 14, unit: 'km/h' }, scale: 3 },
  precipitation: { amount: { value: 0.5, unit: 'mm' }, intensity: { value: 0.5, unit: 'mm/h' }, type: 'rain' },
  pressure: { value: 1010, unit: 'hPa' },
  visibility: { value: 18, unit: 'km' },
  dewPoint: { value: 14, unit: '°C' },
};

const qwHour: QwHour = {
  forecastTime: '2026-12-20T16:00+08:00',
  condition: { text: '小雨', code: '305' },
  temperature: { value: 19, unit: '°C' },
  feelsLike: { value: 18, unit: '°C' },
  wind: { speed: { value: 18, unit: 'km/h' } },
  precipitation: { amount: { value: 0.5, unit: 'mm' }, probability: 0.6 },
};

test('mapPrecipitation 固定输出毫米：mm 原样保留、inch 乘 25.4，不再按 units 除 25.4', () => {
  assert.equal(mapPrecipitation({ value: 0.5, unit: 'mm' }), 0.5);
  assert.equal(mapPrecipitation({ value: 0.5, unit: 'mm/h' }), 0.5);
  assert.equal(mapPrecipitation({ value: 0.5, unit: 'in' }), 12.7);
});

test('和风 mapper 在 imperial 下降水仍是 mm（不把 mm 当 inch 放大，也不转成 inch）', () => {
  const metricCurrent = mapCurrent(qwCurrent, 'metric', false);
  const imperialCurrent = mapCurrent(qwCurrent, 'imperial', false);
  assert.equal(imperialCurrent.precip.mmPerHour, 0.5);
  assert.equal(imperialCurrent.precip.mmPerHour, metricCurrent.precip.mmPerHour);
  assert.equal(imperialCurrent.temperature, 68);

  const metricHour = mapHour(qwHour, 'metric', false);
  const imperialHour = mapHour(qwHour, 'imperial', false);
  assert.equal(imperialHour.precipMm, 0.5);
  assert.equal(imperialHour.precipMm, metricHour.precipMm);

  const inchUpstream = mapCurrent({ ...qwCurrent, precipitation: { ...qwCurrent.precipitation, intensity: { value: 0.5, unit: 'in' } } }, 'imperial', false);
  assert.equal(inchUpstream.precip.mmPerHour, 12.7);
});

const omData = (rate: number, sum: number): OpenMeteoData => ({
  forecast: {
    timezone: 'Asia/Shanghai',
    current: { time: 1797897600, temperature_2m: 14, relative_humidity_2m: 70, apparent_temperature: 13, dew_point_2m: 9, is_day: 1, precipitation: rate, weather_code: 51, cloud_cover: 80, surface_pressure: 1008, wind_speed_10m: 12, wind_direction_10m: 10, wind_gusts_10m: 20 },
    hourly: { time: [1797897600], temperature_2m: [14], apparent_temperature: [13], relative_humidity_2m: [70], precipitation_probability: [60], precipitation: [rate], weather_code: [51], is_day: [1], cloud_cover: [80], visibility: [16000], surface_pressure: [1008], wind_speed_10m: [12], wind_direction_10m: [10] },
    daily: { time: [1797868800], weather_code: [51], temperature_2m_max: [16], temperature_2m_min: [11], sunrise: [1797901200], sunset: [1797940800], uv_index_max: [3], precipitation_probability_max: [60], precipitation_sum: [sum], wind_speed_10m_max: [16], wind_gusts_10m_max: [20], wind_direction_10m_dominant: [10] },
  },
});

test('Open-Meteo 在 imperial 下 0.5 mm/h 小雨不归零，速率与日累计降水都保持毫米', () => {
  const m = buildOpenMeteoBundle(omData(0.5, 3.2), query('metric'), '香港');
  const i = buildOpenMeteoBundle(omData(0.5, 3.2), query('imperial'), '香港');
  assert.equal(i.current.precip.mmPerHour, 0.5);
  assert.equal(i.hours[0]?.precipMm, 0.5);
  assert.equal(i.days[0]?.precipMm, 3.2);
  assert.deepEqual(i.current.precip, m.current.precip);
  assert.equal(i.hours[0]?.precipMm, m.hours[0]?.precipMm);
  assert.equal(i.days[0]?.precipMm, m.days[0]?.precipMm);
  // 温度仍按 units 换算
  assert.equal(i.current.temperature, 57.2);
});

const cyRealtime = (intensity: number): CaiyunResponse['result']['realtime'] => ({
  temperature: 20, apparent_temperature: 21, humidity: 0.6, cloudrate: 0.7,
  skycon: 'LIGHT_RAIN', visibility: 12, pressure: 101000, dswrf: 100,
  wind: { speed: 10, direction: 90 }, precipitation: { local: { intensity, datasource: 'radar' } },
  air_quality: { pm25: 10, pm10: 20, o3: 30, so2: 3, no2: 15, co: 0.6, aqi: { chn: 35, usa: 50 }, description: { chn: '优', usa: '优' } },
  life_index: { ultraviolet: { index: 2, desc: '弱' } },
});

test('彩云 mapper 在 imperial 下强度、逐时、日累计降水与 metric 完全相同', () => {
  const cMetric = mapCaiyunCurrent(cyRealtime(0.5), 'metric', '2026-12-22T00:00:00Z');
  const cImperial = mapCaiyunCurrent(cyRealtime(0.5), 'imperial', '2026-12-22T00:00:00Z');
  assert.equal(cImperial.precip.mmPerHour, 0.5);
  assert.equal(cImperial.precip.mmPerHour, cMetric.precip.mmPerHour);
  assert.equal(cImperial.condition, 'drizzle');

  const hour = { datetime: '2026-12-22T08:00+08:00', value: 20 };
  const cyHoursInput = (rain: number) => ({
    temperature: [hour], apparent_temperature: [hour],
    precipitation: [{ ...hour, value: rain, probability: 50 }],
    skycon: [{ datetime: hour.datetime, value: 'LIGHT_RAIN' }],
    wind: [{ datetime: hour.datetime, speed: 10, direction: 90 }],
    humidity: [hour], cloudrate: [hour], pressure: [hour], visibility: [hour],
  });
  assert.equal(mapCaiyunHours(cyHoursInput(0.5), 'imperial', 'cn')[0]?.precipMm, 0.5);

  const day = { date: '2026-12-22', value: 18 };
  const cyDaysInput = (avg: number) => ({
    astro: [{ date: day.date, sunrise: { time: '07:00' }, sunset: { time: '18:00' } }],
    temperature: [{ date: day.date, min: 12, max: 20, avg: 16 }],
    precipitation: [{ date: day.date, min: 0, max: avg, avg, probability: 50 }],
    skycon: [{ date: day.date, value: 'LIGHT_RAIN' }],
    wind: [{ date: day.date, avg: { speed: 8, direction: 90 }, max: { speed: 12, direction: 90 } }],
    humidity: [{ date: day.date, min: 0.4, max: 0.6, avg: 0.5 }], cloudrate: [{ date: day.date, min: 0.2, max: 0.4, avg: 0.3 }], visibility: [{ date: day.date, min: 10, max: 16, avg: 16 }],
  });
  assert.equal(mapCaiyunDays(cyDaysInput(0.5), 'imperial', 'cn')[0]?.precipMm, 12);
});

test('MET Norway 与 NWS 在 imperial 下保持毫米；NWS inch 上游先换算成毫米', () => {
  const metData: MetNorwayData = {
    properties: {
      timeseries: [{
        time: '2026-12-23T12:00:00Z',
        data: {
          instant: { details: { air_temperature: 10, wind_speed: 5, wind_from_direction: 180 } },
          next_1_hours: { summary: { symbol_code: 'lightrain' }, details: { precipitation_amount: 0.5 } },
        },
      }],
    },
  };
  const metImperial = buildMetNorwayBundle(metData, { ...query('imperial'), lat: 40.7, lon: -74, tz: 'America/New_York' }, '纽约');
  assert.equal(metImperial.current.precip.mmPerHour, 0.5);
  assert.equal(metImperial.hours[0]?.precipMm, 0.5);

  const nwsData: NwsData = {
    hourly: { properties: { updateTime: '2026-12-23T11:50:00Z', periods: [
      { startTime: '2026-12-23T12:00:00Z', isDaytime: true, temperature: 50, temperatureUnit: 'F', windSpeed: '5 mph', windDirection: 'N', shortForecast: 'Light Rain' },
    ] } },
    observation: { properties: {
      timestamp: '2026-12-23T11:55:00Z', textDescription: 'Light Rain', temperature: { value: 10, unitCode: 'wmoUnit:degC' },
      windDirection: { value: 0, unitCode: 'wmoUnit:degree_(angle)' }, windSpeed: { value: 2, unitCode: 'wmoUnit:m_s-1' },
      cloudLayers: [], precipitationLastHour: { value: 0.019685, unitCode: 'wmoUnit:in' },
    } },
    alerts: { features: [] },
  };
  const nwsQuery = { ...query('imperial'), lat: 40.7, lon: -74, tz: 'America/New_York' };
  const nwsImperial = buildNwsBundle(nwsData, nwsQuery, '纽约');
  assert.equal(nwsImperial.current.precip.mmPerHour, 0.5);
  assert.equal(buildNwsBundle(nwsData, { ...nwsQuery, units: 'metric' }, '纽约').current.precip.mmPerHour, 0.5);

  // 上游给 0.5 inch 时两种显示单位都得到 12.7 mm
  const heavyInch: NwsData = { ...nwsData, observation: { properties: { ...nwsData.observation!.properties, precipitationLastHour: { value: 0.5, unitCode: 'wmoUnit:in' } } } };
  assert.equal(buildNwsBundle(heavyInch, nwsQuery, '纽约').current.precip.mmPerHour, 12.7);
  assert.equal(buildNwsBundle(heavyInch, { ...nwsQuery, units: 'metric' }, '纽约').current.precip.mmPerHour, 12.7);
});
