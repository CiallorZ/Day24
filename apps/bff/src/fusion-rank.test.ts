import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle, type ScreenBundle as Bundle } from '@day24/contract';
import type { LocalObservation } from './local-observation.js';
import { fuseBundleSources } from './weather-fusion.js';
import { leadWeight, primaryRank, sourceWeight } from './source-catalog.js';

function bundle(temperature: number, name: string): Bundle {
  return ScreenBundle.parse({
    place: { name, lat: 39.9, lon: 116.41, tz: 'Asia/Shanghai' },
    units: 'metric',
    updatedAt: '2026-12-24T04:00:00.000Z',
    current: {
      observedAt: '2026-12-24T04:00:00.000Z',
      condition: 'cloudy',
      text: name,
      temperature,
      feelsLike: temperature,
      humidity: 0.6,
      wind: { degree: 90, compass: '东', speed: 4, scale: 2 },
      precip: { mmPerHour: 0, type: 'none' },
    },
    hours: [],
    days: [],
    air: temperature === 10
      ? { at: '2026-12-24T04:00:00.000Z', aqi: 40, scale: 'cn', category: '优', primary: null, pollutants: [] }
      : { at: '2026-12-24T04:00:00.000Z', aqi: 90, scale: 'cn', category: '良', primary: null, pollutants: [] },
    alerts: [],
    sun: { sunrise: '07:00', solarNoon: '12:00', sunset: '17:00', goldenHour: '16:20', blueHour: '16:50', dayLengthMinutes: 600, polar: 'none' },
    attribution: { text: name, url: 'https://example.com' },
  });
}

test('主次按位置排：彩云、和风，然后才是当地官方', () => {
  assert.equal(primaryRank('caiyun', 39.9, 116.41), 0);
  assert.equal(primaryRank('qweather', 39.9, 116.41), 1);
  assert.ok(primaryRank('nws', 40.7, -74) < primaryRank('open-meteo', 40.7, -74));
  assert.ok(sourceWeight('caiyun', 39.9, 116.41) > sourceWeight('qweather', 39.9, 116.41));
  assert.ok(sourceWeight('qweather', 39.9, 116.41) > sourceWeight('open-meteo', 39.9, 116.41));
  assert.ok(sourceWeight('nws', 40.7, -74) > sourceWeight('qweather', 40.7, -74));
  assert.ok(sourceWeight('met-norway', 59.9, 10.7) > sourceWeight('met-norway', 1.3, 103.8));
});

test('东亚与北欧框缘权重线性过渡，内地城市仍保持主锚权重', () => {
  const southOut = sourceWeight('caiyun', 16.9, 110);
  const southIn = sourceWeight('caiyun', 17.1, 110);
  assert.ok(Math.abs(southIn - southOut) < 0.1);
  const nordicOut = sourceWeight('met-norway', 53.9, 10.7);
  const nordicIn = sourceWeight('met-norway', 54.1, 10.7);
  assert.ok(Math.abs(nordicIn - nordicOut) < 0.1);
  assert.ok(Math.abs(leadWeight('met-norway', 53.9, 10.7) - leadWeight('met-norway', 54.1, 10.7)) < 0.2);

  assert.equal(sourceWeight('caiyun', 39.9, 116.41), 1.6);
  assert.equal(sourceWeight('caiyun', 31.23, 121.47), 1.6);
  assert.ok(sourceWeight('caiyun', 39.9, 116.41) > sourceWeight('qweather', 39.9, 116.41));
  assert.equal(sourceWeight('met-norway', 59.91, 10.75), 1);
  assert.ok(sourceWeight('met-norway', 59.91, 10.75) > sourceWeight('open-meteo', 59.91, 10.75));
});

test('北京实况贴近彩云，和风只在容差内修正，空气仍用彩云', () => {
  const fused = fuseBundleSources(
    { id: 'caiyun', bundle: bundle(10, '彩云') },
    [{ id: 'qweather', bundle: bundle(12, '和风') }],
  );
  assert.equal(fused.current.text, '彩云');
  assert.equal(fused.current.temperature, 10.8);
  assert.equal(fused.air?.aqi, 40);
  assert.equal(fused.insights?.sources?.[0]?.id, 'caiyun');
  assert.equal(fused.insights?.sources?.[0]?.status, 'used');
});

test('和风与彩云差过容差时不平均，保留彩云', () => {
  const fused = fuseBundleSources(
    { id: 'caiyun', bundle: bundle(10, '彩云') },
    [{ id: 'qweather', bundle: bundle(16, '和风') }],
  );
  assert.equal(fused.current.temperature, 10);
  assert.equal(fused.insights?.fusion?.confidence, 'review');
});

const now = Date.parse('2026-12-24T04:00:00Z');
const primary = { id: 'caiyun' as const, bundle: bundle(10, '彩云') };
const localStation: LocalObservation = {
  source: 'nws', station: 'KNOW', temperature: 5, distanceKm: 2, observedAt: now - 10 * 60_000, elevationM: 44,
};

test('同海拔的近站将实况从冲突的模型值拉回实际观测，逐时预报不被改写', () => {
  const forecast = { forecast: { elevation: 50, current: {} } } as NonNullable<Parameters<typeof fuseBundleSources>[0]['openMeteo']>;
  const sources = [
    { id: 'nws' as const, bundle: bundle(11, 'NOAA'), observation: localStation },
    { id: 'open-meteo' as const, bundle: bundle(12, '模式'), openMeteo: forecast },
  ];
  const fused = fuseBundleSources(primary, sources, null, now);
  assert.equal(fused.current.temperature, 5);
  assert.equal(fused.insights?.fusion?.confidence, 'review');
  assert.deepEqual(fused.insights?.fusion?.temperatureObservation, {
    source: 'nws', distanceKm: 2, observedAt: '2026-12-24T03:50:00.000Z',
  });
  assert.deepEqual(fused.hours, primary.bundle.hours);
});

test('同一温度字段的 NOAA 与机场报告只选一票，且海拔差过大时温度回退', () => {
  const nws = { id: 'nws' as const, bundle: bundle(10, 'NOAA'), observation: { ...localStation, temperature: 10 } };
  const metar = { icao: 'KNOW', temperature: 10, weight: 0.8, distanceKm: 2, observedAt: now, elevationM: 44 };
  const paired = fuseBundleSources(primary, [nws], metar, now);
  assert.equal(paired.insights?.fusion?.sourceCount, 3);
  assert.equal(paired.insights?.fusion?.temperatureObservation?.source, 'metar');

  const forecast = { forecast: { elevation: 1800, current: {} } } as NonNullable<Parameters<typeof fuseBundleSources>[0]['openMeteo']>;
  const elevated = fuseBundleSources(primary, [nws, { id: 'open-meteo', bundle: bundle(10, '模式'), openMeteo: forecast }], metar, now);
  assert.equal(elevated.insights?.fusion?.temperatureObservation, undefined);
  assert.equal(elevated.current.temperature, 10);
});

test('风级根据最终融合风速和单位重新计算，不沿用主源的风级', () => {
  for (const [units, speed, expected] of [['metric', 11.2, 2], ['imperial', 8.7, 3]] as const) {
    const primary = bundle(10, '主源');
    const secondary = bundle(10, '补充');
    for (const entry of [primary, secondary]) {
      entry.units = units;
      entry.current.wind.speed = speed;
      entry.current.wind.scale = units === 'metric' ? 3 : 2;
    }
    const { current } = fuseBundleSources({ id: 'caiyun', bundle: primary }, [{ id: 'qweather', bundle: secondary }]);
    assert.equal(current.wind.speed, speed);
    assert.equal(current.wind.scale, expected);
  }
});
