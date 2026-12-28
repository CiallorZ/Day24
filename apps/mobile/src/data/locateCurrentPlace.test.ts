/// <reference types="jest" />
import * as Location from 'expo-location';
import { Location as NextLocation, LocationProvider } from 'expo-location/next';
import { foregroundPermission, getAndroidCoarsePosition, locateAuthorizedPlace, locateCurrentPlace, resolvePlaceTimezone } from './location';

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
  Location: { setLocationProvider: jest.fn(), getPosition: jest.fn(), requestForegroundPermissions: jest.fn() },
  RequestPermissionsAccuracyOption: { REDUCED: 'reduced' },
  LocationProfile: { DEFAULT: 'default' },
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
  expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
  expect(Location.getCurrentPositionAsync).toHaveBeenCalledWith({ accuracy: 'lowest' });
  expect(place).toMatchObject({ id: '22.32,114.17', lat: 22.32, lon: 114.17 });
});

test('未决定时只申请前台粗略位置，使用本次授权结果定位', async () => {
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ ...granted, granted: false, status: 'undetermined' } as Location.LocationPermissionResponse);
  jest.mocked(NextLocation.requestForegroundPermissions).mockResolvedValue(granted as Awaited<ReturnType<typeof NextLocation.requestForegroundPermissions>>);
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(position);
  await expect(locateCurrentPlace(true)).resolves.toMatchObject({ lat: 22.32, lon: 114.17 });
  expect(NextLocation.requestForegroundPermissions).toHaveBeenCalledWith({ accuracy: 'reduced' });
  expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  expect(Location.getForegroundPermissionsAsync).toHaveBeenCalledTimes(1);
});

test('已授权、禁止再询问或选择已取消时，均不调起原生授权', async () => {
  await foregroundPermission(true);
  const denied = { ...granted, granted: false, status: 'denied', canAskAgain: false } as Location.LocationPermissionResponse;
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue(denied);
  await expect(locateCurrentPlace(true)).rejects.toThrow('设置里打开');
  jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ ...denied, canAskAgain: true });
  await foregroundPermission(true, () => false);
  expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
  expect(Location.hasServicesEnabledAsync).not.toHaveBeenCalled();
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
  jest.mocked(NextLocation.getPosition).mockResolvedValue({ timestamp: Date.now(), coordinates: { latitude: 22.3193, longitude: 114.1694 } } as Awaited<ReturnType<typeof NextLocation.getPosition>>);
  await expect(getAndroidCoarsePosition()).resolves.toEqual({ latitude: 22.3193, longitude: 114.1694 });
  expect(LocationProvider.Android).toHaveBeenCalled();
  expect(NextLocation.setLocationProvider).toHaveBeenCalledWith('android-provider');
  expect(NextLocation.getPosition).toHaveBeenCalledWith({ profile: 'default', maxCachedAge: 60, timeout: 6 });
});

test('Android 原生超时返回过期缓存时不使用旧坐标', async () => {
  jest.mocked(NextLocation.getPosition).mockResolvedValue({ timestamp: Date.now() - 61_000, coordinates: { latitude: 22.32, longitude: 114.17 } } as Awaited<ReturnType<typeof NextLocation.getPosition>>);
  await expect(getAndroidCoarsePosition(60_000)).rejects.toThrow('近期位置');
});

test('手选后系统才返回位置，不再发送地址和时区查询', async () => {
  let active = true;
  jest.mocked(Location.getLastKnownPositionAsync).mockImplementationOnce(async () => {
    active = false;
    return position;
  });
  await expect(locateAuthorizedPlace(60_000, () => active)).rejects.toThrow('定位已取消');
  expect(Location.reverseGeocodeAsync).not.toHaveBeenCalled();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

test('地址反查未完成时已并行查询时区，两者均仅使用取整坐标', async () => {
  jest.useFakeTimers();
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  try {
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(position);
    jest.mocked(Location.reverseGeocodeAsync).mockImplementationOnce(() => new Promise(() => undefined));
    const result = locateCurrentPlace(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(Location.reverseGeocodeAsync).toHaveBeenCalledWith({ latitude: 22.32, longitude: 114.17 });
    expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringContaining('?lat=22.32&lon=114.17'), expect.any(Object));
    await jest.advanceTimersByTimeAsync(2999);
    await expect(result).resolves.toMatchObject({ lat: 22.32, lon: 114.17, name: '当前位置', tz: 'Asia/Hong_Kong' });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('反查超时'));
  } finally {
    warn.mockRestore();
    jest.useRealTimers();
  }
});

test('粗略定位只提示道路附近，反查不传更精确坐标', async () => {
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(position);
  jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: '示例市', district: '示例区', street: '示范路' } as Location.LocationGeocodedAddress]);
  expect(await locateCurrentPlace(false)).toMatchObject({ name: '示例市', nearbyLabel: '示例区 示范路附近' });
  expect(Location.reverseGeocodeAsync).toHaveBeenCalledWith({ latitude: 22.32, longitude: 114.17 });
});

test('无名道路不拼接到城市名称', async () => {
  jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValue(position);
  jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: '示例市', street: 'Unnamed Road' } as Location.LocationGeocodedAddress]);
  expect(await locateCurrentPlace(false)).not.toHaveProperty('nearbyLabel');
});
