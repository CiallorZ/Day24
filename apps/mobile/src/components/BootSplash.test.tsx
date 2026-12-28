/// <reference types="jest" />
import { act } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { withRepeat } from 'react-native-reanimated';
import { ThemeProvider } from '@/design/theme';
import { ref } from '@/design/tokens';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { BootSplash } from './BootSplash';

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ default: jest.fn() }));
jest.mock('@/lib/useMotionPreference', () => ({ useMotionPreference: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 30, bottom: 20, left: 12, right: 0 }),
}));
jest.mock('./Atmosphere', () => ({ Atmosphere: 'Atmosphere' }));
jest.mock('./chrome', () => ({ PrimaryButton: 'PrimaryButton' }));
jest.mock('./primitives', () => ({ T: 'T', TextButton: 'TextButton' }));

const mockExit = jest.fn();
jest.mock('react-native-reanimated', () => {
  const { View, Easing } = jest.requireActual('react-native');
  const { useRef } = jest.requireActual('react');
  return {
    __esModule: true, default: { View, createAnimatedComponent: (component: unknown) => component }, Easing,
    useSharedValue: (value: number) => useRef({ value }).current,
    useAnimatedStyle: (style: () => object) => style(),
    useAnimatedProps: (props: () => object) => props(),
    withDelay: () => 0, withRepeat: jest.fn(() => 0), cancelAnimation: jest.fn(),
    runOnJS: (fn: unknown) => fn,
    withTiming: (value: number, _: unknown, done?: (finished: boolean) => void) => {
      if (done) mockExit(done);
      return value;
    },
  };
});

const { createRoot } = jest.requireActual('test-renderer');
type Node = { type: string; props: Record<string, any> };
const onPainted = jest.fn();
const onFinished = jest.fn();
const props = { onPainted, onFinished, onLocate: jest.fn(), onChooseCity: jest.fn() };

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useMotionPreference).mockReturnValue(false);
});

test.each(['light', 'dark'] as const)('%s 开屏在标志定位前保留原生层，首帧居中且不受应用偏好影响', async system => {
  jest.mocked(useColorScheme).mockReturnValue(system);
  const root = createRoot();
  const render = (exiting = false) => act(async () => root.render(
    <ThemeProvider preference={system === 'light' ? 'dark' : 'light'}>
      <ThemeProvider preference="system">
        <BootSplash {...props} exiting={exiting} initialLocation={exiting ? null : 'choose'} />
      </ThemeProvider>
    </ThemeProvider>
  ));
  const layers = () => root.container.queryAll((node: Node) => !!node.props.onLayout);
  await render();
  expect(StyleSheet.flatten(layers()[0].props.style).backgroundColor).toBe(ref[system].canvas);
  await act(async () => layers()[0].props.onLayout({ nativeEvent: { layout: { height: 800 } } }));
  expect(onPainted).not.toHaveBeenCalled();
  expect(withRepeat).not.toHaveBeenCalled();
  await act(async () => layers()[1].props.onLayout({ nativeEvent: { layout: { y: 150, height: 116 } } }));
  expect(onPainted).toHaveBeenCalledTimes(1);
  const mark = StyleSheet.flatten(layers()[1].props.style);
  expect(mark.opacity ?? 1).toBe(1);
  expect(mark.transform[0].translateX).toBe(-6);
  expect(mark.transform[1].translateY + 150 + 58).toBe(400 - 9);
  expect(withRepeat).toHaveBeenCalledTimes(1);
  jest.mocked(useColorScheme).mockReturnValue(system === 'light' ? 'dark' : 'light');
  await render(true);
  expect(StyleSheet.flatten(layers()[0].props.style).backgroundColor).toBe(ref[system === 'light' ? 'dark' : 'light'].canvas);
  expect(root.container.queryAll((node: Node) => node.type === 'PrimaryButton')).toHaveLength(1);
  expect(onPainted).toHaveBeenCalledTimes(1);
  expect(mockExit).toHaveBeenCalledTimes(1);
  mockExit.mock.calls[0]![0](false);
  expect(onFinished).not.toHaveBeenCalled();
  mockExit.mock.calls[0]![0](true);
  expect(onFinished).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
});

test('减少动态效果且首页已经就绪时仍先交接，再直接结束开屏', async () => {
  jest.mocked(useMotionPreference).mockReturnValue(true);
  const root = createRoot();
  await act(async () => root.render(<BootSplash {...props} exiting initialLocation={null} />));
  const layers = root.container.queryAll((node: Node) => !!node.props.onLayout);
  await act(async () => layers[1].props.onLayout({ nativeEvent: { layout: { y: 250, height: 116 } } }));
  expect(onFinished).not.toHaveBeenCalled();
  await act(async () => layers[0].props.onLayout({ nativeEvent: { layout: { height: 740 } } }));
  expect(onPainted.mock.invocationCallOrder[0]).toBeLessThan(onFinished.mock.invocationCallOrder[0]!);
  expect(withRepeat).not.toHaveBeenCalled();
  expect(mockExit).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});
