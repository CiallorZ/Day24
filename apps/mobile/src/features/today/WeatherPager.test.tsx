/// <reference types="jest" />
import { act } from 'react';
import type { ScreenBundle } from '@day24/contract';
import { TodayCurve } from './TodayCurve';
import { WeatherPager } from './WeatherPager';
import { DailyCard, HourlyCard } from './ForecastCards';

const mockViewport = jest.fn();
import { createRadarVisibility } from '@/lib/radar';
jest.mock('@/data/store', () => ({ useSettings: () => ({ lat: 23.02, lon: 113.12 }) }));
jest.mock('@shopify/react-native-skia', () => ({ Canvas: 'Canvas', Image: 'Image' }));
jest.mock('@/lib/radarQueries', () => ({
  LOCAL_ZOOM: 7, useRadarActive: () => true,
  useRadarViewport: (...args: unknown[]) => {
    mockViewport(...args);
    return { region: 'local', base: { data: { image: 'map' } }, cover: {}, echo: {} };
  },
}));
const mockScroll = jest.fn();
const mockPush = jest.fn();
let mockReduced = true;
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useIsFocused: () => true }));
jest.mock('@/lib/useMotionPreference', () => ({ useMotionPreference: () => mockReduced }));
jest.mock('@/components/charts', () => ({ Curve: 'Curve' }));
jest.mock('@/components/glass', () => ({ GlassSurface: 'GlassSurface' }));
jest.mock('@/components/primitives', () => ({ Panel: 'Panel', Segmented: 'Segmented', T: 'T' }));
jest.mock('react-native-reanimated', () => ({}));
jest.mock('react-native/Libraries/Components/ScrollView/ScrollView', () => ({
  default: ({ ref, ...props }: { ref: React.Ref<unknown> }) => {
    const React = require('react');
    React.useImperativeHandle(ref, () => ({ scrollTo: mockScroll }));
    return React.createElement('Scroll', props);
  },
}));

const { createRoot } = jest.requireActual('test-renderer');
const now = new Date('2026-12-28T00:00:00Z');
const data = {
  place: { tz: 'Asia/Shanghai' }, units: 'metric',
  current: { wind: { scale: 2 }, precip: { mmPerHour: 0 } },
  days: [{ date: '2026-12-28', text: '晴', condition: 'clear', min: -8, max: 6 }],
  hours: [0, 1, 3].map(i => ({ at: new Date(+now + i * 3600000).toISOString(), condition: 'clear', temperature: i, windSpeed: 6 })),
} as unknown as ScreenBundle;

test.each([true, false])('减少动态效果 %s，快速切换忽略旧回调，手势与改宽保留当前页', async reduced => {
  mockReduced = reduced;
  const renderer = createRoot();
  const visibility = createRadarVisibility();
  const rain = { dry: false, showHint: true, title: '有雨', hint: '留意路滑', minutes: 2, rates: [1, 1, 0] };
  await act(async () => renderer.render(<WeatherPager visibility={visibility} data={data} now={now} hour12 rain={rain}>{null}</WeatherPager>));
  const node = (type: string) => renderer.container.queryAll((n: { type: string }) => n.type === type)[0].props;
  const resize = (width: number) => act(async () => node('View').onLayout({ nativeEvent: { layout: { width } } }));
  const end = (x: number) => act(async () => node('Scroll').onMomentumScrollEnd({ nativeEvent: { contentOffset: { x } } }));
  mockViewport.mockClear();
  await resize(224);
  expect(mockViewport).not.toHaveBeenCalled();
  await act(async () => visibility.onViewableItemsChanged({ viewableItems: [{ item: 'rain' }] }));
  expect(mockViewport).toHaveBeenLastCalledWith(23.02, 113.12, 7, true);
  expect(node('Image').image).toBe('map');
  expect(node('Curve').values).toEqual(rain.rates);
  const radar = renderer.container.queryAll((n: { props: { accessibilityRole?: string } }) => n.props.accessibilityRole === 'button')[0];
  await act(async () => radar.props.onClick());
  expect(mockPush).toHaveBeenLastCalledWith('/radar');
  node('Scroll').onContentSizeChange();
  await act(async () => node('Segmented').onChange('travel'));
  expect(renderer.container.queryAll((n: { type: string }) => n.type === 'Canvas')).toHaveLength(0);
  await act(async () => node('Segmented').onChange('temperature'));
  expect(mockScroll).toHaveBeenLastCalledWith({ x: 448, animated: !reduced });
  await end(224);
  expect(node('Segmented').value).toBe('temperature');
  mockScroll.mockClear();
  node('Scroll').onContentSizeChange();
  await act(async () => node('Segmented').onChange('temperature'));
  expect(mockScroll).not.toHaveBeenCalled();
  node('Scroll').onScrollBeginDrag();
  await act(async () => node('Scroll').onScrollEndDrag({ nativeEvent: { targetContentOffset: { x: 224 } } }));
  expect(node('Segmented').value).toBe('travel');
  await end(224);
  expect(node('Segmented').value).toBe('travel');
  await resize(240);
  node('Scroll').onContentSizeChange();
  expect(mockScroll).toHaveBeenLastCalledWith({ x: 240, animated: false });
  await act(async () => renderer.unmount());
});

test('两个预报卡头各保留一个入口，温度与曲线分开排版', async () => {
  const renderer = createRoot();
  await act(async () => renderer.render(<>
    <DailyCard data={data} now={now} />
    <HourlyCard data={data} now={now} hour12 dry />
  </>));
  mockPush.mockClear();
  const buttons = renderer.container.queryAll((n: { props: { accessibilityRole?: string } }) => n.props.accessibilityRole === 'button');
  expect(buttons).toHaveLength(2);
  await act(async () => {
    buttons[0].props.onClick();
    buttons[1].props.onClick();
  });
  expect(mockPush.mock.calls).toEqual([['/forecast'], ['/hourly']]);
  const readings = renderer.container.queryAll((n: { type: string; props: { role?: string; style?: unknown } }) =>
    n.type === 'T' && n.props.role?.startsWith('rowValue') && !n.props.style);
  expect(readings).toHaveLength(3);
  await act(async () => renderer.unmount());
});

test.each([
  [[0.1, 0.3, 0.7], '11:00 降水概率最高'],
  [[0.1, 0.7], '部分时段暂无预报'],
  [[0.7, 0.7, 0.1], '接下来三小时'],
  [[undefined, 0.7, 0.1], '接下来三小时'],
] as const)('出行卡仅指出有完整数据的单一降水峰值 %j', async (pops, title) => {
  const renderer = createRoot();
  const updated = { ...data, hours: data.hours.slice(0, pops.length).map((h, i) => ({ ...h, at: new Date(+now + (i + 1) * 3600000).toISOString(), pop: pops[i] })) };
  const visibility = createRadarVisibility();
  const rain = { dry: true, title: '无雨', hint: '', minutes: 0, rates: [] };
  mockReduced = true;
  await act(async () => renderer.render(<WeatherPager visibility={visibility} data={updated} now={now} hour12={false} rain={rain}>{null}</WeatherPager>));
  const wrapper = renderer.container.queryAll((n: { type: string }) => n.type === 'View')[0];
  await act(async () => wrapper.props.onLayout({ nativeEvent: { layout: { width: 300 } } }));
  expect(renderer.container.queryAll((n: { props: { children?: unknown } }) => n.props.children === title).length).toBeGreaterThan(0);
  await act(async () => renderer.unmount());
});

test('气温曲线随手指移动选中对应点，手势被接管后恢复当前标记', async () => {
  const renderer = createRoot();
  await act(async () => renderer.render(<TodayCurve hours={data.hours} values={[1, 3, 2]} nowIndex={0}
    timezone={data.place.tz} hour12={false} fontScale={1} width={240} height={80} accessibilityLabel="气温" />));
  const node = (type: string) => renderer.container.queryAll((n: { type: string }) => n.type === type)[0].props;
  await act(async () => node('View').onResponderGrant({ nativeEvent: { locationX: 120 } }));
  expect(node('Curve').selectedIndex).toBe(1);
  await act(async () => node('View').onResponderMove({ nativeEvent: { locationX: 240 } }));
  expect(node('Curve').selectedIndex).toBe(2);
  await act(async () => node('View').onResponderTerminate());
  expect(node('Curve').selectedIndex).toBeUndefined();
  await act(async () => renderer.unmount());
});
