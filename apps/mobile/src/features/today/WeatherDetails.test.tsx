/// <reference types="jest" />
import { act } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Curve } from '@/components/charts';
import { useIsFocused } from 'expo-router';
import type { ScreenBundle } from '@day24/contract';
import { WeatherDetailCard } from './WeatherDetails';
import { lifeTiles } from './weatherDetailItems';
import { lifeTileCopy } from '@/lib/lifeAdvice';

// 隔离原生弹层与图表，保留真实按钮、九宫格状态和弹层内容。
jest.mock('expo-router', () => ({ useIsFocused: jest.fn() }));
jest.mock('@/components/chrome', () => ({ Sheet: 'Sheet' }));
jest.mock('@/components/charts', () => ({
  Curve: jest.fn((props: object) => jest.requireActual('react').createElement('Curve', props)),
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ default: jest.fn() }));
beforeEach(() => {
  jest.mocked(useIsFocused).mockReturnValue(true);
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 390, height: 844, scale: 2, fontScale: 1 });
  jest.mocked(Curve).mockClear();
});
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

const airTrend = [120, 98, 132, 105].map((aqi, i) => ({
  at: new Date(Date.UTC(2026, 11, 24, 8 + i)).toISOString(), aqi,
}));
const airData = {
  place: { tz: 'Asia/Shanghai' }, insights: { airTrend },
  attribution: { text: '彩云天气 · 和风天气 · Open-Meteo' },
  air: {
    at: airTrend[0]!.at, aqi: 120, category: '轻度污染', scale: 'cn', primary: 'PM2.5',
    pollutants: [
      { key: 'pm2_5', value: 87, unit: 'µg/m³' },
      { key: 'pm10', value: 123, unit: 'µg/m³' },
      { key: 'o3', value: 46, unit: 'µg/m³' },
      { key: 'no2', value: 21, unit: 'µg/m³' },
      { key: 'so2', value: 0, unit: 'µg/m³' },
      { key: 'co', value: 0.81, unit: 'mg/m³' },
    ],
  },
} as unknown as ScreenBundle;

test.each([
  [360, 1, '33.333%'],
  [320, 1, '50%'],
  [320, 1.8, '100%'],
] as const)('卡片宽 %i、字号倍率 %s，污染物列宽 %s，保留读数、单位与来源', async (width, fontScale, column) => {
  jest.mocked(useWindowDimensions).mockReturnValue({ width: 390, height: 844, scale: 2, fontScale });
  const root = createRoot();
  await act(async () => root.render(
    <WeatherDetailCard kind="air" data={airData} width={width} hour12 aqiScale="us" />
  ));
  const text = root.container.queryAll((node: { children: unknown[] }) => typeof node.children[0] === 'string')
    .map((node: { children: string[] }) => node.children.join(''));
  expect(text).toEqual(expect.arrayContaining([
    'AQI · 暂用国标', '120', '轻度污染', '首要污染物 PM2.5', '98 – 132',
    '监测时间 2026-12-24 下午4:00', '天气数据来源 彩云天气 · 和风天气 · Open-Meteo',
  ]));
  expect(text).not.toContain('1.5 小时后');
  const cells = root.container.queryAll((node: { props: { accessibilityLabel?: string } }) =>
    /^(PM2\.5|PM10|O3|NO2|SO2|CO)，/.test(node.props.accessibilityLabel ?? ''));
  expect(cells.map((cell: { props: { accessibilityLabel: string } }) => cell.props.accessibilityLabel)).toEqual([
    'PM2.5，87 µg/m³', 'PM10，123 µg/m³', 'O3，46 µg/m³', 'NO2，21 µg/m³', 'SO2，0 µg/m³', 'CO，0.81 mg/m³',
  ]);
  for (const cell of cells) expect(StyleSheet.flatten(cell.props.style).width).toBe(column);
  await act(async () => root.unmount());
});

test('无关天气更新和时制切换复用静态曲线，趋势变化时刷新', async () => {
  const root = createRoot();
  const render = (data: ScreenBundle, hour12 = false) => root.render(
    <WeatherDetailCard kind="air" data={data} width={340} hour12={hour12} />
  );
  await act(async () => render(airData));
  expect(Curve).toHaveBeenCalledTimes(1);
  expect(jest.mocked(Curve).mock.calls[0]![0]).toMatchObject({
    selectedIndex: 0, showArea: false, values: [120, 98, 132, 105],
    accessibilityLabel: expect.stringContaining('最低 98，最高 132'),
  });
  await act(async () => render({ ...airData, updatedAt: '2026-12-24T08:10:00Z' }, true));
  expect(Curve).toHaveBeenCalledTimes(1);
  const next = airTrend.map(point => ({ ...point, aqi: point.aqi + 1 }));
  await act(async () => render({ ...airData, insights: { ...airData.insights!, airTrend: next } }));
  expect(Curve).toHaveBeenCalledTimes(2);
  expect(jest.mocked(Curve).mock.calls[1]![0].values).toEqual([121, 99, 133, 106]);
  await act(async () => root.unmount());
});

test('趋势缺测不连线，无污染物不留空标题，缺少空气数据时不重复天气实况', async () => {
  const root = createRoot();
  const data = { ...airData, air: { ...airData.air!, primary: null, pollutants: [] },
    insights: { ...airData.insights!, airTrend: [airTrend[0]!, airTrend[2]!] } };
  await act(async () => root.render(<WeatherDetailCard kind="air" data={data} width={320} hour12={false} />));
  const find = (label: string) => root.container.queryAll((node: { children: unknown[] }) => node.children.join('') === label);
  expect(Curve).not.toHaveBeenCalled();
  expect(find('空气质量趋势暂缺')).toHaveLength(1);
  expect(find('污染物浓度')).toHaveLength(0);
  await act(async () => root.render(<WeatherDetailCard kind="air" data={{ ...data, air: null }} width={320} hour12={false} />));
  expect(find('空气质量')).toHaveLength(0);
  expect(find('天气实况')).toHaveLength(0);
  await act(async () => root.unmount());
});

test('页面失焦时不挂载曲线，保留趋势摘要和等高占位', async () => {
  jest.mocked(useIsFocused).mockReturnValue(false);
  const root = createRoot();
  await act(async () => root.render(<WeatherDetailCard kind="air" data={airData} width={320} hour12={false} />));
  expect(Curve).not.toHaveBeenCalled();
  expect(root.container.queryAll((node: { children: unknown[] }) => node.children.join('') === '98 – 132')).toHaveLength(1);
  const placeholders = root.container.queryAll((node: { props: { style?: { height?: number } } }) =>
    node.props.style?.height === 68);
  expect(placeholders).toHaveLength(1);
  await act(async () => root.unmount());
});
