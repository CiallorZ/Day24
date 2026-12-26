import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLACES, searchPlaces } from '../apps/bff/src/catalog.js';
import { canonicalPlace, canonicalPlaceId, normalizeSavedPlaces, legacyHongKongSnapshotKey } from '../apps/mobile/src/data/placeIdentity.js';

const hongKong = PLACES.find(place => place.id === 'hongkong')!;
const haikou = PLACES.find(place => place.id === 'haikou')!;
const oldHongKong = { ...hongKong, id: 'hk' };

test('旧香港城市 ID 与海口不再冲突', () => {
  assert.deepEqual(canonicalPlace(oldHongKong), hongKong);
  assert.deepEqual(canonicalPlace(haikou), haikou);
  assert.deepEqual(normalizeSavedPlaces([oldHongKong, haikou, hongKong]), [hongKong, haikou]);
  assert.equal(canonicalPlaceId('hk', oldHongKong.tz), 'hongkong');
  assert.equal(canonicalPlaceId('hk', haikou.tz), 'haikou');
});

test('香港旧快照仅替换 ID，保留查询坐标和全部参数', () => {
  const key = ['screen', 'hongkong', '22.319', '114.169', 'metric', 'cn', 48, 7];
  assert.equal(legacyHongKongSnapshotKey(JSON.stringify(key)), JSON.stringify(['screen', 'hk', ...key.slice(2)]));
  assert.equal(legacyHongKongSnapshotKey(JSON.stringify(['screen', 'hk', '20.044', '110.200', 'metric', 'cn', 48, 7])), undefined);
});

test('本地目录支持城市、行政区及 ID 检索，且香港海口保持独立', () => {
  assert.deepEqual(searchPlaces('海南').map(place => place.id), ['haikou', 'sanya']);
  assert.deepEqual(searchPlaces('香港').map(place => place.id), ['hongkong']);
  assert.ok(searchPlaces('北京').length > 0);
  assert.deepEqual(searchPlaces(''), []);
});
