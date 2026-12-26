import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useMotionPreference } from './useMotionPreference';

jest.mock('react', () => ({ ...jest.requireActual('react'), useSyncExternalStore: jest.fn() }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));

test('多个组件共用监听，延迟的初始读取不会覆盖最新系统设置', async () => {
  const remove = jest.fn();
  const listen = jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove });
  let resolve!: (value: boolean) => void;
  const initial = new Promise<boolean>(done => { resolve = done; });
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(initial);
  useMotionPreference();
  const [subscribe, read] = jest.mocked(useSyncExternalStore).mock.calls[0]!;
  const first = subscribe(jest.fn());
  const second = subscribe(jest.fn());
  expect(listen).toHaveBeenCalledTimes(1);
  const update = listen.mock.calls[0]![1] as (value: boolean) => void;
  update(true);
  resolve(false);
  await initial;
  expect(read()).toBe(true);
  first();
  expect(remove).not.toHaveBeenCalled();
  update(false);
  expect(read()).toBe(false);
  second();
  expect(remove).toHaveBeenCalledTimes(1);
  jest.restoreAllMocks();
});
