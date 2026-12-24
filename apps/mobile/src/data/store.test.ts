/// <reference types="jest" />
import { useSettings } from './store';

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

beforeEach(() => {
  useSettings.setState({
    place: singapore,
    places: [singapore, hongkong, beijing],
  });
});

test('可以移除任意非当前城市，当前城市保持不变', () => {
  useSettings.getState().removePlace('hongkong');
  expect(useSettings.getState().place.id).toBe('sg');
  expect(useSettings.getState().places.map((item) => item.id)).toEqual(['sg', 'bj']);
});

test('上移下移会改收藏顺序，当前城市不变', () => {
  useSettings.getState().movePlace('bj', -1);
  expect(useSettings.getState().places.map((item) => item.id)).toEqual(['sg', 'bj', 'hongkong']);
  expect(useSettings.getState().place.id).toBe('sg');
  useSettings.getState().reorderPlaces(['bj', 'hongkong', 'sg']);
  expect(useSettings.getState().places.map((item) => item.id)).toEqual(['bj', 'hongkong', 'sg']);
});
