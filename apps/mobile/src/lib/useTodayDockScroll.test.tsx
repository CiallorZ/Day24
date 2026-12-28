/// <reference types="jest" />
import { act } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type { FlashListRef } from '@shopify/flash-list';
import { useIsFocused } from 'expo-router';
import { withTiming, type SharedValue } from 'react-native-reanimated';
import { DockHiddenContext, useDockStyle, useTodayDockScroll } from './useTodayDockScroll';
import { StatusBarVeil } from '@/components/Immersive';

jest.mock('@/components/glass', () => ({ GlassSurface: 'GlassSurface' }));
jest.mock('expo-router', () => ({ useIsFocused: jest.fn() }));
const mockOffset = { value: 0 };
const mockBind = jest.fn();
let mockFrame: () => void;
jest.mock('react-native-reanimated', () => {
  const { useRef } = jest.requireActual('react');
  return {
    Easing: jest.requireActual('react-native').Easing,
    useSharedValue: (value: number) => useRef({ value }).current,
    useAnimatedRef: () => mockBind,
    useScrollOffset: () => mockOffset,
    useAnimatedStyle: (style: () => object) => style(),
    withTiming: jest.fn((value: number) => value),
    useAnimatedReaction: (read: () => number | null, react: (y: number | null, last: number | null) => void) => {
      const last = useRef(null);
      mockFrame = () => {
        const y = read();
        react(y, last.current);
        last.current = y;
      };
    },
  };
});

const { createRoot } = jest.requireActual('test-renderer');
const hidden = { value: false } as SharedValue<boolean>;
const nativeView = {};
const list = { current: { getNativeScrollRef: () => nativeView } as FlashListRef<string> };
const weather = { current: jest.fn() };
let onScroll: ReturnType<typeof useTodayDockScroll>;
let root: ReturnType<typeof createRoot>;

function Home({ enabled }: { enabled: boolean }) {
  onScroll = useTodayDockScroll(list, enabled, 'sg', { current: 300 }, weather);
  return null;
}

async function render(focused = true, enabled = true) {
  jest.mocked(useIsFocused).mockReturnValue(focused);
  await act(async () => root.render(
    <DockHiddenContext.Provider value={hidden}><Home enabled={enabled} /></DockHiddenContext.Provider>
  ));
  mockFrame();
}

function scroll(y: number) {
  mockOffset.value = y;
  mockFrame();
}

beforeEach(() => {
  jest.clearAllMocks();
  root = createRoot();
  mockOffset.value = 0;
  hidden.value = false;
});
afterEach(async () => { await act(async () => root.unmount()); });

test('原生滚动独立于 JS 回调，慢滑累计位移，反向微抖不误触，回顶和下拉恢复', async () => {
  await render();
  expect(mockBind).toHaveBeenCalledWith(nativeView);
  [5, 8, 14, 19].forEach(scroll);
  expect(hidden.value).toBe(false);
  [21, 80, 75, 72].forEach(scroll);
  expect(hidden.value).toBe(true);
  scroll(69);
  expect(hidden.value).toBe(false);
  scroll(100);
  expect(hidden.value).toBe(true);
  scroll(0);
  expect(hidden.value).toBe(false);
  scroll(-60);
  scroll(0);
  expect(hidden.value).toBe(false);
  expect(weather.current).not.toHaveBeenCalled();
});

test('切屏和切至侧栏立即恢复，离屏惯性不影响底栏，返回时保留滚动位置', async () => {
  await render();
  scroll(400);
  expect(hidden.value).toBe(true);
  await render(false);
  scroll(500);
  expect(hidden.value).toBe(false);
  await render();
  expect(hidden.value).toBe(false);
  scroll(530);
  expect(hidden.value).toBe(true);
  await render(true, false);
  scroll(600);
  expect(hidden.value).toBe(false);
});

test('底部回弹不展开，天气动效只在跨过首屏边界时切换', async () => {
  await render();
  for (const y of [0, 80, 300, 450, 500, 540, 500, 470, 299]) {
    onScroll({ nativeEvent: {
      contentOffset: { y }, contentSize: { height: 1100 }, layoutMeasurement: { height: 600 },
    } } as NativeSyntheticEvent<NativeScrollEvent>);
    scroll(y);
    if (y === 500) expect(hidden.value).toBe(true);
    if (y === 470) expect(hidden.value).toBe(false);
  }
  expect(weather.current.mock.calls).toEqual([[true], [false], [true]]);
});

test('减弱动态直接移出整块底栏，非首页保持可见，正常模式使用计时动画', () => {
  hidden.value = true;
  expect(useDockStyle(hidden, true, 116, true)).toEqual({ transform: [{ translateY: 116 }] });
  expect(useDockStyle(hidden, false, 116, false)).toEqual({ transform: [{ translateY: 0 }] });
  expect(withTiming).not.toHaveBeenCalled();
  expect(useDockStyle(hidden, true, 116, false)).toEqual({ transform: [{ translateY: 116 }] });
  expect(withTiming).toHaveBeenCalledTimes(1);
});

test('状态栏不绘制额外渐变层', () => {
  expect(StatusBarVeil()).toBeNull();
});
