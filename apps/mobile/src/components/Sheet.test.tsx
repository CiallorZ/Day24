/// <reference types="jest" />
import { act, type ComponentRef } from 'react';
import { AccessibilityInfo, StyleSheet, Text, useWindowDimensions, type View } from 'react-native';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { layout, motion } from '@/design/tokens';
import { Sheet } from './chrome';

jest.mock('react-native-worklets', () => ({ scheduleOnUI: (run: () => void) => run() }));
jest.mock('@/lib/useMotionPreference', () => ({ useMotionPreference: jest.fn() }));
jest.mock('@/lib/deviceTier', () => ({ canBlurChrome: () => false }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 24, left: 12, right: 0 }),
}));
jest.mock('./glass', () => ({ GlassSurface: 'GlassSurface', GlassPressable: 'GlassPressable', useReduceTransparency: () => false }));
jest.mock('react-native-gesture-handler', () => ({
  GestureHandlerRootView: 'Root', GestureDetector: 'Detector',
  Gesture: { Pan: () => ({
    activeOffsetY() { return this; }, failOffsetX() { return this; }, onBegin() { return this; },
    onUpdate() { return this; }, onEnd() { return this; }, onFinalize() { return this; },
  }) },
}));
const mockExits: Array<(finished: boolean) => void> = [];
jest.mock('react-native-reanimated', () => {
  const { View, Easing } = jest.requireActual('react-native');
  const { useRef } = jest.requireActual('react');
  return {
    __esModule: true, default: { View }, Easing,
    useSharedValue: (value: number) => useRef({ value }).current,
    useAnimatedStyle: (style: () => object) => style(),
    withSpring: (value: number) => value, runOnJS: (fn: unknown) => fn,
    withTiming: (value: number, _: unknown, done: (finished: boolean) => void) => {
      mockExits.push(done);
      return value;
    },
  };
});

const { createRoot } = jest.requireActual('test-renderer');
type Node = { type: string; props: Record<string, any> };
const close = jest.fn();
const trigger = { current: {} as ComponentRef<typeof View> };
const summary = '今日最高 · 很强'.repeat(12);
function renderSheet(root: ReturnType<typeof createRoot>, visible: boolean) {
  return act(async () => root.render(
    <Sheet visible={visible} onClose={close} title="紫外线" summary={summary} returnFocusRef={trigger}>
      <Text>{'防晒建议'.repeat(100)}</Text>
    </Sheet>
  ));
}

beforeEach(() => {
  mockExits.length = 0;
  jest.clearAllMocks();
  jest.mocked(useMotionPreference).mockReturnValue(false);
  jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
});
afterEach(() => { jest.restoreAllMocks(); });

test('横屏小窗按安全区域居中，标题、长摘要与正文共用滚动区，旋转后重算边界', async () => {
  const window = jest.spyOn(require('react-native'), 'useWindowDimensions');
  window.mockReturnValue({ width: 800, height: 300, fontScale: 1.6, scale: 2 } satisfies ReturnType<typeof useWindowDimensions>);
  const root = createRoot();
  await renderSheet(root, true);
  const where = (predicate: (node: Node) => boolean) => root.container.queryAll(predicate)[0];
  const panel = () => StyleSheet.flatten(where(n => n.props.accessibilityViewIsModal).props.style);
  const anchor = where(n => n.props.pointerEvents === 'box-none');
  expect(StyleSheet.flatten(anchor.props.style)).toMatchObject({
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 44 + layout.panelGap,
    paddingBottom: 24 + layout.panelGap, paddingLeft: 12, paddingRight: 0,
  });
  expect(panel()).toMatchObject({ width: 560, maxHeight: 300 - 68 - 2 * layout.panelGap, flexShrink: 1 });
  expect(panel().height).toBeUndefined();
  expect(panel().transform[0].translateY).toBe(motion.panelEnterRise);
  expect(where(n => n.type === 'GlassSurface').props).toMatchObject({ tone: 'sheet', material: 'regular' });
  const scroll = where(n => n.props.keyboardShouldPersistTaps === 'handled');
  expect(StyleSheet.flatten(scroll.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 1 });
  expect(scroll.queryAll((n: Node) => n.props.accessibilityRole === 'header')).toHaveLength(1);
  expect(scroll.queryAll((n: { children: unknown[] }) => n.children[0] === summary)[0].props.numberOfLines).toBeUndefined();
  window.mockReturnValue({ width: 320, height: 720, fontScale: 1, scale: 2 });
  await renderSheet(root, true);
  expect(panel().width).toBe(320 - 12 - 2 * layout.pageMarginHero);
  expect(panel().maxHeight).toBeCloseTo(720 * 0.86);
  await act(async () => root.unmount());
});

test('未打开及退出后的弹层不再参与窗口测量或读取动效偏好', async () => {
  const root = createRoot();
  const dimensions = jest.spyOn(require('react-native'), 'useWindowDimensions');
  await renderSheet(root, false);
  expect(dimensions).not.toHaveBeenCalled();
  expect(useMotionPreference).not.toHaveBeenCalled();
  await renderSheet(root, true);
  expect(dimensions).toHaveBeenCalled();
  await renderSheet(root, false);
  await act(async () => mockExits[0]!(true));
  jest.clearAllMocks();
  await renderSheet(root, false);
  expect(dimensions).not.toHaveBeenCalled();
  expect(useMotionPreference).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

test('短内容不撑满可用高度，横竖屏都能打开', async () => {
  const root = createRoot();
  await act(async () => root.render(<Sheet visible onClose={close} title="穿衣"><Text>带件薄外套</Text></Sheet>));
  const modal = root.container.queryAll((n: Node) => n.props.onRequestClose)[0];
  expect(modal.props.hardwareAccelerated).toBe(true);
  expect(modal.props.supportedOrientations).toEqual(expect.arrayContaining(['portrait', 'landscape']));
  const panel = root.container.queryAll((n: Node) => n.props.accessibilityViewIsModal)[0];
  const style = StyleSheet.flatten(panel.props.style);
  expect(style.height).toBeUndefined();
  expect(style.flexGrow).toBeUndefined();
  const scroll = panel.queryAll((n: Node) => n.props.keyboardShouldPersistTaps === 'handled')[0];
  expect(StyleSheet.flatten(scroll.props.style).flexGrow).toBe(0);
  await act(async () => root.unmount());
});

test('减少动态效果时直接展示，返回、遮罩、关闭按钮和两种 Escape 均可关闭', async () => {
  jest.mocked(useMotionPreference).mockReturnValue(true);
  const root = createRoot();
  await renderSheet(root, false);
  await renderSheet(root, true);
  const props = (name: string) => root.container.queryAll((n: Node) => n.props[name])[0].props;
  expect(StyleSheet.flatten(props('accessibilityViewIsModal').style)).toMatchObject({
    opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }],
  });
  props('onRequestClose').onRequestClose();
  props('onAccessibilityEscape').onAccessibilityEscape();
  props('onKeyDown').onKeyDown({ nativeEvent: { key: 'Escape' } });
  props('onKeyDown').onKeyDown({ nativeEvent: { key: 'Enter' } });
  props('onClick').onClick();
  root.container.queryAll((n: Node) => n.props.accessibilityLabel === '关闭')[0].props.onPress();
  expect(close).toHaveBeenCalledTimes(5);
  await renderSheet(root, false);
  expect(mockExits).toHaveLength(0);
  expect(root.container.queryAll((n: Node) => n.props.accessibilityViewIsModal)).toHaveLength(0);
  expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledWith(trigger.current, 'focus');
  await act(async () => root.unmount());
});

test('关闭动画保留内容，快速重开不被旧回调卸载，最终退出才恢复焦点', async () => {
  const root = createRoot();
  const panels = () => root.container.queryAll((n: Node) => n.props.accessibilityViewIsModal);
  await renderSheet(root, true);
  await renderSheet(root, false);
  expect(panels()).toHaveLength(1);
  await renderSheet(root, true);
  await act(async () => mockExits[0]!(true));
  expect(panels()).toHaveLength(1);
  expect(AccessibilityInfo.sendAccessibilityEvent).not.toHaveBeenCalled();
  await renderSheet(root, false);
  await act(async () => mockExits[1]!(true));
  expect(panels()).toHaveLength(0);
  expect(AccessibilityInfo.sendAccessibilityEvent).toHaveBeenCalledTimes(1);
  await act(async () => root.unmount());
});
