/// <reference types="jest" />
import { act, createContext, createRef, useContext } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from 'expo-router';
import { cancelAnimation, withRepeat, withSequence } from 'react-native-reanimated';
import { WeatherCode, WeatherText } from '@day24/contract';
import { ThemeProvider } from '@/design/theme';
import { motion } from '@/design/tokens';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { WeatherMotion } from './WeatherMotion';

jest.mock('react-native-worklets', () => ({ scheduleOnUI: (run: () => void) => run() }));
jest.mock('expo-router', () => ({ useIsFocused: jest.fn() }));
jest.mock('@/lib/useMotionPreference', () => ({ useMotionPreference: jest.fn() }));
jest.mock('@shopify/react-native-skia', () => ({
  Canvas: 'Canvas', Circle: 'Circle', Group: 'Group', LinearGradient: 'LinearGradient', Path: 'Path',
  RadialGradient: 'RadialGradient', BlurMask: 'BlurMask', Rect: 'Rect', vec: (x: number, y: number) => ({ x, y }),
}));
jest.mock('react-native-reanimated', () => {
  const { View, Easing } = jest.requireActual('react-native');
  const { useRef } = jest.requireActual('react');
  return {
    __esModule: true, default: { View }, Easing,
    useSharedValue: (value: number) => useRef({ value }).current,
    useAnimatedStyle: (style: () => object) => style(),
    withTiming: (value: number) => value,
    withRepeat: jest.fn(() => 0), withSequence: jest.fn(() => 0), cancelAnimation: jest.fn(),
  };
});

const { createRoot } = jest.requireActual('test-renderer');
const initial = AppState.currentState;
const Focused = createContext(true);
const Reduced = createContext(false);
let updateState: (state: AppStateStatus) => void;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    updateState = listener;
    return { remove: jest.fn() };
  });
  jest.mocked(useIsFocused).mockImplementation(() => useContext(Focused));
  jest.mocked(useMotionPreference).mockImplementation(() => useContext(Reduced));
});

afterEach(() => {
  AppState.currentState = initial;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const button = (node: { props: { accessibilityRole?: string; accessible?: boolean } }) =>
  node.props.accessibilityRole === 'button' && node.props.accessible;

test.each([
  ['light', false], ['light', true], ['dark', false], ['dark', true],
] as const)('%s 主题与夜间状态 %s 下可渲染全部天气，未知天气不占用交互区', async (preference, isNight) => {
  const root = createRoot();
  for (const condition of WeatherCode.options) {
    await act(async () => {
      root.render(<ThemeProvider preference={preference}>
        <WeatherMotion width={196} active isNight={isNight} condition={condition} />
      </ThemeProvider>);
    });
    const layers = root.container.queryAll((node: { type: string }) => node.type === 'Canvas');
    expect(layers.length > 0).toBe(condition !== 'unknown');
    const buttons = root.container.queryAll(button);
    expect(buttons).toHaveLength(condition === 'unknown' ? 0 : 1);
    if (condition !== 'unknown') expect(buttons[0].props.accessibilityLabel).toContain(WeatherText[condition]);
  }
  await act(async () => root.unmount());
});

test('入场时可以点击，离屏取消待机，前后台和减弱动画切换清理所有循环', async () => {
  const root = createRoot();
  const render = async (active: boolean, reduced = false, focused = true) => act(async () => {
    root.render(<Focused.Provider value={focused}>
      <Reduced.Provider value={reduced}>
        <WeatherMotion width={260} condition="thunder" isNight active={active} />
      </Reduced.Provider>
    </Focused.Provider>);
  });
  const settle = () => jest.advanceTimersByTime(motion.duration.base);
  await render(true);
  await act(async () => root.container.queryAll(button)[0].props.onClick());
  expect(withSequence).toHaveBeenCalledWith(1, 0);
  expect(withRepeat).not.toHaveBeenCalled();
  await render(false);
  settle();
  expect(withRepeat).not.toHaveBeenCalled();
  expect(root.container.queryAll(button)).toHaveLength(0);
  await render(true);
  settle();
  expect(withRepeat).toHaveBeenCalledTimes(2);
  jest.mocked(cancelAnimation).mockClear();
  await act(async () => updateState('background'));
  expect(cancelAnimation).toHaveBeenCalledTimes(3);
  await act(async () => updateState('active'));
  settle();
  expect(withRepeat).toHaveBeenCalledTimes(4);
  await render(true, true);
  settle();
  expect(root.container.queryAll(button)).toHaveLength(0);
  expect(withRepeat).toHaveBeenCalledTimes(4);
  await render(true, false, false);
  settle();
  expect(withRepeat).toHaveBeenCalledTimes(4);
  await act(async () => root.unmount());
});

test('滚动跨越首屏时只通过场景句柄暂停和恢复动画', async () => {
  const root = createRoot();
  const visibilityRef = createRef<(visible: boolean) => void>();
  await act(async () => root.render(<WeatherMotion width={220} condition="rain" active visibilityRef={visibilityRef} />));
  await act(async () => visibilityRef.current!(false));
  jest.advanceTimersByTime(motion.duration.base);
  expect(withRepeat).not.toHaveBeenCalled();
  expect(root.container.queryAll(button)).toHaveLength(0);
  await act(async () => visibilityRef.current!(true));
  jest.advanceTimersByTime(motion.duration.base);
  expect(withRepeat).toHaveBeenCalledTimes(2);
  expect(root.container.queryAll(button)).toHaveLength(1);
  await act(async () => root.unmount());
  expect(visibilityRef.current).toBeNull();
});

test('离屏暂停时保留两层光影纹理，切页后释放', async () => {
  const root = createRoot();
  const visibilityRef = createRef<(visible: boolean) => void>();
  const render = async (focused: boolean) => act(async () => {
    root.render(<Focused.Provider value={focused}>
      <WeatherMotion condition="rain" width={196} active visibilityRef={visibilityRef} />
    </Focused.Provider>);
  });
  const textures = () => root.container.queryAll((node: { props: { renderToHardwareTextureAndroid?: boolean } }) =>
    node.props.renderToHardwareTextureAndroid === true);
  await render(true);
  expect(textures()).toHaveLength(2);
  await act(async () => visibilityRef.current?.(false));
  expect(root.container.queryAll(button)).toHaveLength(0);
  expect(textures()).toHaveLength(2);
  await render(false);
  expect(textures()).toHaveLength(0);
  await act(async () => root.unmount());
});
