import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectMetar } from './metar.js';
import { leadWeight } from './source-catalog.js';

const now = Date.parse('2026-12-24T05:00:00.000Z');

test('最近的新鲜机场观测才参与，远站、旧报和可变风向被丢掉', () => {
  const selected = selectMetar([
    { icaoId: 'FAR', temp: 20, obsTime: now / 1000, lat: 41.2, lon: 116.6, wspd: 10, wdir: 90, visib: 6, altim: 29.92 },
    { icaoId: 'OLD', temp: 0, obsTime: now / 1000 - 3 * 3600, lat: 39.91, lon: 116.42 },
    { icaoId: 'ZBAA', temp: 1, dewp: -7, obsTime: now / 1000, lat: 40.082, lon: 116.603, wspd: 2, wdir: 'VRB', visib: 4.35, altim: 1031 },
  ], 39.9, 116.41, 'metric', now);
  assert.equal(selected?.icao, 'ZBAA');
  assert.equal(selected?.temperature, 1);
  assert.equal(selected?.dewPoint, -7);
  assert.equal(selected?.windDegree, undefined);
  assert.equal(selected?.windSpeed, 3.7);
  assert.equal(selected?.visibility, 7);
  assert.equal(selected?.pressureHpa, 1031);
  assert.ok((selected?.distanceKm ?? 99) < 30);
  assert.ok((selected?.weight ?? 0) > 0.2 && (selected?.weight ?? 1) < 0.9);
});

test('短时局地权重大，一天以后全球模式超过衰减后的彩云', () => {
  const caiyunNow = leadWeight('caiyun', 39.9, 116.41, 0);
  const modelNow = leadWeight('open-meteo', 39.9, 116.41, 0);
  const caiyunLater = leadWeight('caiyun', 39.9, 116.41, 36);
  const modelLater = leadWeight('open-meteo', 39.9, 116.41, 36);
  assert.ok(caiyunNow > modelNow * 5);
  assert.ok(modelLater > caiyunLater);
  assert.ok(leadWeight('nws', 40.7, -74, 36) > modelLater);
  assert.ok(leadWeight('met-norway', 1.3, 103.8, 36) < leadWeight('open-meteo', 1.3, 103.8, 36));
});
