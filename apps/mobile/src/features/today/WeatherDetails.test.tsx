/// <reference types="jest" />
import { act } from 'react';
import type { ScreenBundle } from '@day24/contract';
import { WeatherDetailCard } from './WeatherDetails';
import { lifeTiles } from './weatherDetailItems';
import { lifeTileCopy } from '@/lib/lifeAdvice';

// 隔离原生弹层与图表，保留真实按钮、九宫格状态和弹层内容。
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('@/components/chrome', () => ({ Sheet: 'Sheet' }));
jest.mock('@/components/charts', () => ({ Curve: 'Curve' }));
jest.mock('@/components/glass', () => ({ GlassSurface: 'GlassSurface' }));
jest.mock('react-native-gesture-handler', () => ({}));
jest.mock('react-native-reanimated', () => ({}));
jest.mock('@/lib/now', () => ({ useNow: () => new Date('2026-12-24T08:00:00Z') }));
const { createRoot } = jest.requireActual('test-renderer');

test('九个按钮均可读出分类和短句，点击打开对应建议，关闭后可再选', async () => {
  const data = {
    units: 'metric', updatedAt: '2026-12-24T08:00:00Z', place: { tz: 'Asia/Shanghai' },
    current: { feelsLike: 8, wind: { speed: 12 }, precip: { mmPerHour: 1 }, humidity: 0.82, uvIndex: 4 },
    hours: [], days: [],
  } as unknown as ScreenBundle;
  const renderer = createRoot();
  await act(async () => renderer.render(<WeatherDetailCard kind="life" data={data} width={300} hour12={false} />));
  const buttons = () => renderer.container.queryAll((item: { props: { accessibilityRole?: string } }) =>
    item.props.accessibilityRole === 'button');
  expect(buttons()).toHaveLength(9);
  const sheet = () => renderer.container.queryAll((item: { type: string }) => item.type === 'Sheet')[0];
  expect(sheet().props.visible).toBe(false);
  for (const [index, [, label, advice, detail]] of lifeTiles(data).entries()) {
    const { text, accessibilityLabel } = lifeTileCopy(label, advice);
    expect(buttons()[index].props.accessibilityLabel).toBe(accessibilityLabel);
    await act(async () => buttons()[index].props.onClick());
    expect(buttons()[index].props.accessibilityState.expanded).toBe(true);
    expect(sheet().props).toMatchObject({ visible: true, title: label, summary: text });
    const content = sheet().queryAll((node: { children: unknown[] }) => typeof node.children[0] === 'string');
    expect(content.map((node: { children: string[] }) => node.children[0])).toEqual([detail.reason, detail.action]);
    await act(async () => sheet().props.onClose());
    expect(buttons()[index].props.accessibilityState.expanded).toBe(false);
    expect(sheet().props.visible).toBe(false);
  }
  await act(async () => renderer.unmount());
});

test('仅一小时的空气趋势保留曲线，终点刻度只出现一次', async () => {
  const airTrend = [0, 1].map(i => ({ at: new Date(1760000000000 + i * 3600000).toISOString(), aqi: 50 + i }));
  const data = {
    place: { tz: 'Asia/Shanghai' }, insights: { airTrend },
    air: { aqi: 50, at: airTrend[0]!.at, scale: 'cn', category: '优', pollutants: [] },
  } as unknown as ScreenBundle;
  const renderer = createRoot();
  await act(async () => renderer.render(<WeatherDetailCard kind="air" data={data} width={340} hour12={false} />));
  expect(renderer.container.queryAll((n: { type: string }) => n.type === 'Curve')[0].props.values).toEqual([50, 51]);
  expect(renderer.container.queryAll((n: { children: unknown[] }) => n.children.join('') === '1 小时后')).toHaveLength(1);
  await act(async () => renderer.unmount());
});
