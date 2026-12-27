/// <reference types="jest" />
import { prepareStartup, refreshForegroundWeather } from './startup';
import * as Location from 'expo-location';

const mockPrimeFromSnapshot = jest.fn<Promise<boolean>, []>();
const mockPrefetchLatestWeather = jest.fn<Promise<void>, []>();
const mockGetSettings = jest.fn();
const mockLocateCurrentPlace = jest.fn();
const mockLocationPermissionError = jest.fn(() => null);

jest.mock('./queries', () => ({
  primeFromSnapshot: () => mockPrimeFromSnapshot(),
  prefetchLatestWeather: () => mockPrefetchLatestWeather(),
}));

jest.mock('./store', () => ({
  useSettings: { getState: () => mockGetSettings() },
}));

jest.mock('./location', () => ({
  locateCurrentPlace: (...args: unknown[]) => mockLocateCurrentPlace(...args),
  locationPermissionError: () => mockLocationPermissionError(),
}));

jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
}));

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

beforeEach(() => {
  mockGetSettings.mockReturnValue({ locationOptIn: false });
  mockLocationPermissionError.mockReturnValue(null);
});

test('已有本地快照时短暂等待刷新，网络慢也不拖满整个开屏', async () => {
  jest.useFakeTimers();
  mockPrimeFromSnapshot.mockResolvedValue(true);
  mockPrefetchLatestWeather.mockImplementation(() => new Promise<void>(() => undefined));
  const resolved = jest.fn();
  void prepareStartup().then(resolved);

  await jest.advanceTimersByTimeAsync(1399);
  expect(resolved).not.toHaveBeenCalled();
  expect(mockPrefetchLatestWeather).toHaveBeenCalledTimes(1);

  await jest.advanceTimersByTimeAsync(1);
  expect(resolved).toHaveBeenCalledTimes(1);
});

test('没有本地快照时仍保留完整的首屏预取预算', async () => {
  jest.useFakeTimers();
  mockPrimeFromSnapshot.mockResolvedValue(false);
  mockPrefetchLatestWeather.mockImplementation(() => new Promise<void>(() => undefined));
  const resolved = jest.fn();
  void prepareStartup().then(resolved);

  await jest.advanceTimersByTimeAsync(4499);
  expect(resolved).not.toHaveBeenCalled();

  await jest.advanceTimersByTimeAsync(1);
  expect(resolved).toHaveBeenCalledTimes(1);
});

test('启动时已授权定位会在同城收藏内刷新当前坐标', async () => {
  const favorite = { id: 'om-foshan', name: '佛山市', admin: '广东省', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' };
  const located = { id: '23.02,113.12', name: '佛山市', admin: '广东省', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' };
  const setLocatedPlace = jest.fn(() => true);
  mockPrimeFromSnapshot.mockResolvedValue(false);
  mockPrefetchLatestWeather.mockResolvedValue(undefined);
  mockGetSettings.mockReturnValue({ locationOptIn: true, place: favorite, setLocatedPlace });
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  } as Location.LocationPermissionResponse);
  mockLocateCurrentPlace.mockResolvedValue(located);

  await prepareStartup();

  expect(mockLocateCurrentPlace).toHaveBeenCalledWith(false);
  expect(setLocatedPlace).toHaveBeenCalledWith(located);
  expect(mockPrefetchLatestWeather).toHaveBeenCalledTimes(1);
});

test('启动定位坐标未变化时即使收藏 ID 不同也不重复写入状态', async () => {
  const favorite = { id: 'om-foshan', name: '佛山市', admin: '广东省', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' };
  const located = { id: '23.02,113.12', name: '佛山市', admin: '广东省', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' };
  const setLocatedPlace = jest.fn(() => true);
  mockPrimeFromSnapshot.mockResolvedValue(false);
  mockPrefetchLatestWeather.mockResolvedValue(undefined);
  mockGetSettings.mockReturnValue({ locationOptIn: true, place: favorite, setLocatedPlace });
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
    granted: true,
    status: 'granted',
    canAskAgain: true,
  } as Location.LocationPermissionResponse);
  mockLocateCurrentPlace.mockResolvedValue(located);

  await prepareStartup();

  expect(setLocatedPlace).not.toHaveBeenCalled();
});

test('回前台重新确认定位，退出前台后丢弃未完成的定位结果', async () => {
  const place = { id: 'old', name: '原地点', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' };
  const next = { ...place, id: 'new', lat: 23.4 };
  const setLocatedPlace = jest.fn();
  const active = jest.fn(() => true);
  mockGetSettings.mockReturnValue({ place, locationOptIn: true, setLocatedPlace });
  mockLocateCurrentPlace.mockResolvedValue(next);
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({
    granted: true, status: 'granted', canAskAgain: true,
  } as Location.LocationPermissionResponse);
  mockPrefetchLatestWeather.mockResolvedValue(undefined);
  await refreshForegroundWeather(active);
  expect(mockLocateCurrentPlace).toHaveBeenCalledWith(false, 60_000);
  expect(setLocatedPlace).toHaveBeenCalledWith(next);
  expect(mockPrefetchLatestWeather).toHaveBeenCalledTimes(1);
  mockLocateCurrentPlace.mockImplementationOnce(async () => { active.mockReturnValue(false); return next; });
  await refreshForegroundWeather(active);
  expect(setLocatedPlace).toHaveBeenCalledTimes(1);
  expect(mockPrefetchLatestWeather).toHaveBeenCalledTimes(1);
});
