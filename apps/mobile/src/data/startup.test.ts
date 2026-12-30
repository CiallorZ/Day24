/// <reference types="jest" />
import { prepareStartup, refreshForegroundWeather, requestInitialLocation } from './startup';
import { useSettings } from './store';
import { foregroundPermission, locateAuthorizedPlace } from './location';
import { primeFromSnapshot, prefetchLatestWeather } from './queries';

jest.mock('./storage', () => ({
  KEYS: { settings: 'day24.settings.v1' },
  kv: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) },
}));

jest.mock('./queries', () => ({
  primeFromSnapshot: jest.fn(),
  prefetchLatestWeather: jest.fn(),
}));

jest.mock('./location', () => ({
  foregroundPermission: jest.fn(),
  locateAuthorizedPlace: jest.fn(),
  locationPermissionError: ({ granted }: { granted: boolean }) => granted ? null : '未授权',
}));

const permission = jest.mocked(foregroundPermission);
const locate = jest.mocked(locateAuthorizedPlace);
const prefetch = jest.mocked(prefetchLatestWeather);
const granted = { granted: true, status: 'granted', canAskAgain: true } as Awaited<ReturnType<typeof foregroundPermission>>;
const denied = { granted: false, status: 'denied', canAskAgain: false } as Awaited<ReturnType<typeof foregroundPermission>>;
const favorite = { id: 'om-foshan', name: '佛山市', admin: '广东省', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' };
const located = { ...favorite, id: '23.02,113.12', lat: 23.02, lon: 113.12 };

beforeEach(() => {
  useSettings.setState({ ...useSettings.getInitialState(), onboardingComplete: true, nearbyLabel: undefined });
  jest.mocked(primeFromSnapshot).mockResolvedValue(false);
  prefetch.mockResolvedValue(undefined);
  permission.mockResolvedValue(granted);
  locate.mockResolvedValue(located);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

test.each([true, false])('快照状态 %s 不等待天气网络请求', async cached => {
  useSettings.setState({ place: favorite, places: [favorite] });
  jest.mocked(primeFromSnapshot).mockResolvedValue(cached);
  prefetch.mockImplementation(() => new Promise<void>(() => undefined));
  await prepareStartup();
  expect(prefetch).toHaveBeenCalledTimes(1);
});

test('慢定位时先刷新当前城市，跨城后重新请求，回调不覆盖当前城市', async () => {
  jest.useFakeTimers();
  useSettings.setState({ place: favorite, places: [favorite], locationOptIn: true });
  const moved = { ...located, name: '示例市', id: 'moved', lat: 32 };
  locate.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(moved), 2000)));
  await prepareStartup();
  await jest.advanceTimersByTimeAsync(320);
  expect(prefetch).toHaveBeenCalledTimes(1);
  expect(useSettings.getState().place).toEqual(favorite);
  await jest.advanceTimersByTimeAsync(1680);
  expect(prefetch).toHaveBeenCalledTimes(2);
  expect(useSettings.getState().place).toMatchObject(moved);
});

test('读取快照一直没有返回也只等待本地读取预算', async () => {
  useSettings.setState({ place: favorite, places: [favorite] });
  jest.useFakeTimers();
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(primeFromSnapshot).mockImplementationOnce(() => new Promise<boolean>(() => undefined));
  const resolved = jest.fn();
  void prepareStartup().then(resolved);
  await jest.advanceTimersByTimeAsync(350);
  expect(resolved).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('快照超时'));
  expect(prefetch).toHaveBeenCalledTimes(1);
});

describe('新安装', () => {
  beforeEach(() => {
    useSettings.setState({ initialLocation: 'choose', onboardingComplete: false });
  });

  test('先等用户选择，不为默认城市预取，直接手选不会申请权限', async () => {
    await prepareStartup();
    await refreshForegroundWeather(() => true);
    expect(primeFromSnapshot).not.toHaveBeenCalled();
    expect(prefetch).not.toHaveBeenCalled();
    useSettings.getState().completeOnboarding();
    await requestInitialLocation();
    expect(permission).not.toHaveBeenCalled();
    expect(useSettings.getState()).toMatchObject({ initialLocation: null, onboardingComplete: true, locationOptIn: false });
  });

  test('双击只申请一次，定位成功后按新坐标立即预取，慢网络不阻塞首页', async () => {
    const requested = jest.fn();
    prefetch.mockImplementation(() => {
      requested(useSettings.getState().place);
      return new Promise<void>(() => undefined);
    });
    const result = requestInitialLocation();
    await expect(requestInitialLocation()).resolves.toBeUndefined();
    await expect(result).resolves.toBe('home');
    expect(permission).toHaveBeenCalledTimes(1);
    expect(permission).toHaveBeenCalledWith(true, expect.any(Function));
    expect(locate).toHaveBeenCalledTimes(1);
    expect(prefetch).toHaveBeenCalledTimes(1);
    expect(useSettings.getState()).toMatchObject({ initialLocation: null, onboardingComplete: true, locationOptIn: true, place: located });
    expect(requested).toHaveBeenCalledWith(located);
  expect(prefetch).toHaveBeenCalledWith('initial');
    expect(primeFromSnapshot).not.toHaveBeenCalled();
  });

  test('拒绝后进入城市选择，回前台和下次启动都不重复申请', async () => {
    permission.mockResolvedValue(denied);
    await expect(requestInitialLocation()).resolves.toBe('cities');
    expect(locate).not.toHaveBeenCalled();
    expect(prefetch).not.toHaveBeenCalled();
    await refreshForegroundWeather(() => true);
    await prepareStartup();
    expect(permission).toHaveBeenCalledTimes(1);
    expect(useSettings.getState()).toMatchObject({ initialLocation: null, onboardingComplete: true, locationOptIn: false });
  });

  test('定位不可用时转入城市选择，不启用自动定位', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    locate.mockRejectedValueOnce(new Error('定位服务未开启'));
    await expect(requestInitialLocation()).resolves.toBe('cities');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('首次定位失败'), 'Error');
    expect(useSettings.getState().locationOptIn).toBe(false);
    expect(prefetch).not.toHaveBeenCalled();
  });

  test('系统授权时间不占定位预算，超时后迟到的定位不能覆盖手选', async () => {
    jest.useFakeTimers();
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    permission.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(granted), 10000)));
    locate.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(located), 9000)));
    const result = requestInitialLocation();
    await jest.advanceTimersByTimeAsync(17999);
    expect(useSettings.getState().initialLocation).toBe('locating');
    await jest.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toBe('cities');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('超时'));
    useSettings.getState().addPlace(favorite);
    await jest.advanceTimersByTimeAsync(1000);
    expect(useSettings.getState()).toMatchObject({ place: favorite, locationOptIn: false });
    expect(prefetch).not.toHaveBeenCalled();
  });

  test('授权返回前改用手选，不再读取坐标', async () => {
    const result = requestInitialLocation();
    useSettings.getState().completeOnboarding();
    await expect(result).resolves.toBeUndefined();
    expect(locate).not.toHaveBeenCalled();
    expect(prefetch).not.toHaveBeenCalled();
  });

  test('定位过程中即使手选同一城市也取消原有请求', async () => {
    locate.mockImplementationOnce(async () => {
      const state = useSettings.getState();
      state.setPlace(state.place);
      return located;
    });
    await expect(requestInitialLocation()).resolves.toBeUndefined();
    expect(useSettings.getState().locationOptIn).toBe(false);
    expect(prefetch).not.toHaveBeenCalled();
  });

  test('首次定位返回时已退到后台，不写入位置或拉取天气', async () => {
    let foreground = true;
    locate.mockImplementationOnce(async () => {
      foreground = false;
      return located;
    });
    await expect(requestInitialLocation(() => foreground)).resolves.toBe('cities');
    expect(useSettings.getState().locationOptIn).toBe(false);
    expect(prefetch).not.toHaveBeenCalled();
  });
});

test('已选手动城市的老用户直接刷新天气，不查询定位权限', async () => {
  useSettings.getState().addPlace(favorite);
  await prepareStartup();
  await refreshForegroundWeather(() => true);
  expect(permission).not.toHaveBeenCalled();
  expect(prefetch).toHaveBeenCalledTimes(2);
  expect(useSettings.getState().place).toEqual(favorite);
});

test('启动时已授权定位会在同城收藏内刷新当前坐标', async () => {
  useSettings.setState({ locationOptIn: true, place: favorite, places: [favorite] });
  await prepareStartup();
  await Promise.resolve();
  expect(permission).toHaveBeenCalledWith(false);
  expect(useSettings.getState().place).toEqual({ ...located, id: favorite.id });
  expect(useSettings.getState().places).toEqual([favorite]);
  expect(prefetch).toHaveBeenCalledTimes(1);
});

test('启动定位坐标未变化时即使收藏 ID 不同也不重复写入状态', async () => {
  const original = { ...located, id: favorite.id };
  useSettings.setState({ locationOptIn: true, place: original, places: [favorite] });
  await prepareStartup();
  expect(useSettings.getState().place).toBe(original);
});

test('回前台重新确认定位，退出前台后丢弃未完成的定位结果', async () => {
  useSettings.setState({ locationOptIn: true });
  const active = jest.fn(() => true);
  await refreshForegroundWeather(active);
  expect(locate).toHaveBeenCalledWith(60_000, expect.any(Function));
  expect(useSettings.getState().place).toEqual(located);
  expect(prefetch).toHaveBeenCalledTimes(1);
  locate.mockImplementationOnce(async () => { active.mockReturnValue(false); return favorite; });
  await refreshForegroundWeather(active);
  expect(useSettings.getState().place).toEqual(located);
  expect(prefetch).toHaveBeenCalledTimes(1);
});

test('回前台时权限已撤回，保留城市并停止自动定位', async () => {
  useSettings.setState({ locationOptIn: true, place: favorite });
  permission.mockResolvedValue(denied);
  await refreshForegroundWeather(() => true);
  expect(permission).toHaveBeenCalledWith(false);
  expect(locate).not.toHaveBeenCalled();
  expect(useSettings.getState()).toMatchObject({ locationOptIn: false, place: favorite });
  expect(prefetch).toHaveBeenCalledTimes(1);
});

test('回前台定位途中手动选择城市，迟到结果不覆盖选择', async () => {
  useSettings.setState({ locationOptIn: true });
  locate.mockImplementationOnce(async () => {
    useSettings.getState().addPlace(favorite);
    return located;
  });
  await refreshForegroundWeather(() => true);
  expect(useSettings.getState()).toMatchObject({ place: favorite, locationOptIn: false });
});

test('开屏结束后回前台获取新位置，先前未完成的启动定位不能回写', async () => {
  jest.useFakeTimers();
  useSettings.setState({ locationOptIn: true });
  let active = true;
  locate.mockImplementationOnce(() => new Promise(resolve => setTimeout(() => resolve(favorite), 5000)));
  const startup = prepareStartup(() => active);
  await jest.advanceTimersByTimeAsync(4500);
  await startup;
  active = false;
  await refreshForegroundWeather(() => true);
  await jest.advanceTimersByTimeAsync(500);
  expect(useSettings.getState().place).toEqual(located);
  expect(prefetch).toHaveBeenCalledTimes(1);
});

test('回前台慢定位只让行 100 毫秒，同一查询精度的坐标变化不重发', async () => {
  jest.useFakeTimers();
  useSettings.setState({ locationOptIn: true, place: located, places: [located] });
  locate.mockImplementationOnce(() => new Promise(resolve =>
    setTimeout(() => resolve({ ...located, lat: located.lat + 0.0001 }), 1000)));
  const pending = refreshForegroundWeather(() => true);
  await jest.advanceTimersByTimeAsync(100);
  expect(prefetch).toHaveBeenCalledTimes(1);
  await jest.advanceTimersByTimeAsync(900);
  await pending;
  expect(prefetch).toHaveBeenCalledTimes(1);
});
