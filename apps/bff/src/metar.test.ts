import assert from 'node:assert/strict';
import { test } from 'node:test';
import { metarBounds, parseMetarVisibilityMiles, selectMetar } from './metar.js';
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

test('METAR 能见度解析 10+、分数英里与 CAVOK', () => {
  assert.equal(parseMetarVisibilityMiles(6), 6);
  assert.equal(parseMetarVisibilityMiles('10+'), 10);
  assert.equal(parseMetarVisibilityMiles('6+'), 6);
  assert.equal(parseMetarVisibilityMiles('1 1/2'), 1.5);
  assert.equal(parseMetarVisibilityMiles('1/2'), 0.5);
  assert.ok(Math.abs((parseMetarVisibilityMiles('CAVOK') ?? 0) - 10 / 1.609344) < 1e-9);

  const plus = selectMetar([
    { icaoId: 'ZBAA', temp: 1, obsTime: now / 1000, lat: 40.082, lon: 116.603, visib: '10+' },
  ], 39.9, 116.41, 'metric', now);
  assert.ok((plus?.visibility ?? 0) >= 16);

  const fraction = selectMetar([
    { icaoId: 'ZBAA', temp: 1, obsTime: now / 1000, lat: 40.082, lon: 116.603, visib: '1 1/2' },
  ], 39.9, 116.41, 'metric', now);
  assert.equal(fraction?.visibility, 2.4);

  const cavok = selectMetar([
    { icaoId: 'ZBAA', temp: 1, obsTime: now / 1000, lat: 40.082, lon: 116.603, visib: 'CAVOK' },
  ], 39.9, 116.41, 'metric', now);
  assert.equal(cavok?.visibility, 10);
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

test('近站旧报遇到稍远的新报时优先新报，未来报告与非法经纬度不参与', () => {
  const report = { temp: 9, obsTime: now / 1000, lat: 39.9 };
  const selected = selectMetar([
    { ...report, icaoId: 'OLD', lon: 116.41, obsTime: report.obsTime - 85 * 60 },
    { ...report, icaoId: 'FUTURE', lon: 116.41, obsTime: report.obsTime + 15 * 60 },
    { ...report, icaoId: 'INVALID', lon: 116.41 + 360 },
    { ...report, icaoId: 'FRESH', lon: 116.51 },
  ], 39.9, 116.41, 'metric', now);
  assert.equal(selected?.icao, 'FRESH');
});

test('机场边界框按纬度扩展，覆盖跨日期变更线的近站', () => {
  const [west, east] = metarBounds(80, 179.95).map(bounds => bounds.split(',').map(Number));
  assert.ok(west && east);
  assert.equal(west[3], 180);
  assert.equal(east[1], -180);
  assert.ok((west[1] ?? 180) < 178.5);
  assert.ok((east[3] ?? -180) > -178.5);
  assert.equal(metarBounds(90, 0).length, 1);
});
