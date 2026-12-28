/// <reference types="jest" />
import { act } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { __setTierOverride } from '@/lib/deviceTier';
import { GlassSurface } from '../glass';

jest.mock('expo-device', () => ({}));
jest.mock('expo-blur', () => ({ BlurView: 'BlurView' }));
jest.mock('expo-glass-effect', () => ({
  GlassView: 'GlassView',
  isGlassEffectAPIAvailable: () => true,
  isLiquidGlassAvailable: () => true,
}));
jest.mock('./LiquidGlassOptics', () => ({ LiquidGlassOptics: 'Optics' }));
jest.mock('react-native-reanimated', () => ({ useAnimatedStyle: (style: () => unknown) => style() }));

const { createRoot } = jest.requireActual('test-renderer');

afterEach(() => {
  __setTierOverride(null);
  jest.restoreAllMocks();
});

test('原生底栏、已有磨砂背景和内容面板只保留各自所需的光学层', async () => {
  __setTierOverride('high');
  const renderer = createRoot();
  const query = (type: string) => renderer.container.queryAll((node: { type: string }) => node.type === type);
  const read = jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(false);
  const subscribe = jest.spyOn(AccessibilityInfo, 'addEventListener');
  await act(async () => {
    renderer.render(<>
      <GlassSurface allowBlur externalGlass><View /></GlassSurface>
      <GlassSurface allowBlur externalGlass><View /></GlassSurface>
      <GlassSurface allowBlur frostedBackdrop tone="sheet"><View /></GlassSurface>
      <GlassSurface tone="sheet"><View /></GlassSurface>
    </>);
  });
  expect(read).toHaveBeenCalledTimes(1);
  expect(query('GlassView')).toHaveLength(0);
  expect(query('BlurView')).toHaveLength(0);
  expect(query('Optics').map((node: { props: { sheet: boolean } }) => node.props.sheet)).toEqual([false, true]);
  const update = subscribe.mock.calls.find(([name]) => name === 'reduceTransparencyChanged')![1] as (value: boolean) => void;
  await act(async () => update(true));
  expect(query('Optics')).toHaveLength(0);
  await act(async () => update(false));
  expect(query('Optics')).toHaveLength(2);
  await act(async () => renderer.unmount());
});

test('低档设备的浮动控件和内容面板都不挂载模糊或 Skia 画布', async () => {
  __setTierOverride('low');
  jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(false);
  const renderer = createRoot();
  await act(async () => {
    renderer.render(<>
      <GlassSurface allowBlur><View /></GlassSurface>
      <GlassSurface><View /></GlassSurface>
    </>);
  });
  expect(renderer.container.queryAll((node: { type: string }) =>
    ['GlassView', 'BlurView', 'Optics'].includes(node.type))).toHaveLength(0);
  await act(async () => renderer.unmount());
});
