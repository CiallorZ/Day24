import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WeatherText, type CurrentWeather, type WeatherCode } from '@day24/contract';
import {
  PRECIP_THRESHOLD_MM_H,
  precipThresholdForUnits,
  dropModelVisibility,
  reconcileCurrentWeather,
  clampGust,
  reconcileDayBounds,
  reconcileDayForecast,
  reconcileMinutelyWithCurrent,
  reconcileObservedVisibility,
  type MinutelyForecast,
} from './weather-semantics.js';

function current(condition: WeatherCode, mmPerHour?: number, units: 'metric' | 'imperial' = 'metric'): CurrentWeather {
  return {
    observedAt: '2026-12-23T15:00:00.000Z',
    condition,
    text: WeatherText[condition],
    temperature: 20,
    feelsLike: 20,
    wind: { speed: 8, scale: 2, degree: 90, compass: '东' },
    precip: { mmPerHour, type: 'none' },
  };
}

test('有效降水阈值统一为 0.2 mm/h，与显示单位无关（mmPerHour 固定毫米）', () => {
  assert.equal(PRECIP_THRESHOLD_MM_H, 0.2);
  assert.equal(precipThresholdForUnits(), 0.2);
});

test('晴与多云在痕迹量下保持原现象，不生成小雨', () => {
  for (const condition of ['clear', 'partlyCloudy', 'cloudy', 'overcast', 'unknown'] as const) {
    const result = reconcileCurrentWeather(current(condition, 0.1), 'metric');
    assert.equal(result.condition, condition);
    assert.equal(result.text, WeatherText[condition]);
    assert.equal(result.precip.type, 'none');
  }
});

test('达到阈值时按强度升级为小雨 / 雨 / 强降雨，并同步中文文案与降水类型', () => {
  const drizzle = reconcileCurrentWeather(current('overcast', 0.2), 'metric');
  assert.equal(drizzle.condition, 'drizzle');
  assert.equal(drizzle.text, '小雨');
  assert.equal(drizzle.precip.type, 'rain');

  const rain = reconcileCurrentWeather(current('partlyCloudy', 2.5), 'metric');
  assert.equal(rain.condition, 'rain');
  assert.equal(rain.text, '雨');
  assert.equal(rain.precip.type, 'rain');

  const heavy = reconcileCurrentWeather(current('overcast', 8), 'metric');
  assert.equal(heavy.condition, 'heavyRain');
  assert.equal(heavy.text, '强降雨');
  assert.equal(heavy.precip.type, 'rain');
});

test('雨雪与雨夹雪的降水类型由现象推导，雨夹雪不再落成 none', () => {
  const snow = reconcileCurrentWeather(current('snow', 0), 'metric');
  assert.equal(snow.precip.type, 'snow');
  assert.equal(snow.condition, 'snow');
  const sleet = reconcileCurrentWeather(current('sleet', 0), 'metric');
  assert.equal(sleet.precip.type, 'mixed');
  const thunder = reconcileCurrentWeather(current('thunder', 0), 'metric');
  assert.equal(thunder.precip.type, 'rain');
});

test('英制显示模式下当前强度仍按同一 mm/h 阈值升级现象', () => {
  const trace = reconcileCurrentWeather(current('overcast', 0.1, 'imperial'), 'imperial');
  assert.equal(trace.condition, 'overcast');
  const wet = reconcileCurrentWeather(current('overcast', 0.2, 'imperial'), 'imperial');
  assert.equal(wet.condition, 'drizzle');
  assert.equal(wet.precip.type, 'rain');
  assert.equal(wet.precip.mmPerHour, 0.2);
});

test('分钟级临近降水与当前强度共用证据，统一「现在」与「短时降水」口径', () => {
  const belowThreshold = reconcileCurrentWeather(current('overcast', 0), 'metric', 0.1);
  assert.equal(belowThreshold.condition, 'overcast');
  assert.equal(belowThreshold.precip.type, 'none');

  const nowcastWet = reconcileCurrentWeather(current('overcast', 0), 'metric', 0.3);
  assert.equal(nowcastWet.condition, 'drizzle');
  assert.equal(nowcastWet.text, '小雨');
  assert.equal(nowcastWet.precip.type, 'rain');
  assert.equal(nowcastWet.precip.mmPerHour, 0.3);

  const observedWet = reconcileCurrentWeather(current('overcast', 0.2), 'metric', 0.1);
  assert.equal(observedWet.condition, 'drizzle');
  assert.equal(observedWet.precip.type, 'rain');
});

test('雾、霾、沙尘等特殊现象不被降水覆盖，但降水类型仍按证据给出', () => {
  const fog = reconcileCurrentWeather(current('fog', 0.5), 'metric');
  assert.equal(fog.condition, 'fog');
  assert.equal(fog.text, '雾');
  assert.equal(fog.precip.type, 'rain');
  assert.equal(fog.precip.mmPerHour, 0.5);
});

test('雾或霾遇上微量降水时，现象、强度、类型与短时标题保持同一口径', () => {
  const fogTrace = reconcileCurrentWeather(current('fog', 0), 'metric', 0.3);
  assert.equal(fogTrace.condition, 'fog');
  assert.equal(fogTrace.text, '雾');
  assert.equal(fogTrace.precip.type, 'rain');
  assert.equal(fogTrace.precip.mmPerHour, 0.3);

  const hazeDry = reconcileCurrentWeather(current('haze', 0), 'metric', 0.1);
  assert.equal(hazeDry.condition, 'haze');
  assert.equal(hazeDry.precip.type, 'none');
  assert.equal(hazeDry.precip.mmPerHour, 0);

  const fogMinutely = reconcileMinutelyWithCurrent(
    { ...dryMinutely, precipitation: [0.3, 0.3, 0.1, 0, 0, 0, 0, 0], description: '当前有小雨，预计约 15 分钟后转停。' },
    fogTrace,
    'metric',
  );
  assert.match(fogMinutely?.description ?? '', /当前有雾，伴有小雨/);
  assert.doesNotMatch(fogMinutely?.description ?? '', /^当前有小雨/);

  const hazeMinutely = reconcileMinutelyWithCurrent(
    { ...dryMinutely, precipitation: [0.2, 0.2, 0, 0, 0, 0, 0, 0] },
    reconcileCurrentWeather(current('haze', 0), 'metric', 0.2),
    'metric',
  );
  assert.match(hazeMinutely?.description ?? '', /当前有霾，伴有小雨/);

  const snowMinutely = reconcileMinutelyWithCurrent(
    { ...dryMinutely, precipitation: [0.6, 0.6, 0.4, 0, 0, 0, 0, 0] },
    current('snow', 0.6),
    'metric',
  );
  assert.match(snowMinutely?.description ?? '', /当前有雪/);
  assert.doesNotMatch(snowMinutely?.description ?? '', /小雨/);
});

const dryMinutely: MinutelyForecast = {
  description: '预计约 105 分钟后开始下小雨，可能持续一段时间。',
  precipitation: [0, 0, 0, 0, 0, 0, 0, 0.5],
  probability: [],
  accumulation: [],
  stepMinutes: 15,
  source: 'open-meteo',
};

test('实况已在下雨而短时序列首点为 0 时，用实况校正「现在」点与短时描述', () => {
  const rainy = reconcileMinutelyWithCurrent(dryMinutely, current('drizzle', 0.9), 'metric');
  assert.equal(rainy?.precipitation[0], 0.9);
  assert.equal(rainy?.description, '当前有小雨，预计约 15 分钟后转停。');
  assert.equal(dryMinutely.precipitation[0], 0);

  const continuous = reconcileMinutelyWithCurrent(
    { ...dryMinutely, precipitation: [0, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4] },
    current('rain', 3.2),
    'metric',
  );
  assert.equal(continuous?.precipitation[0], 3.2);
  assert.equal(continuous?.description, '当前有中雨，未来两小时还会持续。');

  const trace = reconcileMinutelyWithCurrent(
    { ...dryMinutely, precipitation: Array(8).fill(0) },
    current('drizzle', 0.1),
    'metric',
  );
  assert.equal(trace?.precipitation[0], PRECIP_THRESHOLD_MM_H);
  assert.equal(trace?.description, '当前有小雨，预计约 15 分钟后转停。');

  const thunder = reconcileMinutelyWithCurrent(
    { ...dryMinutely, precipitation: Array(8).fill(0) },
    current('thunder', 5),
    'metric',
  );
  assert.equal(thunder?.description, '当前有雷阵雨，预计约 15 分钟后转停。');
});

test('英制显示模式下实况仍按同一 mm/h 回填短时「现在」点；非降雨现象与未下雨实况不改序列', () => {
  const imperial = reconcileMinutelyWithCurrent(
    { ...dryMinutely, precipitation: Array(8).fill(0) },
    current('drizzle', 0.9, 'imperial'),
    'imperial',
  );
  assert.equal(imperial?.precipitation[0], 0.9);

  const dry = reconcileMinutelyWithCurrent(dryMinutely, current('overcast', 0), 'metric');
  assert.equal(dry, dryMinutely);

  const snow = reconcileMinutelyWithCurrent(dryMinutely, current('snow', 0.5), 'metric');
  assert.equal(snow?.precipitation[0], 0.5);
  assert.match(snow?.description ?? '', /当前有雪/);

  const alreadyWet: MinutelyForecast = { ...dryMinutely, precipitation: [0.4, ...Array(7).fill(0)] };
  const aligned = reconcileMinutelyWithCurrent(alreadyWet, current('drizzle', 0.9), 'metric');
  assert.equal(aligned?.precipitation[0], 0.4);
  assert.match(aligned?.description ?? '', /当前有小雨/);
});

function day(overrides: Partial<Parameters<typeof reconcileDayForecast>[0]> = {}) {
  return {
    date: '2026-12-26',
    condition: 'overcast' as const,
    text: '阴',
    min: 4,
    max: 10,
    pop: 0,
    precipMm: 0,
    sunrise: '07:30',
    sunset: '16:50',
    ...overrides,
  };
}

test('日级预报：降水现象与 0% 概率冲突时丢弃 0%，保留正概率', () => {
  const wet = reconcileDayForecast(day({ condition: 'drizzle', text: '小雨', pop: 0 }));
  assert.equal('pop' in wet, false);

  const dry = reconcileDayForecast(day({ condition: 'overcast', text: '阴', pop: 0 }));
  assert.equal(dry.pop, 0);

  const low = reconcileDayForecast(day({ condition: 'drizzle', text: '小雨', pop: 0.2 }));
  assert.equal(low.pop, 0.2);

  const otherSource = reconcileDayForecast(day({ condition: 'drizzle', text: '小雨', pop: 0 }), [], 0.56, 0.2);
  assert.equal(otherSource.pop, 0.56);

  const allZero = reconcileDayForecast(day({ condition: 'drizzle', text: '小雨', pop: 0 }), [], 0, 0);
  assert.equal('pop' in allZero, false);
});

test('日级预报：高概率或达到阈值的降水强度会把主源干现象升级为权重最高的降水现象', () => {
  const rows = [
    { id: 'caiyun', weight: 1, value: day({ condition: 'partlyCloudy', text: '少云', pop: 0.7, precipMm: 0.6 }) },
    { id: 'open-meteo', weight: 1 / 3, value: day({ condition: 'snow', text: '雪', pop: 1, precipMm: 0.7 }) },
    { id: 'met-norway', weight: 0.75, value: day({ condition: 'heavyRain', text: '强降雨', pop: undefined, precipMm: 0.3 }) },
    { id: 'nws', weight: 0.9, value: day({ condition: 'snow', text: '雪', pop: 1 }) },
  ];
  const upgraded = reconcileDayForecast(day({ condition: 'partlyCloudy', text: '少云', pop: 0.7 }), rows, 0.87, 0.5);
  assert.equal(upgraded.condition, 'snow');
  assert.equal(upgraded.text, '雪');
  assert.equal(upgraded.pop, 0.87);

  const tieRows = [
    { id: 'open-meteo', weight: 0.75, value: day({ condition: 'drizzle', text: '小雨' }) },
    { id: 'met-norway', weight: 0.75, value: day({ condition: 'rain', text: '雨' }) },
  ];
  assert.equal(reconcileDayForecast(day({ condition: 'overcast', text: '阴', pop: 0.6 }), tieRows, 0.6, 0.4).condition, 'rain');

  assert.equal(reconcileDayForecast(day({ condition: 'partlyCloudy', text: '少云', pop: 0.49 }), rows, 0.49, 0.5).condition, 'partlyCloudy');
  assert.equal(reconcileDayForecast(day({ condition: 'partlyCloudy', text: '少云', pop: 0.1 }), rows, undefined, 0.4).condition, 'partlyCloudy');
  assert.equal(reconcileDayForecast(day({ condition: 'partlyCloudy', text: '少云', pop: 0.1 }), rows, undefined, 1).condition, 'snow');
  assert.equal(reconcileDayForecast(day({ condition: 'partlyCloudy', text: '少云', pop: 0.8 }), [], 0.8, 0.1).condition, 'partlyCloudy');
});

test('霾观测落入 10 km、雾落入 1 km 时丢掉偏高的模式能见度', () => {
  assert.equal(dropModelVisibility('haze', 6, 24, 'metric'), undefined);
  assert.equal(dropModelVisibility('haze', 6, 8, 'metric'), 8);
  assert.equal(dropModelVisibility('haze', 12, 24, 'metric'), 24);
  assert.equal(dropModelVisibility('fog', 0.6, 8, 'metric'), undefined);
  assert.equal(dropModelVisibility('fog', 0.6, 0.8, 'metric'), 0.8);
  assert.equal(dropModelVisibility('clear', 6, 24, 'metric'), 24);

  const haze = reconcileObservedVisibility({ ...current('haze'), visibility: 22 }, 6, 'metric');
  assert.equal(haze.visibility, 6);
  const fog = reconcileObservedVisibility({ ...current('fog'), visibility: 4 }, 0.4, 'metric');
  assert.equal(fog.visibility, 0.4);
});

test('日最高覆盖实况与逐时，且至少 6 小时里六成同现象时对齐日现象', () => {
  const hours = Array.from({ length: 8 }, (_, index) => ({
    at: `2026-12-24T${String(index + 8).padStart(2, '0')}:00:00+08:00`,
    condition: (index < 6 ? 'haze' : 'overcast') as 'haze' | 'overcast',
    temperature: index === 3 ? 16.4 : 10,
    feelsLike: 10,
    windSpeed: 4,
  }));
  const days = reconcileDayBounds(
    [day({ date: '2026-12-24', condition: 'overcast', text: '阴', max: 12, min: 4 })],
    hours,
    { ...current('haze'), observedAt: '2026-12-24T04:00:00.000Z', temperature: 15.2 },
    'Asia/Shanghai',
  );
  assert.equal(days[0]?.max, 16.4);
  assert.equal(days[0]?.condition, 'haze');
  assert.equal(days[0]?.text, '霾');

  const mixed = reconcileDayBounds(
    [day({ date: '2026-12-24', condition: 'overcast', text: '阴', max: 12 })],
    hours.map((hour, index) => ({ ...hour, condition: (index < 4 ? 'haze' : 'overcast') as 'haze' | 'overcast' })),
    { ...current('haze'), observedAt: '2026-12-24T04:00:00.000Z', temperature: 11 },
    'Asia/Shanghai',
  );
  assert.equal(mixed[0]?.condition, 'overcast');
});

test('14 日最高温校正按当地午夜分组，跨年逐时值不传给相邻日期', () => {
  const days = Array.from({ length: 14 }, (_, i) =>
    day({ date: new Date(Date.UTC(2026, 11, 31 + i)).toISOString().slice(0, 10), min: 2, max: 8 }));
  const hours = [
    { at: '2026-12-31T15:00:00Z', condition: 'clear' as const, temperature: 11, feelsLike: 10, windSpeed: 3 },
    { at: '2026-12-31T16:00:00Z', condition: 'clear' as const, temperature: 13, feelsLike: 12, windSpeed: 3 },
  ];
  const result = reconcileDayBounds(days, hours, { ...current('clear'), observedAt: hours[0]!.at, temperature: 9 }, 'Asia/Shanghai');
  assert.deepEqual(result.map((item) => item.max), [11, 13, ...Array(12).fill(8)]);
});

test('晚上只剩三小时时，实况霾不会被日预报少云单独盖住', () => {
  const eveningHours = [
    { at: '2026-12-24T21:00:00+08:00', condition: 'partlyCloudy' as const, temperature: 4, feelsLike: 3, windSpeed: 4 },
    { at: '2026-12-24T22:00:00+08:00', condition: 'partlyCloudy' as const, temperature: 3, feelsLike: 2, windSpeed: 4 },
    { at: '2026-12-24T23:00:00+08:00', condition: 'cloudy' as const, temperature: 3, feelsLike: 2, windSpeed: 3 },
  ];
  const hazeEvening = reconcileDayBounds(
    [day({ date: '2026-12-24', condition: 'partlyCloudy', text: '少云', max: 8, min: 1 })],
    eveningHours,
    { ...current('haze'), observedAt: '2026-12-24T13:00:00.000Z', temperature: 4 },
    'Asia/Shanghai',
  );
  assert.equal(hazeEvening[0]?.condition, 'haze');
  assert.equal(hazeEvening[0]?.text, '霾');

  const rainHours = eveningHours.map((hour) => ({ ...hour, condition: 'rain' as const }));
  const civilDay = [
    ...Array.from({ length: 12 }, (_, index) => ({
      at: `2026-12-24T${String(index + 8).padStart(2, '0')}:00:00+08:00`,
      condition: 'rain' as const,
      temperature: 6,
      feelsLike: 5,
      windSpeed: 5,
    })),
    ...rainHours,
  ];
  const rainyDay = reconcileDayBounds(
    [day({ date: '2026-12-24', condition: 'partlyCloudy', text: '少云', max: 8, min: 1 })],
    civilDay,
    { ...current('rain'), observedAt: '2026-12-24T13:00:00.000Z', temperature: 5 },
    'Asia/Shanghai',
  );
  assert.equal(rainyDay[0]?.condition, 'rain');
});

test('阵风不得低于平均风速', () => {
  assert.equal(clampGust(9.7, 8.6), 9.7);
  assert.equal(clampGust(9.7, 12), 12);
  assert.equal(clampGust(9.7, undefined), undefined);
});
