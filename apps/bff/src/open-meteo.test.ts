import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle, type ScreenQuery } from '@day24/contract';
import worker from './index.js';
import { clearPublicApiCache } from './public-api.js';
import { mockProvider } from '../../../apps/mobile/src/data/providers/mock.js';
import { buildOpenMeteoBundle, mapOpenMeteoMinutely, openMeteoWeatherCode, type OpenMeteoData } from './open-meteo.js';
import { buildFusedBundle, fuseBundleSources, fuseBundles } from './weather-fusion.js';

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
  assert.equal(buildOpenMeteoBundle({ ...data, forecast: { ...data.forecast, daily: { ...data.forecast.daily, precipitation_sum: [12] } } }, query, '佛山').days[0]?.precipMm, 12);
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
  secondary.days = secondary.days.slice(0, 1).map((day) => ({ ...day, date: primary.days[0]!.date }));
  secondary.days.push({ ...secondary.days[0]!, date: '2099-01-01' });
  const fused = fuseBundles(primary, secondary, data);
  assert.equal(fused.current.temperature, 20.2);
  assert.equal(fused.current.wind.degree, 352);
  assert.equal(fused.current.wind.gust, 31);
  assert.equal(fused.current.uvIndex, 6);
  assert.equal(fused.days.length, 2);
  assert.deepEqual(fused.days.map((day) => day.date).sort(), [primary.days[0]!.date, '2099-01-01'].sort());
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
  primary.air = { ...secondary.air!, scale: 'cn' };
  assert.deepEqual(fuseBundles(primary, secondary, data).insights?.airTrend, []);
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
    assert.equal(bundle.insights?.sources?.find((item) => item.id === 'open-meteo')?.status, 'used');
    assert.equal(ScreenBundle.safeParse(bundle).success, true);
  } finally {
    globalThis.fetch = original;
  }
});

test('逐日接口按当地日期补齐短主源，隔离 1、7、14 日请求，缺日不借用第 15 天', async (t) => {
  const start = Date.parse('2026-12-22T00:00:00+08:00') / 1000;
  const timestamps = Array.from({ length: 14 }, (_, index) => start + index * 86400);
  const dates = timestamps.map((time) => new Intl.DateTimeFormat('en-CA', { timeZone: query.tz }).format(time * 1000));
  const env = {
    DAY24_CACHE: { get: async () => null, put: async () => {} },
    QWEATHER_API_HOST: '', QWEATHER_PROJECT_ID: '', QWEATHER_KEY_ID: '', QWEATHER_PRIVATE_KEY_PEM: '',
  };
  const requests: number[] = [];
  let missing = false;
  clearPublicApiCache();
  t.after(clearPublicApiCache);
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    const url = new URL(input);
    if (url.hostname === 'api.met.no') {
      // 主源只覆盖前 7 天，当地零点对应前一天 UTC。
      return Response.json({ properties: { timeseries: timestamps.slice(0, 7).map((time) => ({
        time: new Date(time * 1000).toISOString(),
        data: { instant: { details: { air_temperature: 20, wind_speed: 2 } }, next_1_hours: { summary: { symbol_code: 'fair_day' } } },
      })) } });
    }
    if (url.hostname === 'air-quality-api.open-meteo.com') return Response.json(data.air);
    if (url.hostname !== 'api.open-meteo.com') return Response.json([]);
    const count = Number(url.searchParams.get('forecast_days'));
    requests.push(count);
    const time = timestamps.slice(0, count);
    if (missing) time.push(start - 86400, start + 14 * 86400);
    return Response.json({ ...data.forecast, daily: {
      ...data.forecast.daily, time, weather_code: time.map(() => 0),
      temperature_2m_min: time.map((_, index) => missing && index === 10 ? null : index),
      temperature_2m_max: time.map(() => 25),
    } });
  });

  async function load(days: number) {
    const req = new Request('https://example.org/v1/screen?lat=23.02&lon=113.12&tz=Asia/Shanghai&days=' + days);
    const response = await worker.fetch(req, env);
    assert.equal(response.status, 200);
    const result = ScreenBundle.parse(await response.json());
    assert.equal(result.insights?.coverage.dailyCount, result.days.length);
    assert.equal(result.insights?.sources?.find((item) => item.status === 'used')?.id, 'met-norway');
    return result.days;
  }
  for (const count of [1, 7, 14]) {
    const days = await load(count);
    assert.deepEqual(days.map((day) => day.date), dates.slice(0, count));
    if (count === 14) assert.equal(days.at(-1)?.min, 13);
  }
  missing = true;
  assert.deepEqual((await load(14)).map((day) => day.date), dates.filter((_, index) => index !== 10));
  assert.deepEqual(requests, [1, 7, 14, 14]);
});

test('主源缺日时同日的多个辅源仍融合，乱序与同源重复不改变权重', () => {
  const primary = buildOpenMeteoBundle(data, query, '佛山');
  const day = primary.days[0]!;
  const later = { ...day, date: '2027-01-04', min: 9, max: 19, condition: 'cloudy' as const, text: '多云' };
  const gap = { ...day, date: '2026-12-23' };
  const rainy = { ...later, min: 11, max: 21, condition: 'rain' as const, text: '雨', pop: 0.8 };
  const fused = fuseBundleSources({ id: 'caiyun', bundle: primary }, [
    { id: 'qweather', bundle: { ...primary, days: [later, gap, { ...later, max: 50 }] } },
    { id: 'open-meteo', bundle: { ...primary, days: [rainy] } },
  ]);
  assert.deepEqual(fused.days.map((item) => item.date), [day.date, gap.date, later.date]);
  assert.equal(fused.insights?.coverage.dailyCount, 3);
  assert.equal(fused.days[2]?.condition, 'rain');
  assert.ok(fused.days[2]!.max > 19 && fused.days[2]!.max < 21);
});

test('逐日日期都无效时不从实况或相邻日编造预报，覆盖数为零', () => {
  const bundle = buildOpenMeteoBundle(data, query, '佛山');
  const day = bundle.days[0]!;
  bundle.days = [
    { ...day, date: '2026-12-21' }, { ...day, date: '2027-01-05' },
    { ...day, date: '2026-12-32' }, { ...day, min: 26, max: 25 },
  ];
  const result = fuseBundleSources({ id: 'open-meteo', bundle }, [], null, Date.parse(bundle.current.observedAt), 14);
  assert.deepEqual(result.days, []);
  assert.equal(result.insights?.coverage.dailyCount, 0);
});

test('Open-Meteo 按响应偏移还原逐日日期，纽约跨夏令时回拨不重复或漏日', () => {
  const tz = 'America/New_York';
  const sample = structuredClone(data);
  const start = Date.parse('2026-10-31T00:00:00-04:00') / 1000;
  const time = Array.from({ length: 14 }, (_, i) => start + i * 86400);
  sample.forecast.timezone = tz;
  sample.forecast.utc_offset_seconds = -4 * 3600;
  sample.forecast.current.time = start;
  sample.forecast.daily = {
    ...sample.forecast.daily, time, temperature_2m_min: time.map(() => 1), temperature_2m_max: time.map(() => 12),
  };
  const bundle = buildOpenMeteoBundle(sample, { ...query, days: 14, tz, lat: 40.71, lon: -74.01 }, '纽约');
  const dates = bundle.days.map((day) => day.date);
  assert.equal(new Set(dates).size, 14);
  assert.deepEqual(dates.slice(0, 3), ['2026-10-31', '2026-11-01', '2026-11-02']);
  assert.equal(dates.at(-1), '2026-11-13');
});

test('逐日缺测不映射成晴、零度、静风或午夜，真实零度保留', () => {
  const sample = structuredClone(data);
  sample.forecast.daily = {
    ...sample.forecast.daily, time: [1797868800, 1797955200, 1798041600],
    temperature_2m_min: [null, 0, -2], temperature_2m_max: [4, 8, null],
    weather_code: [0, null, 0],
  };
  const result = buildOpenMeteoBundle(sample, { ...query, days: 14 }, '佛山');
  assert.equal(result.days.length, 1);
  const day = result.days[0]!;
  assert.equal(day.date, '2026-12-23');
  assert.equal(day.min, 0);
  assert.equal(day.condition, 'unknown');
  assert.equal(day.windSpeed, undefined);
  assert.equal(day.windGust, undefined);
  assert.equal(day.windDirection, undefined);
  assert.equal(day.sunrise, '--:--');
  assert.equal(day.sunset, '--:--');
  assert.notEqual(result.sun.sunrise, '--:--');
});

test('Open-Meteo 15 分钟降水换算为 mm/h 并生成短时描述', () => {
  const withMinutely = structuredClone(data);
  withMinutely.forecast.current.time = 1797897600;
  withMinutely.forecast.minutely_15 = {
    time: [1797897600, 1797898500, 1797899400, 1797900300, 1797901200, 1797902100, 1797903000, 1797903900, 1797904800],
    precipitation: [9, 0, 0.2, 0.2, 0.2, 0.2, 0, 0, 0],
  };
  const minutely = mapOpenMeteoMinutely(withMinutely);
  assert.equal(minutely?.stepMinutes, 15);
  assert.equal(minutely?.source, 'open-meteo');
  assert.deepEqual(minutely?.precipitation, [0, 0.8, 0.8, 0.8, 0.8, 0, 0, 0]);
  assert.equal(minutely?.description, '预计约 15 分钟后开始下小雨，持续约 60 分钟。');

  const bundle = buildOpenMeteoBundle(withMinutely, query, '佛山');
  assert.equal(bundle.insights?.coverage.minutelyAvailable, true);
  assert.equal(bundle.insights?.minutely?.stepMinutes, 15);
  assert.equal(ScreenBundle.safeParse(bundle).success, true);
});

test('短时降水统一使用 0.2 mm/h 阈值，并按当前强度而不是两小时峰值选文案', () => {
  const times = [1797897600, 1797898500, 1797899400, 1797900300, 1797901200, 1797902100, 1797903000, 1797903900, 1797904800];
  const minutelyOf = (values: number[]) => {
    const next = structuredClone(data);
    next.forecast.current.time = times[0]!;
    next.forecast.minutely_15 = { time: times, precipitation: values };
    return mapOpenMeteoMinutely(next);
  };

  const trace = minutelyOf([9, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03]);
  assert.deepEqual(trace?.precipitation.slice(0, 3), [0.1, 0.1, 0.1]);
  assert.equal(trace?.description, '未来两小时没有明显降水。');

  const light = minutelyOf([0, 0.05, 0.05, 0.05, 0.05, 0, 0, 0, 0]);
  assert.deepEqual(light?.precipitation.slice(0, 5), [0.2, 0.2, 0.2, 0.2, 0]);
  assert.equal(light?.description, '当前有小雨，预计约 60 分钟后转停。');

  const currentVsPeak = minutelyOf([0, 0.05, 0.05, 0.05, 2.5, 2.5, 2.5, 2.5, 2.5]);
  assert.equal(currentVsPeak?.description, '当前有小雨，未来两小时还会持续。');

  const upcoming = minutelyOf([9, 0, 0, 0.05, 2.5, 0, 0, 0, 0]);
  assert.equal(upcoming?.description, '预计约 30 分钟后开始下大雨，持续约 30 分钟。');
});

test('Open-Meteo 当前现象与降水强度按统一口径对齐', () => {
  const trace = structuredClone(data);
  trace.forecast.current.weather_code = 3;
  trace.forecast.current.precipitation = 0.1;
  const overcast = buildOpenMeteoBundle(trace, query, '佛山');
  assert.equal(overcast.current.condition, 'overcast');
  assert.equal(overcast.current.text, '阴');
  assert.equal(overcast.current.precip.type, 'none');

  const wet = structuredClone(data);
  wet.forecast.current.weather_code = 3;
  wet.forecast.current.precipitation = 0.2;
  const raining = buildOpenMeteoBundle(wet, query, '佛山');
  assert.equal(raining.current.condition, 'drizzle');
  assert.equal(raining.current.text, '小雨');
  assert.equal(raining.current.precip.type, 'rain');
});

test('Open-Meteo 实况为雨而 15 分钟序列首点为 0 时，短时描述跟随实况', () => {
  const times = [1797897600, 1797898500, 1797899400, 1797900300, 1797901200, 1797902100, 1797903000, 1797903900, 1797904800];
  const rainy = structuredClone(data);
  rainy.forecast.current.time = times[0]!;
  rainy.forecast.current.weather_code = 63;
  rainy.forecast.current.precipitation = 0.9;
  rainy.forecast.minutely_15 = { time: times, precipitation: Array(9).fill(0) };
  const bundle = buildOpenMeteoBundle(rainy, query, '佛山');
  assert.equal(bundle.current.condition, 'rain');
  assert.equal(bundle.insights?.minutely?.precipitation[0], 0.9);
  assert.equal(bundle.insights?.minutely?.description, '当前有小雨，预计约 15 分钟后转停。');
});

test('融合后的当前现象与分钟级临近降水共用 0.2 mm/h 阈值', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.current.condition = 'overcast';
  primary.current.text = '阴';
  primary.current.precip = { mmPerHour: 0, type: 'none' };
  const times = [1797897600, 1797898500, 1797899400, 1797900300, 1797901200, 1797902100, 1797903000, 1797903900, 1797904800];

  const traceData = structuredClone(data);
  traceData.forecast.current.time = times[0]!;
  traceData.forecast.current.precipitation = 0;
  traceData.forecast.minutely_15 = { time: times, precipitation: [0, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.03] };
  const traceFused = fuseBundles(primary, buildOpenMeteoBundle(traceData, query, '佛山'), traceData);
  assert.equal(traceFused.current.condition, 'overcast');
  assert.equal(traceFused.current.precip.type, 'none');

  const nowcastData = structuredClone(data);
  nowcastData.forecast.current.time = times[0]!;
  nowcastData.forecast.current.precipitation = 0;
  nowcastData.forecast.minutely_15 = { time: times, precipitation: [0, 0.05, 0.05, 0.05, 0.05, 0, 0, 0, 0] };
  const nowcastFused = fuseBundles(primary, buildOpenMeteoBundle(nowcastData, query, '佛山'), nowcastData);
  assert.equal(nowcastFused.current.condition, 'drizzle');
  assert.equal(nowcastFused.current.text, '小雨');
  assert.equal(nowcastFused.current.precip.type, 'rain');
  assert.equal(ScreenBundle.safeParse(nowcastFused).success, true);
});

test('融合时实况小雨会校正另一来源的短时序列首点，避免「当前有雨」与「没有降水」并存', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.current.condition = 'drizzle';
  primary.current.text = '小雨';
  primary.current.precip = { mmPerHour: 0.9, type: 'rain' };
  const times = [1797897600, 1797898500, 1797899400, 1797900300, 1797901200, 1797902100, 1797903000, 1797903900, 1797904800];
  const dryData = structuredClone(data);
  dryData.forecast.current.time = times[0]!;
  dryData.forecast.current.weather_code = 3;
  dryData.forecast.current.precipitation = 0;
  dryData.forecast.minutely_15 = { time: times, precipitation: Array(9).fill(0) };
  const fused = fuseBundles(primary, buildOpenMeteoBundle(dryData, query, '佛山'), dryData);
  assert.equal(fused.current.condition, 'drizzle');
  assert.equal(fused.current.precip.mmPerHour, 0.8);
  assert.equal(fused.insights?.minutely?.precipitation[0], 0.8);
  assert.equal(fused.insights?.minutely?.description, '当前有小雨，预计约 15 分钟后转停。');
  assert.equal(ScreenBundle.safeParse(fused).success, true);
});

test('彩云缺少分钟级降水时由 Open-Meteo 15 分钟降水兜底，彩云有数据时保持主源优先', async () => {
  const withMinutely = structuredClone(data);
  withMinutely.forecast.current.time = 1797897600;
  withMinutely.forecast.minutely_15 = {
    time: [1797897600, 1797898500, 1797899400, 1797900300, 1797901200, 1797902100, 1797903000, 1797903900, 1797904800],
    precipitation: [0, 0, 0.2, 0.2, 0.2, 0.2, 0, 0, 0],
  };
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  const secondary = buildOpenMeteoBundle(withMinutely, query, '佛山');
  const fused = fuseBundles(primary, secondary, withMinutely);
  assert.equal(fused.insights?.coverage.minutelyAvailable, true);
  assert.equal(fused.insights?.minutely?.source, 'open-meteo');
  assert.equal(fused.insights?.minutely?.stepMinutes, 15);

  primary.insights = {
    lifeIndices: [],
    airTrend: [],
    minutely: { precipitation: [0, 0.5], probability: [], accumulation: [], stepMinutes: 1, source: 'caiyun' },
    coverage: { hourlyCount: primary.hours.length, dailyCount: primary.days.length, minutelyAvailable: true, alertsAvailable: true },
  };
  const preferred = fuseBundles(primary, secondary, withMinutely);
  assert.equal(preferred.insights?.minutely?.source, 'caiyun');
  assert.deepEqual(preferred.insights?.minutely?.precipitation, [0, 0.5]);
});

test('融合日预报：主源小雨的 0% 概率视为缺测，采用其他来源有效概率', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.days[0] = { ...primary.days[0]!, condition: 'drizzle', text: '小雨', pop: 0, precipMm: 0 };
  const secondary = buildOpenMeteoBundle(data, query, '佛山');
  secondary.days[0] = { ...secondary.days[0]!, date: primary.days[0]!.date, condition: 'drizzle', text: '小雨', pop: 0.56, precipMm: 0.2 };
  const fused = fuseBundles(primary, secondary, data);
  const today = fused.days.find((day) => day.date === primary.days[0]!.date)!;
  assert.equal(today.condition, 'drizzle');
  assert.equal(today.pop, 0.56);
  assert.equal(ScreenBundle.safeParse(fused).success, true);
});

test('融合日预报：主源干现象遇到高降水概率时升级为降水现象，且不输出「小雨 0%」', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'fs', name: '佛山', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.days[0] = { ...primary.days[0]!, condition: 'partlyCloudy', text: '少云', pop: 0.7, precipMm: 0.6 };
  const secondary = buildOpenMeteoBundle(data, query, '佛山');
  secondary.days[0] = { ...secondary.days[0]!, date: primary.days[0]!.date, condition: 'snow', text: '雪', pop: 1, precipMm: 0.7 };
  const fused = fuseBundles(primary, secondary, data);
  const today = fused.days.find((day) => day.date === primary.days[0]!.date)!;
  assert.equal(today.condition, 'snow');
  assert.equal(today.text, '雪');
  assert.ok((today.pop ?? 0) >= 0.7);

  primary.days[0] = { ...primary.days[0]!, condition: 'drizzle', text: '小雨', pop: 0, precipMm: 0 };
  secondary.days[0] = { ...secondary.days[0]!, condition: 'overcast', text: '阴', pop: 0, precipMm: 0 };
  const zero = fuseBundles(primary, secondary, data);
  const zeroToday = zero.days.find((day) => day.date === primary.days[0]!.date)!;
  assert.equal(zeroToday.condition, 'drizzle');
  assert.equal('pop' in zeroToday, false);
});

test('彩云本站气压按 Open-Meteo 海平面/地面气压比订正，融合湿度保留三位小数', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'ls', name: '拉萨', lat: 29.65, lon: 91.13, tz: 'Asia/Shanghai' }, hours: 48, days: 7, units: 'metric', aqiScale: 'cn' });
  primary.current.pressure = 652;
  primary.current.temperature = 4;
  primary.current.humidity = 0.1124;
  primary.hours = primary.hours.map((hour) => ({ ...hour, pressure: 652, humidity: 0.1124 }));
  const lhasa: OpenMeteoData = {
    ...data,
    forecast: {
      ...data.forecast,
      elevation: 3650,
      current: { ...data.forecast.current, temperature_2m: 4, surface_pressure: 653, pressure_msl: 1014.6, relative_humidity_2m: 11.24, cloud_cover: 0.4 },
      hourly: { ...data.forecast.hourly, surface_pressure: [653], pressure_msl: [1014.6], relative_humidity_2m: [11.24], cloud_cover: [0.4] },
    },
  };
  const fused = fuseBundles(primary, buildOpenMeteoBundle(lhasa, { ...query, lat: 29.65, lon: 91.13, aqiScale: 'cn' }, '拉萨'), lhasa);
  assert.ok((fused.current.pressure ?? 0) > 1000);
  assert.equal(fused.current.humidity, 0.112);
});

test('融合后阵风不低于风速，辅源降水现象达到六成权重时才改写小时现象', async () => {
  const primary = await mockProvider.getScreen({ place: { id: 'sg', name: '新加坡', lat: 1.3, lon: 103.8, tz: 'Asia/Singapore' }, hours: 48, days: 7, units: 'metric', aqiScale: 'us' });
  primary.current.wind.speed = 9.7;
  primary.current.wind.gust = 8.6;
  primary.hours[0] = { ...primary.hours[0]!, condition: 'partlyCloudy' };
  const secondary = buildOpenMeteoBundle(data, { ...query, lat: 1.3, lon: 103.8, tz: 'Asia/Singapore' }, '新加坡');
  secondary.current.wind.speed = 9.7;
  secondary.current.wind.gust = 8.6;
  secondary.hours[0] = { ...secondary.hours[0]!, at: primary.hours[0]!.at, condition: 'rain' };
  const fused = fuseBundles(primary, secondary, data);
  assert.ok((fused.current.wind.gust ?? 0) >= fused.current.wind.speed);

  const rainy = fuseBundleSources(
    { id: 'open-meteo', bundle: { ...primary, hours: [{ ...primary.hours[0]!, condition: 'overcast' }] } },
    [
      { id: 'met-norway', bundle: { ...secondary, hours: [{ ...secondary.hours[0]!, condition: 'rain' }] } },
      { id: 'nws', bundle: { ...secondary, hours: [{ ...secondary.hours[0]!, condition: 'rain' }] } },
    ],
  );
  assert.equal(rainy.hours[0]?.condition, 'rain');

  const quiet = fuseBundleSources(
    { id: 'caiyun', bundle: { ...primary, hours: [{ ...primary.hours[0]!, condition: 'overcast' }] } },
    [{ id: 'open-meteo', bundle: { ...secondary, hours: [{ ...secondary.hours[0]!, condition: 'rain' }] } }],
  );
  assert.equal(quiet.hours[0]?.condition, 'overcast');
});
