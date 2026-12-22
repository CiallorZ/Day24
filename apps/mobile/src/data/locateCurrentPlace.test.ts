/// <reference types="jest" />
import * as Location from 'expo-location';
import { Location as NextLocation, LocationProvider } from 'expo-location/next';
import { getAndroidCoarsePosition, locateCurrentPlace } from './location';

jest.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted' },
  Accuracy: { Lowest: 'lowest' },
  getForegroundPermissionsAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  reverseGeocodeAsync: jest.fn(),
}));

jest.mock('expo-location/next', () => ({
  Location: { setLocationProvider: jest.fn(), getPosition: jest.fn() },
  LocationProfile: { LOW_POWER: 'lowPower' },
  LocationProvider: { Android: jest.fn(() => 'android-provider') },
}));

const granted = { granted: true, status: 'granted', canAskAgain: true } as Location.LocationPermissionResponse;
const position = { coords: { latitude: 22.3193, longitude: 114.1694 } } as Location.LocationObject;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(granted);
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
  jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([]);
});

test('已授权且没有近期缓存时使用低功耗定位，不申请高精度', async () => {
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue(position);
  const place = await locateCurrentPlace(false);
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 'lowest' });
  expect(place).toMatchObject({ id: '22.32,114.17', lat: 22.32, lon: 114.17 });
});

test('近期缓存可用时不发起新的定位请求', async () => {
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(position);
  await locateCurrentPlace(false);
  expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
});

test('Android 使用 Framework 低功耗通道并允许最近位置兜底', async () => {
  jest.mocked(NextLocation.getPosition).mockResolvedValue({ coordinates: { latitude: 22.3193, longitude: 114.1694 } } as Awaited<ReturnType<typeof NextLocation.getPosition>>);
  await expect(getAndroidCoarsePosition()).resolves.toEqual({ latitude: 22.3193, longitude: 114.1694 });
  expect(LocationProvider.Android).toHaveBeenCalled();
  expect(NextLocation.setLocationProvider).toHaveBeenCalledWith('android-provider');
  expect(NextLocation.getPosition).toHaveBeenCalledWith({ profile: 'lowPower', maxCachedAge: 600, timeout: 12 });
});
