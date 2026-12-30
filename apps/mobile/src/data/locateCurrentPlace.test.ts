/// <reference types="jest" />
import * as Location from 'expo-location';
import { AppState, Platform } from 'react-native';
import { requireNativeModule } from 'expo';
import { Location as NextLocation } from 'expo-location/next';
import { foregroundPermission, getAndroidPosition, locateAuthorizedPlace, locateCurrentPlace, readLocationAccess, resolvePlaceTimezone, watchLocationAccess } from './location';

jest.mock('expo', () => ({ requireNativeModule: jest.fn() }));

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
  Location: { hasLocationServicesEnabled: jest.fn(), requestForegroundPermissions: jest.fn() },
  RequestPermissionsAccuracyOption: { FULL: 'full', REDUCED: 'reduced' },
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

describe('Android 前台定位', () => {
  const originalOS = Platform.OS;
  const native = { hasAccess: jest.fn(), hasPreciseAccess: jest.fn(), readSources: jest.fn(), current: jest.fn(), cancel: jest.fn() };
  const fix = { latitude: 22.3193, longitude: 114.1694, ageMs: 500 };
  const denied = { ...granted, granted: false, status: 'denied', canAskAgain: false } as Location.LocationPermissionResponse;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    jest.mocked(requireNativeModule).mockReturnValue(native);
    jest.mocked(NextLocation.hasLocationServicesEnabled).mockReturnValue(true);
    native.hasAccess.mockReturnValue(true);
    native.hasPreciseAccess.mockReturnValue(false);
    native.readSources.mockResolvedValue({ providers: ['network'], cached: null });
    native.current.mockResolvedValue(fix);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS });
    jest.restoreAllMocks();
  });

  test('授权回调混入精确权限的可询问状态时，以系统粗略权限复查结果为准', async () => {
    jest.mocked(Location.getForegroundPermissionsAsync)
      .mockResolvedValueOnce({ ...denied, canAskAgain: true })
      .mockResolvedValue(denied);
    jest.mocked(NextLocation.requestForegroundPermissions).mockResolvedValue({ ...denied, canAskAgain: true } as Awaited<ReturnType<typeof NextLocation.requestForegroundPermissions>>);
    await expect(locateCurrentPlace(true)).rejects.toThrow('应用设置');
    await expect(readLocationAccess()).resolves.toBe('settings');
    expect(NextLocation.requestForegroundPermissions).toHaveBeenCalledTimes(1);
    expect(NextLocation.requestForegroundPermissions).toHaveBeenCalledWith({ accuracy: 'full' });
    expect(native.readSources).not.toHaveBeenCalled();
  });

  test('精确定位只将原始坐标交给系统反查，时区和持久化地点使用网格', async () => {
    native.hasPreciseAccess.mockReturnValue(true);
    native.current.mockResolvedValue({ ...fix, accuracy: 18 });
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ ...granted, android: { accuracy: 'fine' } });
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ city: '示例市', district: '示例区', street: '示范路' } as Location.LocationGeocodedAddress]);
    await expect(readLocationAccess()).resolves.toBe('precise');
    const place = await locateCurrentPlace(true);
    expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
    expect(Location.reverseGeocodeAsync).toHaveBeenCalledWith(position.coords);
    expect(place).toMatchObject({ lat: 22.32, lon: 114.17, nearbyLabel: '示例区 示范路附近' });
    expect(JSON.stringify(jest.mocked(globalThis.fetch).mock.calls)).not.toContain('22.3193');
  });

  test('仅允许大致位置时不升级权限，不拿网格道路当当前位置', async () => {
    native.current.mockResolvedValue({ ...fix, accuracy: 18 });
    jest.mocked(Location.reverseGeocodeAsync).mockResolvedValue([{ district: '示例区', street: '示范路' } as Location.LocationGeocodedAddress]);
    expect(await locateCurrentPlace(true)).toMatchObject({ nearbyLabel: '示例区' });
    expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
    expect(Location.reverseGeocodeAsync).toHaveBeenCalledWith({ latitude: 22.32, longitude: 114.17 });
  });

  test('允许粗略位置后按复查结果继续，不要求精确权限', async () => {
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValueOnce({ ...denied, canAskAgain: true });
    jest.mocked(NextLocation.requestForegroundPermissions).mockResolvedValue(denied as Awaited<ReturnType<typeof NextLocation.requestForegroundPermissions>>);
    await expect(locateCurrentPlace(true)).resolves.toMatchObject({ lat: 22.32, lon: 114.17 });
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
    expect(Location.reverseGeocodeAsync).toHaveBeenCalledWith({ latitude: 22.32, longitude: 114.17 });
  });

  test('系统定位关闭时不读缓存，不误判为权限被撤销', async () => {
    jest.mocked(NextLocation.hasLocationServicesEnabled).mockReturnValue(false);
    await expect(readLocationAccess()).resolves.toBe('services');
    await expect(locateCurrentPlace(true)).rejects.toThrow('定位服务已关闭');
    expect(native.readSources).not.toHaveBeenCalled();
    expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
  });

  test('应用操作被系统限制时不反复弹窗或取数', async () => {
    native.hasAccess.mockReturnValue(false);
    await expect(readLocationAccess()).resolves.toBe('restricted');
    await expect(locateCurrentPlace(true)).rejects.toThrow('位置访问受限');
    expect(native.readSources).not.toHaveBeenCalled();
    expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
  });

  test('系统明确未授权时不以矛盾的状态文本推定授权', async () => {
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValue({ ...granted, granted: false, canAskAgain: false });
    await expect(readLocationAccess()).resolves.toBe('settings');
    await expect(locateCurrentPlace(true)).rejects.toThrow('应用设置');
    expect(native.readSources).not.toHaveBeenCalled();
  });

  test('定位途中关闭系统开关后停止其余请求，不使用返回的坐标', async () => {
    native.readSources.mockResolvedValue({ providers: ['fused', 'network'], cached: null });
    native.current.mockImplementationOnce(async () => {
      jest.mocked(NextLocation.hasLocationServicesEnabled).mockReturnValue(false);
      return fix;
    });
    await expect(locateCurrentPlace(false)).rejects.toThrow('定位服务已关闭');
    expect(native.current).toHaveBeenCalledTimes(2);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('融合源无响应时立即使用网络结果，取消其余定位且不影响下一次请求', async () => {
    native.readSources.mockResolvedValue({ providers: ['fused', 'network', 'gps'], cached: null });
    native.current.mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce(fix).mockImplementationOnce(() => new Promise(() => {}));
    await expect(getAndroidPosition()).resolves.toEqual(position.coords);
    const ids = native.current.mock.calls.map(call => call[2]);
    expect(native.cancel.mock.calls).toEqual([[ids[0]], [ids[2]]]);
    expect(new Set(ids).size).toBe(3);
  });

  test('授权面板先返回时，等待前台恢复后再读取定位源', async () => {
    const originalState = AppState.currentState;
    const remove = jest.fn();
    const listener = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove });
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValueOnce({ ...denied, canAskAgain: true });
    try {
      AppState.currentState = 'background';
      const result = locateCurrentPlace(true);
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(native.readSources).not.toHaveBeenCalled();
      AppState.currentState = 'active';
      listener.mock.calls[0]![1]('active');
      await expect(result).resolves.toMatchObject({ lat: 22.32, lon: 114.17 });
      expect(remove).toHaveBeenCalled();
    } finally {
      AppState.currentState = originalState;
    }
  });

  test('无融合源时直接使用网络定位，过期缓存不影响新定位', async () => {
    native.readSources.mockResolvedValue({ providers: ['network'], cached: { ...fix, ageMs: 60_001 } });
    await expect(getAndroidPosition()).resolves.toEqual(position.coords);
    expect(native.current).toHaveBeenCalledWith('network', 6000, expect.any(Number));
    expect(Location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });

  test('系统允许的唯一主动源是 GPS 时仍仅用现有粗略授权', async () => {
    native.readSources.mockResolvedValue({ providers: ['gps'], cached: null });
    await expect(locateCurrentPlace(false)).resolves.toMatchObject({ lat: 22.32, lon: 114.17 });
    expect(native.current).toHaveBeenCalledWith('gps', 6000, expect.any(Number));
    expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
  });

  test('融合源无结果、网络源异常时只尝试其余可用源并记录原因', async () => {
    native.readSources.mockResolvedValue({ providers: ['fused', 'network', 'gps'], cached: null });
    native.current.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('已停用'));
    await expect(getAndroidPosition()).resolves.toEqual(position.coords);
    expect(native.current.mock.calls.map(([source]) => source)).toEqual(['fused', 'network', 'gps']);
    expect(native.current.mock.calls.map(call => call[1])).toEqual([6000, 6000, 6000]);
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  test('仅被动源有近期缓存时使用缓存，没有缓存时明确提示无源', async () => {
    native.readSources.mockResolvedValueOnce({ providers: [], cached: fix }).mockResolvedValueOnce({ providers: [], cached: null });
    await expect(getAndroidPosition()).resolves.toEqual(position.coords);
    await expect(getAndroidPosition()).rejects.toThrow('没有可用的定位源');
    expect(native.current).not.toHaveBeenCalled();
  });

  test.each([{ ...fix, ageMs: 60_001 }, { ...fix, latitude: NaN }, null])('原生无有效新位置时不发送查询 %#', async value => {
    native.current.mockResolvedValue(value);
    await expect(locateCurrentPlace(false)).rejects.toThrow('新位置');
    expect(Location.reverseGeocodeAsync).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('离开定位页后不使用并行返回的坐标或查询地址', async () => {
    let active = true;
    native.readSources.mockResolvedValue({ providers: ['fused', 'network'], cached: null });
    native.current.mockImplementationOnce(async () => { active = false; return null; });
    await expect(locateCurrentPlace(true, 60_000, () => active)).rejects.toThrow('定位已取消');
    expect(native.current).toHaveBeenCalledTimes(2);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('从系统设置返回时复查授权，退出页面后移除监听，无主动申请', async () => {
    const remove = jest.fn();
    const listener = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove });
    jest.mocked(Location.getForegroundPermissionsAsync).mockResolvedValueOnce(denied);
    const onChange = jest.fn();
    const stop = watchLocationAccess(onChange);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onChange).toHaveBeenLastCalledWith('settings');
    listener.mock.calls[0]![1]('active');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(onChange).toHaveBeenLastCalledWith('ready');
    stop();
    expect(remove).toHaveBeenCalled();
    expect(NextLocation.requestForegroundPermissions).not.toHaveBeenCalled();
    expect(native.readSources).not.toHaveBeenCalled();
  });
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
    await jest.advanceTimersByTimeAsync(1499);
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
