/// <reference types="jest" />
import { act } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import type { ScreenBundle } from '@day24/contract';
import { ThemeProvider } from '@/design/theme';
import { MetricGrid } from './MetricGrid';

// 在 Jest 中隔离原生玻璃着色器，保留实际的 Pressable、排版、主题和图表。
jest.mock('@/components/glass', () => ({ GlassSurface: 'GlassSurface' }));
jest.mock('react-native-gesture-handler', () => ({}));
jest.mock('react-native-reanimated', () => ({ useSharedValue: (value: number) => ({ value }), withTiming: (v: number) => v }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ default: jest.fn() }));

const { createRoot } = jest.requireActual('test-renderer');
const now = new Date('2026-12-28T07:24:30+08:00');
const data = {
  place: { tz: 'Asia/Shanghai' }, units: 'metric', updatedAt: now.toISOString(), days: [],
  current: {
    uvIndex: 0, humidity: 0.47, feelsLike: 7, pressure: 1018,
    wind: { speed: 9, scale: 2, degree: 0, compass: '北' },
  },
  sun: { sunrise: '07:06', sunset: '17:51', polar: 'none' },
} as unknown as ScreenBundle;

test.each(['light', 'dark'] as const)('%s 模式下六张玻璃卡分组朗读，只有紫外线与日照整卡可激活', async preference => {
  const renderer = createRoot();
  const onUv = jest.fn();
  const onSun = jest.fn();
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 320, height: 680, scale: 2, fontScale: 1.8 });
  await act(async () => {
    renderer.render(<ThemeProvider preference={preference}>
      <MetricGrid data={data} now={now} hour12={preference === 'dark'} onUv={onUv} onSun={onSun} />
    </ThemeProvider>);
  });
  const cards = renderer.container.queryAll((item: { type: string }) => item.type === 'GlassSurface');
  expect(cards).toHaveLength(6);
  const buttons = renderer.container.queryAll((item: { props: { accessibilityRole?: string } }) =>
    item.props.accessibilityRole === 'button');
  expect(buttons).toHaveLength(2);
  expect(StyleSheet.flatten(buttons[0].props.style).width).toBe('100%');
  expect(buttons[0].props.accessibilityLabel).toContain('紫外线指数，0');
  expect(buttons[1].props.accessibilityLabel).toContain('距日落，10小时26分');
  expect(buttons[1].props.accessibilityLabel).toContain(preference === 'dark' ? '下午5:51' : '17:51');
  await act(async () => {
    buttons[0].props.onClick();
    buttons[1].props.onClick();
  });
  expect(onUv).toHaveBeenCalledTimes(1);
  expect(onSun).toHaveBeenCalledTimes(1);
  await act(async () => renderer.unmount());
});
