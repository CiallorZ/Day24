/// <reference types="jest" />
import { act } from 'react';
import { Share } from 'react-native';
import ForecastPage from '../../../app/forecast';
import { WeekScreen } from './WeekScreen';
import { SunScreen } from '../sun/SunScreen';

const mockScreen = jest.fn();
jest.mock('@/data/queries', () => ({ useScreen: (days?: number) => mockScreen(days) }));
jest.mock('@/data/store', () => ({ useSettings: (select: Function) => select({ place: { name: '测试城市' } }) }));
jest.mock('@/data/sunriseNotifications', () => ({ syncSunriseReminder: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/design/adaptive', () => ({ useAdaptiveLayout: () => ({ contentWidth: 320, readingWidth: 320, fontScale: 1.5, columns: 1 }) }));
jest.mock('@/design/theme', () => ({ useTheme: () => ({ c: {} }) }));
jest.mock('@/lib/now', () => ({ useNow: () => new Date('2026-12-28T10:55:00Z'), progressOfDay: () => 0.5 }));
jest.mock('@/design/icons', () => ({ Icon: 'Icon', weatherIcon: {} }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Gradient' }));
jest.mock('@/components/primitives', () => ({
  Figure: 'Figure', Panel: 'Panel', PanelHead: 'PanelHead', Row: 'Row', Stamps: 'Stamps', T: 'T',
}));
jest.mock('@/components/chrome', () => ({ Toolbar: 'Toolbar', PrimaryButton: 'PrimaryButton', toolbarContentTop: () => 0 }));
jest.mock('@/components/Immersive', () => ({ GlassActionBar: 'Bar', StatusBarVeil: 'Veil' }));
jest.mock('@/components/charts', () => ({ SunArc: 'SunArc' }));
jest.mock('@/components/Atmosphere', () => ({ Atmosphere: 'Atmosphere' }));
jest.mock('@/components/TabHeading', () => ({ TabHeading: 'TabHeading' }));
jest.mock('@/components/WeatherToolbar', () => ({ WeatherToolbar: 'WeatherToolbar' }));
jest.mock('@/components/WeatherDataState', () => ({ WeatherDataState: 'WeatherDataState' }));
jest.mock('@/components/SourceAttribution', () => ({ SourceAttribution: 'SourceAttribution' }));
jest.mock('@/features/today/ForecastCards', () => ({ MoreForecastButton: 'MoreForecastButton' }));
jest.mock('@/features/today/Skeleton', () => ({}));

const { createRoot } = jest.requireActual('test-renderer');
const data = {
  place: { name: '测试城市', lat: 30, lon: 0, tz: 'UTC' }, updatedAt: '2026-12-28T10:00:00Z', current: {},
  days: ['2026-12-28', '2026-12-29'].map(date => ({ date, min: 0, max: 10, text: '晴', pop: 0, uvIndexMax: 0 })),
  sun: { polar: 'none', sunrise: '06:00', sunset: '18:00', solarNoon: '12:00', dayLengthMinutes: 720,
    goldenHour: '17:10', blueHour: '18:20' },
};
const nodes = (root: ReturnType<typeof createRoot>, type: string) =>
  root.container.queryAll((item: { type: string }) => item.type === type);

test('七日入口进入独立十四日预报后只保留返回，渐变仅突出今天', async () => {
  mockScreen.mockReturnValue({ data });
  const root = createRoot();
  await act(async () => root.render(<WeekScreen />));
  expect(mockScreen).toHaveBeenLastCalledWith(7);
  expect(nodes(root, 'MoreForecastButton')).toHaveLength(1);
  await act(async () => root.render(<ForecastPage />));
  expect(mockScreen).toHaveBeenLastCalledWith(14);
  expect(nodes(root, 'MoreForecastButton')).toHaveLength(0);
  expect(nodes(root, 'Toolbar')[0].props.back).toEqual(expect.any(Function));
  expect(nodes(root, 'Gradient')).toHaveLength(1);
  expect(nodes(root, 'PanelHead')[1].props.title).toBe('每日最高紫外线指数');
  await act(async () => root.unmount());
});

test('窄屏显示两位分钟，极夜保留可用暮光和分享，不把正午占位当成日出', async () => {
  const root = createRoot();
  mockScreen.mockReturnValue({ data });
  await act(async () => root.render(<SunScreen />));
  expect(nodes(root, 'Figure')[0].props).toMatchObject({ size: 'panel', pairs: [{ n: '7' }, { n: '05' }] });
  expect(nodes(root, 'Row')[0].props.value).toBe('17:10');
  const sun = { ...data.sun, polar: 'polarNight', sunrise: '12:00', sunset: '12:00', goldenHour: '12:00', dayLengthMinutes: 0 };
  mockScreen.mockReturnValue({ data: { ...data, sun } });
  await act(async () => root.render(<SunScreen />));
  expect(nodes(root, 'SunArc')).toHaveLength(0);
  expect(nodes(root, 'Row')).toHaveLength(1);
  expect(nodes(root, 'Row')[0].props.value).toBe('18:20');
  expect(nodes(root, 'PrimaryButton')[0].props.disabled).toBe(true);
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'dismissedAction', activityType: undefined });
  nodes(root, 'Toolbar')[0].props.actions[0].onPress();
  expect(share).toHaveBeenCalledWith({ message: '测试城市 · 极夜 · 昼长 0h 00m' });
  share.mockRestore();
  await act(async () => root.unmount());
});
