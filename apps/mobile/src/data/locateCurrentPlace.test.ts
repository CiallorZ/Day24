/// <reference types="jest" />
import * as Location from 'expo-location';
import { Location as NextLocation, LocationProvider } from 'expo-location/next';
import { getAndroidCoarsePosition, locateCurrentPlace, resolvePlaceTimezone } from './location';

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
  globalThis.fetch = jest.fn(async () => new Response(JSON.stringify({ tz: 'Asia/Hong_Kong' }), { status: 200 })) as typeof fetch;
});

test('已授权且没有近期缓存时使用低功耗定位，不申请高精度', async () => {
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(null);
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValue(position);
  const place = await locateCurrentPlace(false);
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 'lowest' });
  expect(place).toMatchObject({ id: '22.32,114.17', lat: 22.32, lon: 114.17 });
});

test('系统时区在上海、坐标在加德满都时使用 Asia/Kathmandu', async () => {
  const originalTz = Intl.DateTimeFormat;
  jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(((...args: ConstructorParameters<typeof Intl.DateTimeFormat>) => {
    const formatter = new originalTz(...args);
    if (!args.length) {
      return { resolvedOptions: () => ({ timeZone: 'Asia/Shanghai' }) } as Intl.DateTimeFormat;
    }
    return formatter;
  }) as typeof Intl.DateTimeFormat);
  const tz = await resolvePlaceTimezone(27.72, 85.32, async () => new Response(JSON.stringify({ tz: 'Asia/Kathmandu' }), { status: 200 }));
  expect(tz).toBe('Asia/Kathmandu');
  jest.restoreAllMocks();
});

test('时区反查失败时回退到手机系统时区', async () => {
  const tz = await resolvePlaceTimezone(27.72, 85.32, async () => new Response('nope', { status: 502 }));
  expect(tz).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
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

test('粗略定位只提示道路附近，反查不传更精确坐标', async () => {
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(position);
  jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: '示例市', district: '示例区', street: '示范路' } as Location.LocationGeocodedAddress]);
  expect(await locateCurrentPlace(false)).toMatchObject({ name: '示例市', nearbyLabel: '示例区 示范路附近' });
  expect(Location.reverseGeocodeAsync).toHaveBeenCalledWith({ latitude: 22.32, longitude: 114.17 });
});
