/// <reference types="jest" />
import { useSettings } from './store';
import { screenKey } from './queries';
import { bffProvider } from './providers/bff';

jest.mock('./storage', () => ({
  KEYS: { settings: 'day24.settings.v1' },
  kv: {
    getItem: jest.fn(async () => null),
    setItem: jest.fn(async () => undefined),
    removeItem: jest.fn(async () => undefined),
  },
}));

const singapore = { id: 'sg', name: '新加坡', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' };
const hongkong = { id: 'hongkong', name: '香港', lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' };
const beijing = { id: 'bj', name: '北京', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' };
const foshanSearch = { id: 'om-foshan', name: '佛山市', admin: '广东省', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' };
const foshanLocation = { id: '23.02,113.12', name: '佛山市', admin: '广东省', lat: 23.02, lon: 113.12, tz: 'Asia/Shanghai' };

beforeEach(() => {
  useSettings.setState({
    place: singapore,
    places: [singapore, hongkong, beijing],
    locationOptIn: false,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('首次授权中断后重新选择，不自动续接权限请求，完成后不再展示', () => {
  const { merge, partialize } = useSettings.persist.getOptions();
  const fresh = merge!(undefined, useSettings.getInitialState());
  expect(fresh.initialLocation).toBe('choose');
  const saved = partialize!({ ...fresh, initialLocation: 'locating', onboardingComplete: true });
  expect(merge!(saved, useSettings.getInitialState()).initialLocation).toBe('choose');
  const completed = partialize!({ ...fresh, place: beijing, places: [beijing], initialLocation: null, onboardingComplete: true });
  expect(completed).not.toHaveProperty('initialLocation');
  expect(merge!(completed, useSettings.getInitialState())).toMatchObject({
    initialLocation: null, onboardingComplete: true, locationOptIn: false,
  });
});

test('旧版设置没有首次定位字段，保留城市、收藏顺序、外观和定位偏好', () => {
  const saved = {
    place: beijing, places: [beijing, singapore], locationOptIn: true, appearance: 'dark',
    units: 'imperial', hour12: true, aqiScale: 'us', pushRainEnabled: true,
  };
  const restored = useSettings.persist.getOptions().merge!(saved, useSettings.getInitialState());
  expect(restored).toMatchObject({ ...saved, initialLocation: null });
});

test('可以移除任意非当前城市，当前城市保持不变', () => {
  useSettings.getState().removePlace('hongkong');
  expect(useSettings.getState().place.id).toBe('sg');
  expect(useSettings.getState().places.map((item) => item.id)).toEqual(['sg', 'bj']);
});

test('删除当前定位城市会退出自动定位，避免启动时重新加入', () => {
  useSettings.setState({ locationOptIn: true });
  useSettings.getState().removePlace('sg');
  expect(useSettings.getState().place.id).toBe('hongkong');
  expect(useSettings.getState().locationOptIn).toBe(false);
});

test('删除非当前城市不改变自动定位偏好', () => {
  useSettings.setState({ locationOptIn: true });
  useSettings.getState().removePlace('hongkong');
  expect(useSettings.getState().place.id).toBe('sg');
  expect(useSettings.getState().locationOptIn).toBe(true);
});

test('上移下移会改收藏顺序，当前城市不变', () => {
  useSettings.getState().movePlace('bj', -1);
  expect(useSettings.getState().places.map((item) => item.id)).toEqual(['sg', 'bj', 'hongkong']);
  expect(useSettings.getState().place.id).toBe('sg');
  useSettings.getState().reorderPlaces(['bj', 'hongkong', 'sg']);
  expect(useSettings.getState().places.map((item) => item.id)).toEqual(['bj', 'hongkong', 'sg']);
});

test('搜索重复添加同城记录时复用原收藏位置与坐标', () => {
  useSettings.setState({ place: singapore, places: [singapore, hongkong, foshanSearch] });
  expect(useSettings.getState().addPlace(foshanLocation)).toBe(true);
  expect(useSettings.getState().places.map((item) => item.id)).toEqual(['sg', 'hongkong', 'om-foshan']);
  expect(useSettings.getState().place.id).toBe('om-foshan');
  expect(useSettings.getState().place).toMatchObject({ lat: 23.0215, lon: 113.1214 });
});

test('定位授权命中同城收藏时保留收藏身份并采用最新定位坐标', () => {
  useSettings.setState({ place: singapore, places: [singapore, hongkong, foshanSearch], locationOptIn: false });

  expect(useSettings.getState().setLocatedPlace(foshanLocation)).toBe(true);

  const state = useSettings.getState();
  expect(state.locationOptIn).toBe(true);
  expect(state.place).toMatchObject({
    id: 'om-foshan',
    name: '佛山市',
    admin: '广东省',
    lat: 23.02,
    lon: 113.12,
  });
  expect(state.places.find((item) => item.id === 'om-foshan')).toMatchObject({ lat: 23.0215, lon: 113.1214 });

  const key = screenKey({ ...state.place, units: state.units, aqiScale: state.aqiScale, hours: 48, days: 7 });
  expect(key[2]).toBe('23.020');
  expect(key[3]).toBe('113.120');

  // 手动从收藏列表选择城市时仍使用收藏自己的坐标。
  useSettings.getState().setPlace(state.places.find((item) => item.id === 'om-foshan')!);
  expect(useSettings.getState().place).toMatchObject({ id: 'om-foshan', lat: 23.0215, lon: 113.1214 });
  expect(useSettings.getState().locationOptIn).toBe(false);
});

test('定位更新后的坐标会进入 BFF 查询参数，而不是旧收藏坐标', async () => {
  useSettings.setState({ place: singapore, places: [singapore, hongkong, foshanSearch], locationOptIn: false });
  useSettings.getState().setLocatedPlace(foshanLocation);
  const place = useSettings.getState().place;
  const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({}),
  } as Response);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  await expect(bffProvider.getScreen({
    place,
    units: 'metric',
    aqiScale: 'cn',
    hours: 48,
    days: 7,
  })).rejects.toMatchObject({ name: 'ZodError' });

  const url = new URL(String(fetchSpy.mock.calls[0]?.[0]));
  expect(url.searchParams.get('lat')).toBe('23.02');
  expect(url.searchParams.get('lon')).toBe('113.12');
  expect(url.searchParams.get('name')).toBe('佛山市');
});

test('收藏已满时添加同城记录仍成功，新增第 13 个城市被拒绝', () => {
  const extra = Array.from({ length: 9 }, (_, index) => ({
    id: `city-${index}`,
    name: `城市${index}`,
    admin: '测试省',
    lat: 20 + index,
    lon: 100 + index,
    tz: 'Asia/Shanghai',
  }));
  useSettings.setState({ place: singapore, places: [singapore, hongkong, foshanSearch, ...extra] });
  expect(useSettings.getState().places).toHaveLength(12);
  expect(useSettings.getState().addPlace(foshanLocation)).toBe(true);
  expect(useSettings.getState().places).toHaveLength(12);
  expect(useSettings.getState().addPlace({
    id: 'new-city',
    name: '第十三城',
    lat: 10,
    lon: 10,
    tz: 'Africa/Abidjan',
  })).toBe(false);
  expect(useSettings.getState().places).toHaveLength(12);
});

test('直接设置当前城市时也会对齐到已收藏的同城记录', () => {
  useSettings.setState({ place: singapore, places: [singapore, hongkong, foshanSearch] });
  useSettings.getState().setPlace(foshanLocation);
  expect(useSettings.getState().place.id).toBe('om-foshan');
  expect(useSettings.getState().places).toHaveLength(3);
});

test('道路提示只留在当前会话，切换到手动城市后清除', () => {
  useSettings.getState().setLocatedPlace({ ...foshanLocation, nearbyLabel: '示例区 示范路附近' });
  const current = useSettings.getState();
  expect(current.nearbyLabel).toBe('示例区 示范路附近');
  expect(JSON.stringify(useSettings.persist.getOptions().partialize!(current))).not.toContain('示范路');
  current.setPlace(singapore);
  expect(useSettings.getState().nearbyLabel).toBeUndefined();
});

test('首次和旧版未编辑的预置列表都不默认请求新加坡', () => {
  const { merge } = useSettings.persist.getOptions();
  const initial = useSettings.getInitialState();
  for (const old of [undefined, { place: singapore, places: [singapore, hongkong], onboardingComplete: true }]) {
    const state = merge!(old, initial);
    expect(state).toMatchObject({ place: { id: '' }, places: [], initialLocation: 'choose' });
  }
  const chosen = merge!({ ...initial, place: singapore, places: [singapore, hongkong] }, initial);
  expect(chosen.places).toEqual([singapore, hongkong]);
  const saved = merge!({ place: singapore, places: [singapore, hongkong, beijing] }, initial);
  expect(saved.places).toEqual([singapore, hongkong, beijing]);
});

test('连续跨城定位只更新一个自动位置，保留手选收藏', () => {
  useSettings.setState({ ...useSettings.getInitialState(), place: beijing, places: [beijing] });
  useSettings.getState().setLocatedPlace(foshanLocation);
  useSettings.getState().setLocatedPlace(hongkong);
  expect(useSettings.getState().places).toEqual([hongkong, beijing]);
  useSettings.getState().setLocatedPlace(beijing);
  expect(useSettings.getState().places).toEqual([beijing]);
});
