import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenBundle, type ScreenBundle as Bundle } from '@day24/contract';
import { fuseBundleSources } from './weather-fusion.js';
import { primaryRank, sourceWeight } from './source-catalog.js';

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
