import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLACES } from '../apps/bff/src/catalog.js';
import { canonicalPlace, canonicalPlaceId, normalizeSavedPlaces, legacyHongKongSnapshotKey } from '../apps/mobile/src/data/placeIdentity.js';

const hongKong = PLACES.find(place => place.id === 'hongkong')!;
const haikou = PLACES.find(place => place.id === 'hk')!;
const oldHongKong = { ...hongKong, id: 'hk' };

test('旧香港城市 ID 与海口不再冲突', () => {
  assert.deepEqual(canonicalPlace(oldHongKong), hongKong);
  assert.deepEqual(canonicalPlace(haikou), haikou);
  assert.deepEqual(normalizeSavedPlaces([oldHongKong, haikou, hongKong]), [hongKong, haikou]);
  assert.equal(canonicalPlaceId('hk', oldHongKong.tz), 'hongkong');
  assert.equal(canonicalPlaceId('hk', haikou.tz), 'hk');
});

test('香港旧快照仅替换 ID，保留查询坐标和全部参数', () => {
  const key = ['screen', 'hongkong', '22.319', '114.169', 'metric', 'cn', 48, 7];
  assert.equal(legacyHongKongSnapshotKey(JSON.stringify(key)), JSON.stringify(['screen', 'hk', ...key.slice(2)]));
  assert.equal(legacyHongKongSnapshotKey(JSON.stringify(['screen', 'hk', '20.044', '110.200', 'metric', 'cn', 48, 7])), undefined);
});
