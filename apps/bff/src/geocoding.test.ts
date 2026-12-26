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

test('本地目录精确命中时直接返回，不等待远端索引', async () => {
  const beijing = { ...london, id: 1, name: '北京', latitude: 39.9042, longitude: 116.4074, timezone: 'Asia/Shanghai' };
  let calls = 0;
  const places = await searchGlobalPlaces('北京', async () => {
    calls += 1;
    return jsonResponse({ results: [beijing] });
  });
  assert.deepEqual(places.map(place => place.id), ['bj']);
  assert.equal(calls, 0);
});

test('空白和单字符不调用远端，未知城市在远端失败时返回空结果而不抛错', async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; return jsonResponse({}, 503); };
  assert.deepEqual(await searchGlobalPlaces('  ', fetcher), []);
  assert.deepEqual(await searchGlobalPlaces('a', fetcher), []);
  assert.deepEqual(await searchGlobalPlaces('伦敦', fetcher), []);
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

test('上游地名和行政区统一输出简体中文', async () => {
  const traditional = {
    ...london,
    id: 3,
    name: '倫敦',
    admin1: '西維吉尼亞州',
    country: '美國',
  };
  const places = await searchGlobalPlaces('London', async () => jsonResponse({ results: [traditional] }));
  assert.equal(places[0]?.name, '伦敦');
  assert.equal(places[0]?.admin, '西维吉尼亚州 · 美国');
});

test('常见中文城市名使用英文索引补全全球搜索', async () => {
  const requests: string[] = [];
  const newYork = {
    id: 5128581,
    name: '紐約市',
    latitude: 40.71427,
    longitude: -74.00597,
    timezone: 'America/New_York',
    admin1: '紐約州',
    country: '美國',
  };
  const places = await searchGlobalPlaces('紐約', async (input) => {
    requests.push(String(input));
    return jsonResponse({ results: [newYork] });
  });

  assert.match(requests[0] ?? '', /name=New\+York/);
  assert.deepEqual(places.map(place => place.id), ['om-5128581']);
  assert.equal(places[0]?.name, '纽约市');
  assert.equal(places[0]?.admin, '纽约州 · 美国');
});

test('中文别名支持雪梨，繁体查询先转简体再映射', async () => {
  const requests: string[] = [];
  const sydney = {
    id: 2147714,
    name: '悉尼',
    latitude: -33.86785,
    longitude: 151.20732,
    timezone: 'Australia/Sydney',
    admin1: '新南威尔士州',
    country: '澳大利亚',
    feature_code: 'PPLA',
    population: 5638830,
  };
  const places = await searchGlobalPlaces('雪梨', async (input) => {
    requests.push(String(input));
    return jsonResponse({ results: [sydney] });
  });
  assert.match(requests[0] ?? '', /name=Sydney/);
  assert.deepEqual(places.map(place => place.id), ['om-2147714']);

  await searchGlobalPlaces('紐約', async (input) => {
    requests.push(String(input));
    return jsonResponse({ results: [] });
  });
  assert.match(requests[1] ?? '', /name=New\+York/);
});

test('大阪地名不被误转，中文别名保留规范写法并命中城市索引', async () => {
  const requests: string[] = [];
  const osaka = {
    id: 1853909,
    name: '大阪市',
    latitude: 34.69379,
    longitude: 135.50107,
    timezone: 'Asia/Tokyo',
    admin1: '大阪府',
    country: '日本',
    feature_code: 'PPLA',
    population: 2753862,
  };
  const places = await searchGlobalPlaces('大阪', async (input) => {
    requests.push(String(input));
    return jsonResponse({ results: [osaka] });
  });
  assert.match(requests[0] ?? '', /name=Osaka/);
  assert.equal(places[0]?.name, '大阪市');
  assert.equal(places[0]?.admin, '大阪府 · 日本');
});

test('远端搜索过滤岛屿、公园、机场与山体，只保留城市并稳定去重', async () => {
  const vancouver = {
    id: 6173331,
    name: '溫哥華',
    latitude: 49.24966,
    longitude: -123.11934,
    timezone: 'America/Vancouver',
    admin1: '不列颠哥伦比亚',
    country: '加拿大',
    feature_code: 'PPL',
    population: 662248,
  };
  const results = [
    vancouver,
    { ...vancouver, id: 6173336, name: 'Vancouver Island', latitude: 49.65064, longitude: -125.44939, feature_code: 'ISL', population: 748937 },
    { ...vancouver, id: 5790788, name: 'Contractors Point', latitude: 48.04731, longitude: -122.8735, feature_code: 'CAPE' },
    { ...vancouver, id: 5814622, name: 'Vancouver Lake Park', latitude: 45.67956, longitude: -122.7426, feature_code: 'PRK' },
    { ...vancouver, id: 6300435, name: 'Vancouver Air Base', latitude: 45.63873, longitude: -122.66149, feature_code: 'AIRP' },
    { ...vancouver, id: 6173337, name: 'Vancouver Island Ranges', latitude: 49.49961, longitude: -125.50289, feature_code: 'MT' },
    { ...vancouver, id: 5814616, name: '溫哥華', latitude: 45.63873, longitude: -122.66149, admin1: '华盛顿州', country: '美国', feature_code: 'PPLA2', population: 196442 },
    { ...vancouver, id: 6173999, name: '溫哥華', latitude: 49.251, longitude: -123.120, feature_code: 'PPL', population: 662248 },
  ];
  const places = await searchGlobalPlaces('Vancouver', async () => jsonResponse({ results }));
  assert.deepEqual(places.map(place => place.id), ['om-6173331', 'om-5814616']);
  assert.deepEqual(places.map(place => place.name), ['温哥华', '温哥华']);
  assert.equal(places[1]?.admin, '华盛顿州 · 美国');
});
