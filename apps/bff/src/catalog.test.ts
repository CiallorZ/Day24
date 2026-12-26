import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesPlaceExactly, searchPlaces } from './catalog.js';

test('本地目录支持常用英文与拼音别名', () => {
  assert.equal(searchPlaces('Beijing')[0]?.id, 'bj');
  assert.equal(searchPlaces('Shanghai')[0]?.id, 'sh');
  assert.equal(searchPlaces('Foshan')[0]?.id, 'foshan');
  assert.equal(searchPlaces('Hong Kong')[0]?.id, 'hongkong');
  assert.deepEqual(searchPlaces('New York'), []);
});

test('海口与佛山使用稳定且无冲突的本地 ID', () => {
  const haikou = searchPlaces('海口')[0];
  const foshan = searchPlaces('佛山')[0];
  const hongKong = searchPlaces('香港')[0];
  assert.equal(haikou?.id, 'haikou');
  assert.equal(haikou?.tz, 'Asia/Shanghai');
  assert.equal(foshan?.id, 'foshan');
  assert.equal(hongKong?.id, 'hongkong');
  assert.notEqual(haikou?.id, hongKong?.id);
});

test('繁体查询和带市后缀的完整名称仍能命中本地目录', () => {
  assert.equal(searchPlaces('東京')[0]?.id, 'tyo');
  assert.equal(searchPlaces('澳門')[0]?.id, 'macau');
  assert.equal(searchPlaces('海口市')[0]?.id, 'haikou');
  assert.equal(searchPlaces('佛山市')[0]?.id, 'foshan');
  const haikou = searchPlaces('海口')[0];
  assert.ok(haikou);
  assert.equal(matchesPlaceExactly(haikou, '海口市'), true);
  assert.equal(matchesPlaceExactly(haikou, 'Haikou'), true);
  assert.equal(matchesPlaceExactly(haikou, '海南'), false);
});
