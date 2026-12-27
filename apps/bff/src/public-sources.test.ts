import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { ScreenBundle, type ScreenQuery } from '@day24/contract';
import { buildMetNorwayBundle, type MetNorwayData } from './met-norway.js';
import { buildNwsBundle, fetchNws, isNwsCovered, nwsLocalObservation, type NwsData } from './nws.js';
import { clearPublicApiCache, getPublicJson } from './public-api.js';
import { buildFusedBundle, fuseBundleSources } from './weather-fusion.js';

const query: ScreenQuery = { lat: 40.7128, lon: -74.006, tz: 'America/New_York', hours: 2, days: 1, units: 'metric', aqiScale: 'us', lang: 'zh' };
const metData: MetNorwayData = {
  properties: {
    timeseries: [
      {
        time: '2026-12-23T12:00:00Z',
        data: {
          instant: { details: { air_temperature: 10, apparent_air_temperature: 9, relative_humidity: 55, dew_point_temperature: 2, air_pressure_at_sea_level: 1012, cloud_area_fraction: 25, wind_speed: 5, wind_speed_of_gust: 8, wind_from_direction: 180 } },
          next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 0.5 } },
        },
      },
      {
        time: '2026-12-23T13:00:00Z',
        data: {
          instant: { details: { air_temperature: 11, wind_speed: 4, wind_from_direction: 190 } },
          next_6_hours: { summary: { symbol_code: 'clearsky_night' }, details: { precipitation_amount: 6 } },
        },
      },
    ],
  },
};

const nwsData: NwsData = {
  hourly: { properties: { updateTime: '2026-12-23T11:50:00Z', periods: [
    { startTime: '2026-12-23T12:00:00Z', isDaytime: true, temperature: 68, temperatureUnit: 'F', probabilityOfPrecipitation: { value: 40, unitCode: 'wmoUnit:percent' }, relativeHumidity: { value: 50, unitCode: 'wmoUnit:percent' }, dewpoint: { value: 10, unitCode: 'wmoUnit:degC' }, windSpeed: '10 mph', windDirection: 'SW', shortForecast: 'Light Rain' },
    { startTime: '2026-12-23T13:00:00Z', isDaytime: false, temperature: 66, temperatureUnit: 'F', probabilityOfPrecipitation: { value: null, unitCode: 'wmoUnit:percent' }, windSpeed: '8 mph', windDirection: 'W', shortForecast: 'Clear' },
  ] } },
  observation: { properties: {
    timestamp: '2026-12-23T11:55:00Z', textDescription: 'Light Rain', temperature: { value: 20, unitCode: 'wmoUnit:degC' },
    relativeHumidity: { value: 50, unitCode: 'wmoUnit:percent' }, dewpoint: { value: 10, unitCode: 'wmoUnit:degC' },
    seaLevelPressure: { value: 101300, unitCode: 'wmoUnit:Pa' }, visibility: { value: 16000, unitCode: 'wmoUnit:m' },
    windDirection: { value: 225, unitCode: 'wmoUnit:degree_(angle)' }, windSpeed: { value: 5, unitCode: 'wmoUnit:m_s-1' }, windGust: { value: 10, unitCode: 'wmoUnit:m_s-1' },
    cloudLayers: [{ amount: 'FEW' }, { amount: 'BKN' }], precipitationLastHour: { value: 2, unitCode: 'wmoUnit:mm' },
  } },
  alerts: { features: [{ id: 'nws-alert-1', properties: { event: 'Flood Warning', severity: 'Severe', headline: 'Flood Warning for test area', sent: '2026-12-23T11:00:00Z', description: 'Official description', instruction: 'Follow local guidance', senderName: 'NOAA NWS' } }] },
};

const env = {
  DAY24_CACHE: { get: async () => null, put: async () => {} },
  QWEATHER_API_HOST: '', QWEATHER_PROJECT_ID: '', QWEATHER_KEY_ID: '', QWEATHER_PRIVATE_KEY_PEM: '',
};

beforeEach(() => clearPublicApiCache());

test('MET 保留缺测字段，按预报窗口换算降水并识别夜间天气', () => {
  const bundle = buildMetNorwayBundle(metData, query, '纽约');
  assert.equal(bundle.current.temperature, 10);
  assert.equal(bundle.current.humidity, 0.55);
  assert.equal(bundle.current.visibility, undefined);
  assert.equal(bundle.current.uvIndex, undefined);
  assert.equal(bundle.current.precip.mmPerHour, 0.5);
  assert.equal(bundle.hours[1]?.precipMm, 1);
  assert.equal(bundle.hours[1]?.pop, undefined);
  assert.equal(bundle.hours[1]?.condition, 'clearNight');
  assert.equal(ScreenBundle.safeParse(bundle).success, true);
});

test('NWS 映射观测单位、云层、阵风与官方预警，缺测概率不填零', () => {
  const bundle = buildNwsBundle(nwsData, query, '纽约');
  assert.equal(bundle.current.temperature, 20);
  assert.equal(bundle.current.pressure, 1013);
  assert.equal(bundle.current.visibility, 16);
  assert.equal(bundle.current.cloudCover, 0.75);
  assert.equal(bundle.current.wind.gust, 36);
  assert.equal(bundle.current.precip.mmPerHour, 2);
  assert.equal(bundle.hours[1]?.pop, undefined);
  assert.equal(bundle.hours[1]?.condition, 'clearNight');
  assert.equal(bundle.alerts[0]?.level, 'orange');
  assert.equal(bundle.alerts[0]?.source, 'NOAA NWS');
  assert.equal(isNwsCovered(query.lat, query.lon), true);
  assert.equal(isNwsCovered(39.9042, 116.4074), false);
});

test('NWS 无站点观测时使用真实逐时预报，不伪造气压、能见度或阵风', () => {
  const bundle = buildNwsBundle({ hourly: nwsData.hourly }, query, '纽约');
  assert.equal(bundle.current.temperature, 20);
  assert.equal(bundle.current.humidity, 0.5);
  assert.equal(bundle.current.dewPoint, 10);
  assert.equal(bundle.current.pressure, undefined);
  assert.equal(bundle.current.visibility, undefined);
  assert.equal(bundle.current.wind.gust, undefined);
});

test('三源融合剔除温度离群值并合并官方预警', () => {
  const primary = buildMetNorwayBundle(metData, query, '纽约');
  const consistent = buildMetNorwayBundle(structuredClone(metData), query, '纽约');
  consistent.current.temperature = 11;
  const outlier = buildNwsBundle(structuredClone(nwsData), query, '纽约');
  outlier.current.temperature = 40;
  const fused = fuseBundleSources({ id: 'met-norway', bundle: primary }, [
    { id: 'open-meteo', bundle: consistent },
    { id: 'nws', bundle: outlier },
  ]);
  assert.equal(fused.current.temperature, 10.5);
  assert.equal(fused.insights?.fusion?.sourceCount, 3);
  assert.ok((fused.insights?.fusion?.rejectedCount ?? 0) >= 1);
  assert.equal(fused.insights?.fusion?.agreement, 'divergent');
  assert.equal(fused.alerts.length, 1);
  assert.equal(primary.current.precip.mmPerHour, 0.5);
  assert.equal(ScreenBundle.safeParse(fused).success, true);
});

test('逐时融合按时间戳对齐不同时区偏移', () => {
  const primary = buildMetNorwayBundle(metData, query, '纽约');
  const supplement = buildMetNorwayBundle(structuredClone(metData), query, '纽约');
  supplement.hours[0]!.at = '2026-12-23T07:00:00-05:00';
  supplement.hours[0]!.temperature = 12;
  const fused = fuseBundleSources({ id: 'met-norway', bundle: primary }, [{ id: 'nws', bundle: supplement }]);
  assert.equal(fused.hours[0]?.temperature, 11.7);
});

test('彩云未配置且 Open-Meteo 失败时，MET 与 NWS 继续提供真实融合数据', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('open-meteo.com')) return new Response('unavailable', { status: 503 });
    if (url.includes('api.met.no')) return Response.json(metData);
    if (url.includes('/points/')) return Response.json({ properties: { forecastHourly: 'https://api.weather.gov/hourly', observationStations: 'https://api.weather.gov/stations' } });
    if (url.endsWith('/hourly')) return Response.json(nwsData.hourly);
    if (url.includes('/alerts/')) return Response.json(nwsData.alerts);
    if (url.endsWith('/stations')) return Response.json({ features: [{ id: 'https://api.weather.gov/stations/KNYC' }] });
    if (url.endsWith('/observations/latest')) return Response.json(nwsData.observation);
    throw new Error(`unexpected request ${url}`);
  };
  try {
    const bundle = await buildFusedBundle(env, query, '纽约');
    assert.equal(bundle.insights?.fusion?.sourceCount, 2);
    assert.equal(bundle.insights?.sources?.find((source) => source.id === 'caiyun')?.reason, 'not-configured');
    assert.equal(bundle.insights?.sources?.find((source) => source.id === 'open-meteo')?.reason, 'request-failed');
    assert.equal(bundle.alerts.length, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('所有真实来源失败时明确抛错，不生成替代天气', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response('unavailable', { status: 503 });
  try {
    await assert.rejects(buildFusedBundle(env, { ...query, lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' }, '北京'));
  } finally {
    globalThis.fetch = original;
  }
});

test('公共上游按 max-age 复用响应，避免重复消耗配额', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return Response.json({ value: 20 }, { headers: { 'cache-control': 'public, max-age=120' } });
  };
  try {
    const url = 'https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=1&lon=1';
    assert.deepEqual(await getPublicJson(url), { value: 20 });
    assert.deepEqual(await getPublicJson(url), { value: 20 });
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = original;
  }
});

test('NWS 按实际站点坐标选近站，跳过过期观测、远站和失败项', async () => {
  const original = globalThis.fetch;
  const now = Date.parse('2026-12-23T12:00:00Z');
  const requested: string[] = [];
  const station = (id: string, offset: number) => ({
    id: 'https://api.weather.gov/stations/' + id,
    geometry: { coordinates: [query.lon, query.lat + offset] },
    properties: { elevation: { value: 32, unitCode: 'wmoUnit:m' } },
  });
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes('/points/')) return Response.json({ properties: { forecastHourly: 'https://api.weather.gov/hourly', observationStations: 'https://api.weather.gov/stations' } });
    if (url.endsWith('/hourly')) return Response.json(nwsData.hourly);
    if (url.includes('/alerts/')) return Response.json(nwsData.alerts);
    if (url.endsWith('/stations')) return Response.json({ features: [
      station('FAR', 0.6), station('FRESH', 0.12), station('FAILED', 0.01), station('OLD', 0.001),
    ] });
    const name = url.split('/').at(-3)!;
    requested.push(name);
    if (name === 'FAILED') return new Response('unavailable', { status: 503 });
    if (name === 'OLD') return Response.json({ properties: { timestamp: '2026-12-23T09:00:00Z' } });
    if (name === 'FRESH') return Response.json(nwsData.observation);
    throw new Error('unexpected station request');
  };
  try {
    const data = await fetchNws(query, undefined, now);
    assert.ok(data);
    assert.equal(data.station?.id, 'FRESH');
    assert.equal(data.stationElevationM, 32);
    assert.equal(nwsLocalObservation(data, query)?.temperature, 20);
    assert.deepEqual(requested.sort(), ['FAILED', 'FRESH', 'OLD']);
  } finally {
    globalThis.fetch = original;
  }
});
