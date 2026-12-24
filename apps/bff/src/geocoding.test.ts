import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveCoordinateTimezone, searchGlobalPlaces } from './geocoding.js';

const london = {
  id: 2643743, name: '伦敦', latitude: 51.50853, longitude: -0.12574,
  timezone: 'Europe/London', admin1: '英格兰', country: '英国',
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test('全球搜索返回城市、行政区、坐标和时区', async () => {
  const places = await searchGlobalPlaces('London', async () => jsonResponse({ results: [london] }));
  assert.deepEqual(places, [{ id: 'om-2643743', name: '伦敦', admin: '英格兰 · 英国', lat: 51.50853, lon: -0.12574, tz: 'Europe/London' }]);
});

test('本地目录优先且按近似坐标去重', async () => {
  const beijing = { ...london, id: 1, name: '北京', latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai' };
  const places = await searchGlobalPlaces('北京', async () => jsonResponse({ results: [beijing] }));
  assert.deepEqual(places.map(place => place.id), ['bj']);
});

test('远端失败时保留本地结果，空白和单字符不调用远端', async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; return jsonResponse({}, 503); };
  assert.deepEqual((await searchGlobalPlaces('香港', fetcher)).map(place => place.id), ['hongkong']);
  assert.deepEqual(await searchGlobalPlaces('  ', fetcher), []);
  assert.equal(calls, 1);
});

test('坐标反查返回 IANA 时区，失败时不编造时区', async () => {
  const kathmandu = await resolveCoordinateTimezone(27.72, 85.32, async () => jsonResponse({ timezone: 'Asia/Kathmandu' }));
  assert.equal(kathmandu, 'Asia/Kathmandu');
  assert.equal(await resolveCoordinateTimezone(27.72, 85.32, async () => jsonResponse({}, 503)), null);
  assert.equal(await resolveCoordinateTimezone(Number.NaN, 85.32, async () => jsonResponse({ timezone: 'Asia/Kathmandu' })), null);
});

test('无效上游记录被过滤，不污染城市契约', async () => {
  const invalid = { ...london, id: 2, latitude: 120 };
  const places = await searchGlobalPlaces('London', async () => jsonResponse({ results: [invalid, london] }));
  assert.deepEqual(places.map(place => place.id), ['om-2643743']);
});
