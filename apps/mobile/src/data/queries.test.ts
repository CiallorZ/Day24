/// <reference types="jest" />
import type { ScreenBundle } from '@day24/contract';
import {
  compactSnapshots,
  loadScreenResult,
  primeFromSnapshot,
  prefetchLatestWeather,
  queryClient,
  screenKey,
  selectReusableSnapshot,
  type Snapshot,
} from './queries';

const mockReadJSON = jest.fn();
const mockGetState = jest.fn();
const mockGetScreen = jest.fn();

jest.mock('./storage', () => ({
  readJSON: (...args: unknown[]) => mockReadJSON(...args),
  writeJSON: jest.fn(async () => undefined),
}));

jest.mock('./store', () => ({
  useSettings: { getState: () => mockGetState() },
}));

jest.mock('./providers', () => ({
  provider: { id: 'bff', getScreen: (...args: unknown[]) => mockGetScreen(...args) },
}));

function makeBundle(place: { name: string; tz: string; lat: number; lon: number }, units: 'metric' | 'imperial' = 'metric'): ScreenBundle {
  return {
    place,
    units,
    current: {
      observedAt: '2026-12-24T08:00:00Z',
      condition: 'rain',
      text: '小雨',
      temperature: 4,
      feelsLike: 1,
      humidity: 0.8,
      uvIndex: 1,
      wind: { speed: 12, scale: 3, degree: 20, compass: '北' },
      precip: { mmPerHour: 1.2, type: 'rain' },
    },
    hours: [
      { at: '2026-12-24T08:00:00Z', condition: 'rain', temperature: 4, feelsLike: 1, pop: 0.7, precipMm: 1.2, windSpeed: 12 },
    ],
    days: [{
      date: '2026-12-24',
      condition: 'rain',
      text: '小雨',
      min: -1,
      max: 6,
      sunrise: '07:30',
      sunset: '16:50',
    }],
    air: null,
    alerts: [],
    sun: {
      sunrise: '07:30',
      solarNoon: '12:10',
      sunset: '16:50',
      goldenHour: '16:20',
      blueHour: '17:10',
      dayLengthMinutes: 560,
      polar: 'none',
    },
    updatedAt: '2026-12-24T08:00:00Z',
    attribution: { text: '彩云天气', url: 'https://www.caiyunapp.com' },
  };
}

const haikou = { id: 'haikou', name: '海口', lat: 20.044, lon: 110.1999, tz: 'Asia/Shanghai' };
const foshanFavorite = { id: 'om-foshan', name: '佛山市', admin: '广东省', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' };
const foshanLocated = { id: '23.02,113.12', name: '佛山市', admin: '广东省', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' };

const keyFor = (
  place: { id: string; lat: number; lon: number },
  units: string = 'metric',
  aqiScale: string = 'cn',
  hours = 48,
  days = 7,
) => JSON.stringify(screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours, days }));

function entry(
  place: { id: string; name: string; lat: number; lon: number; tz: string },
  key: string,
  units: 'metric' | 'imperial' = 'metric',
): Snapshot {
  return {
    key,
    cityId: place.id,
    bundle: makeBundle({ name: place.name, tz: place.tz, lat: place.lat, lon: place.lon }, units),
  };
}

afterEach(() => {
  queryClient.clear();
  jest.clearAllMocks();
});

test('旧海口 hk 快照可按迁移后的 haikou 身份复用', () => {
  const oldKey = keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon });
  const newKey = keyFor(haikou);
  const oldEntry = entry({ ...haikou, id: 'hk' }, oldKey);

  expect(selectReusableSnapshot([oldEntry], newKey, haikou)).toBe(oldEntry);
});

test('同城收藏归并后仍可复用旧 location ID 或旧收藏坐标的快照', () => {
  const locationKey = keyFor(foshanLocated);
  const favoriteKey = keyFor(foshanFavorite);
  const locationEntry = entry(foshanLocated, locationKey);
  const favoriteEntry = entry(foshanFavorite, favoriteKey);
  const currentLocated = { ...foshanFavorite, lat: foshanLocated.lat, lon: foshanLocated.lon };
  const currentFavorite = foshanFavorite;

  expect(selectReusableSnapshot([locationEntry], keyFor(currentLocated), currentLocated)).toBe(locationEntry);
  expect(selectReusableSnapshot([favoriteEntry], keyFor(foshanLocated), currentFavorite)).toBe(favoriteEntry);
});

test('快照坐标、单位或 AQI 口径不一致时拒绝复用', () => {
  const requestedKey = keyFor(haikou);
  const matchingDate = entry({ ...haikou, id: 'hk' }, keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon }));

  const wrongUnits = entry(
    { ...haikou, id: 'hk' },
    keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon }, 'imperial'),
    'imperial',
  );
  const wrongAqi = entry(
    { ...haikou, id: 'hk' },
    keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon }, 'metric', 'us'),
  );
  const wrongWindow = entry(
    { ...haikou, id: 'hk' },
    keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon }, 'metric', 'cn', 24),
  );
  const farAway = entry(
    { ...haikou, id: 'hk', lat: haikou.lat + 0.5 },
    keyFor({ id: 'hk', lat: haikou.lat + 0.5, lon: haikou.lon }),
  );
  const mismatchedBundle = {
    ...matchingDate,
    bundle: makeBundle({ name: haikou.name, tz: haikou.tz, lat: haikou.lat, lon: haikou.lon }, 'imperial'),
  };
  const wrongTimezone = entry(
    { ...haikou, id: 'hk', tz: 'Asia/Tokyo' },
    keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon }),
  );

  expect(selectReusableSnapshot([matchingDate], requestedKey, haikou)).toBe(matchingDate);
  expect(selectReusableSnapshot([wrongUnits], requestedKey, haikou)).toBeUndefined();
  expect(selectReusableSnapshot([wrongAqi], requestedKey, haikou)).toBeUndefined();
  expect(selectReusableSnapshot([wrongWindow], requestedKey, haikou)).toBeUndefined();
  expect(selectReusableSnapshot([farAway], requestedKey, haikou)).toBeUndefined();
  expect(selectReusableSnapshot([mismatchedBundle], requestedKey, haikou)).toBeUndefined();
  expect(selectReusableSnapshot([wrongTimezone], requestedKey, haikou)).toBeUndefined();
});

test('写入新快照时清理同城旧 ID，并保留其他城市', () => {
  const beijing = { id: 'bj', name: '北京', lat: 39.9, lon: 116.4, tz: 'Asia/Shanghai' };
  const oldLocation = entry(foshanLocated, keyFor(foshanLocated));
  const savedFavorite = entry(foshanFavorite, keyFor(foshanFavorite));
  const savedBeijing = entry(beijing, keyFor(beijing));

  expect(compactSnapshots([savedFavorite, savedBeijing], oldLocation)).toEqual([oldLocation, savedBeijing]);
});

test('预加载可从旧海口别名快照恢复首屏数据', async () => {
  const oldEntry = entry({ ...haikou, id: 'hk' }, keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon }));
  const expectedKey = screenKey({
    ...haikou,
    units: 'metric',
    aqiScale: 'cn',
    hours: 48,
    days: 7,
  });
  mockReadJSON.mockResolvedValue([oldEntry]);
  mockGetState.mockReturnValue({ place: haikou, units: 'metric', aqiScale: 'cn' });

  await expect(primeFromSnapshot()).resolves.toBe(true);

  expect(queryClient.getQueryData(expectedKey)).toMatchObject({ bundle: oldEntry.bundle, fromSnapshot: true });
});

test('网络失败时可用旧海口别名快照兜底，口径不符则不伪装成功', async () => {
  const oldEntry = entry({ ...haikou, id: 'hk' }, keyFor({ id: 'hk', lat: haikou.lat, lon: haikou.lon }));
  mockReadJSON.mockResolvedValue([oldEntry]);
  mockGetScreen.mockRejectedValue(new Error('offline'));
  const controller = new AbortController();

  const fallback = await loadScreenResult({
    place: haikou,
    units: 'metric',
    aqiScale: 'cn',
    mockAgeMinutes: 0,
    identity: keyFor(haikou),
    signal: controller.signal,
  });
  expect(fallback).toEqual({ bundle: oldEntry.bundle, fromSnapshot: true });

  await expect(loadScreenResult({
    place: haikou,
    units: 'imperial',
    aqiScale: 'cn',
    mockAgeMinutes: 0,
    identity: keyFor(haikou, 'imperial'),
    signal: controller.signal,
  })).rejects.toThrow('offline');
});

test('短时间再次进入也请求最新天气，同一时刻的请求合并', async () => {
  queryClient.clear();
  const place = { id: 'sg', name: '新加坡', tz: 'Asia/Singapore', lat: 1.35, lon: 103.82 };
  mockGetState.mockReturnValue({ place, units: 'metric', aqiScale: 'cn' });
  mockGetScreen.mockReset().mockResolvedValue(makeBundle(place));
  await prefetchLatestWeather();
  await Promise.all([prefetchLatestWeather(), prefetchLatestWeather()]);
  expect(mockGetScreen).toHaveBeenCalledTimes(2);
  expect(mockGetScreen).toHaveBeenLastCalledWith(expect.objectContaining({ fresh: true }));
  queryClient.clear();
});

test('长预报请求使用 14 天，旧服务拒绝时只读同城同单位的短预报', async () => {
  const args = {
    place: haikou, units: 'metric', aqiScale: 'cn', days: 14, mockAgeMinutes: 0,
    identity: keyFor(haikou, 'metric', 'cn', 48, 14), signal: new AbortController().signal,
  } as const;
  mockGetScreen.mockRejectedValueOnce(new Error('400'));
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const cached = { bundle: makeBundle(haikou), fromSnapshot: false };
  queryClient.setQueryData(JSON.parse(keyFor(haikou)), cached);
  try {
    expect(await loadScreenResult(args)).toEqual({ ...cached, fromSnapshot: true });
    expect(mockGetScreen).toHaveBeenCalledWith(expect.objectContaining({ days: 14 }));
    expect(warn).toHaveBeenCalledTimes(1);
    mockReadJSON.mockResolvedValueOnce([]);
    mockGetScreen.mockRejectedValueOnce(new Error('400'));
    await expect(loadScreenResult({ ...args, units: 'imperial' })).rejects.toThrow('400');
  } finally { warn.mockRestore(); }
});

test('未选城市时跳过预取和快照，不向后端发送占位坐标', async () => {
  mockGetState.mockReturnValue({ place: { id: '', lat: 0, lon: 0 }, units: 'metric', aqiScale: 'cn' });
  mockReadJSON.mockClear();
  mockGetScreen.mockClear();
  await expect(primeFromSnapshot()).resolves.toBe(false);
  await prefetchLatestWeather();
  expect(mockGetScreen).not.toHaveBeenCalled();
  expect(mockReadJSON).not.toHaveBeenCalled();
});
