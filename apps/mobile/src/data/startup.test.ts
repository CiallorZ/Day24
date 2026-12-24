/// <reference types="jest" />
import { prepareStartup } from './startup';

const mockPrimeFromSnapshot = jest.fn<Promise<boolean>, []>();
const mockPrefetchLatestWeather = jest.fn<Promise<void>, []>();

jest.mock('./queries', () => ({
  primeFromSnapshot: () => mockPrimeFromSnapshot(),
  prefetchLatestWeather: () => mockPrefetchLatestWeather(),
}));

jest.mock('./store', () => ({
  useSettings: { getState: () => ({ locationOptIn: false }) },
}));

jest.mock('./location', () => ({
  locateCurrentPlace: jest.fn(),
  locationPermissionError: jest.fn(() => false),
}));

jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
}));

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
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
