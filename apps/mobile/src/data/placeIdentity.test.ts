/// <reference types="jest" />
import {
  canonicalPlace,
  canonicalPlaceId,
  legacyHongKongSnapshotKey,
  normalizeSavedPlaces,
  placeSubtitle,
  reconcilePlaceIdentity,
  samePlace,
} from './placeIdentity';

const singapore = { id: 'sg', name: '新加坡', admin: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' };
const hongKong = { id: 'hongkong', name: '香港', admin: '香港特别行政区', lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' };
const haikouCatalog = { id: 'haikou', name: '海口', admin: '海南省', lat: 20.044, lon: 110.1999, tz: 'Asia/Shanghai' };
const foshanSearch = { id: 'om-foshan', name: '佛山市', admin: '广东省', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' };
const foshanLocation = { id: '23.02,113.12', name: '佛山市', admin: '广东省', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' };

describe('placeSubtitle', () => {
  it('有行政区时显示行政区', () => {
    expect(placeSubtitle({ admin: ' 广东省 ' })).toBe('广东省');
  });

  it('将繁体行政区统一为简体', () => {
    expect(placeSubtitle({ admin: '西維吉尼亞州' })).toBe('西维吉尼亚州');
  });

  it('缺少行政区时不显示英文时区占位', () => {
    expect(placeSubtitle({})).toBeUndefined();
    expect(placeSubtitle({ admin: '   ' })).toBeUndefined();
  });
});

describe('place identity', () => {
  it('搜索结果与定位坐标的同城记录只保留首条并保持顺序', () => {
    expect(normalizeSavedPlaces([singapore, hongKong, foshanSearch, foshanLocation])).toEqual([
      singapore,
      hongKong,
      foshanSearch,
    ]);
    expect(normalizeSavedPlaces([singapore, hongKong, foshanLocation, foshanSearch])).toEqual([
      singapore,
      hongKong,
      foshanLocation,
    ]);
  });

  it('当前城市指向归并后的收藏记录', () => {
    const reconciled = reconcilePlaceIdentity(foshanLocation, [singapore, hongKong, foshanSearch, foshanLocation]);
    expect(reconciled.places.map((item) => item.id)).toEqual(['sg', 'hongkong', 'om-foshan']);
    expect(reconciled.place).toMatchObject({
      id: 'om-foshan',
      name: '佛山市',
      admin: '广东省',
      lat: 23.02,
      lon: 113.12,
    });
    expect(reconciled.places.find((item) => item.id === 'om-foshan')).toMatchObject({ lat: 23.0215, lon: 113.1214 });
  });

  it('系统返回的英文地址归并到中文收藏，并保留本次定位坐标', () => {
    const nyc = { id: 'nyc', name: '纽约市', admin: '纽约州 · 美国', lat: 40.71, lon: -74.006, tz: 'America/New_York' };
    const liveNyc = { ...nyc, id: '40.66,-73.79', name: 'New York City', admin: 'New York', lat: 40.66, lon: -73.79 };
    const liveSingapore = { ...singapore, id: '1.35,103.82', name: 'Singapore', admin: 'Singapore', lat: 1.35, lon: 103.82 };
    expect(normalizeSavedPlaces([singapore, nyc, liveSingapore, liveNyc])).toEqual([singapore, nyc]);
    expect(reconcilePlaceIdentity(liveNyc, [singapore, nyc]).place).toEqual({ ...nyc, lat: 40.66, lon: -73.79 });
    expect(samePlace(nyc, { ...liveNyc, lat: 41.7 })).toBe(false);
  });

  it('同名异地城市不会因英文名相同被误合并', () => {
    const londonUk = { id: 'om-gb', name: '倫敦', admin: '英格兰 · 英国', lat: 51.50853, lon: -0.12574, tz: 'Europe/London' };
    const londonCa = { id: 'om-ca', name: '伦敦', admin: '安大略 · 加拿大', lat: 42.98339, lon: -81.23304, tz: 'America/Toronto' };
    const londonUs = { id: 'om-us', name: 'London', admin: '俄亥俄州 · 美国', lat: 39.88645, lon: -83.44825, tz: 'America/New_York' };
    const normalized = normalizeSavedPlaces([londonUk, londonCa, londonUs]);
    expect(normalized.map((item) => item.id)).toEqual(['om-gb', 'om-ca', 'om-us']);
    expect(normalized[0]).toMatchObject({ name: '伦敦', admin: '英格兰 · 英国' });
    expect(samePlace(londonUk, londonUs)).toBe(false);
  });

  it('同城但行政区冲突或超出距离阈值时不归并', () => {
    const nearbyOtherAdmin = { ...foshanSearch, id: 'other-admin', admin: '广西壮族自治区' };
    const distantSameCity = { ...foshanSearch, id: 'distant', lat: 24.2, lon: 114.1 };
    expect(samePlace(foshanLocation, nearbyOtherAdmin)).toBe(false);
    expect(samePlace(foshanLocation, distantSameCity)).toBe(false);
  });

  it('保留旧香港 ID 迁移兼容', () => {
    const oldHongKong = { ...hongKong, id: 'hk' };
    expect(canonicalPlaceId('hk', 'Asia/Hong_Kong')).toBe('hongkong');
    expect(canonicalPlace(oldHongKong)).toEqual(hongKong);
    expect(normalizeSavedPlaces([oldHongKong, hongKong])).toEqual([hongKong]);
    expect(legacyHongKongSnapshotKey(JSON.stringify(['screen', 'hongkong', '22.319', '114.169', 'metric', 'cn', 48, 7])))
      .toBe(JSON.stringify(['screen', 'hk', '22.319', '114.169', 'metric', 'cn', 48, 7]));
  });

  it('旧海口 hk 记录迁移为 haikou，不误判为香港', () => {
    const oldHaikou = { ...haikouCatalog, id: 'hk' };
    expect(canonicalPlaceId('hk', 'Asia/Shanghai')).toBe('haikou');
    expect(canonicalPlaceId('hk', undefined)).toBe('haikou');
    expect(canonicalPlace(oldHaikou)).toEqual(haikouCatalog);
    expect(normalizeSavedPlaces([oldHaikou, haikouCatalog])).toEqual([haikouCatalog]);
    expect(samePlace(oldHaikou, hongKong)).toBe(false);
  });
});
