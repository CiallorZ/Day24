/// <reference types="jest" />
import { act } from 'react';
import { Alert, Share } from 'react-native';
import ForecastPage from '../../../app/forecast';
import { WeekScreen } from './WeekScreen';
import { SunScreen } from '../sun/SunScreen';

const mockScreen = jest.fn();
const mockSync = jest.fn();
const mockSettings = { place: { name: '测试城市' }, sunriseReminderEnabled: false, setSunriseReminderEnabled: jest.fn() };
jest.mock('@/data/queries', () => ({ useScreen: (days?: number) => mockScreen(days) }));
jest.mock('@/data/store', () => ({ useSettings: (select: Function) => select(mockSettings) }));
jest.mock('@/data/sunriseNotifications', () => ({ syncSunriseReminder: (...args: unknown[]) => mockSync(...args) }));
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

afterEach(() => {
  mockSettings.sunriseReminderEnabled = false;
  jest.restoreAllMocks();
});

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
  const subtitle = () => nodes(root, 'T').find((node: { props: { role: string } }) => node.props.role === 'note').props.children.join('');
  expect(subtitle()).toBe('测试城市 · 12/28 – 12/29');
  mockScreen.mockReturnValue({ data, fromSnapshot: true });
  await act(async () => root.render(<ForecastPage />));
  expect(subtitle()).toBe('测试城市 · 12/28 – 12/29 · 14 日预报暂不可用');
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

test('日出提醒开启期间禁用按钮，开启后只说明地点，不承诺固定次数', async () => {
  const root = createRoot();
  mockScreen.mockReturnValue({ data });
  let finish!: (result: { status: string }) => void;
  mockSync.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await act(async () => root.render(<SunScreen />));
  const button = () => nodes(root, 'PrimaryButton')[0].props;
  await act(async () => button().onPress());
  expect(mockSync).toHaveBeenCalledWith(true, mockSettings.place, true);
  expect(button()).toMatchObject({ disabled: true, label: '正在开启…', accessibilityState: { busy: true } });
  await act(async () => finish({ status: 'enabled' }));
  expect(mockSettings.setSunriseReminderEnabled).toHaveBeenCalledWith(true);
  mockSettings.sunriseReminderEnabled = true;
  await act(async () => root.render(<SunScreen />));
  expect(button()).toMatchObject({ disabled: false, label: '关闭日出提醒', accessibilityState: { checked: true, busy: false } });
  expect(nodes(root, 'T').at(-1).props.children).toBe('已开启，按测试城市的日出时间提醒。');
  await act(async () => root.unmount());
});

test('取消分享不报错，系统分享失败保留错误并提示重试', async () => {
  const root = createRoot();
  mockScreen.mockReturnValue({ data });
  const error = new Error('分享组件不可用');
  jest.spyOn(Share, 'share').mockResolvedValueOnce({ action: 'dismissedAction', activityType: undefined }).mockRejectedValueOnce(error);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  await act(async () => root.render(<SunScreen />));
  const share = nodes(root, 'Toolbar')[0].props.actions[0].onPress;
  await act(async () => share());
  expect(alert).not.toHaveBeenCalled();
  await act(async () => share());
  expect(alert).toHaveBeenCalledWith('分享失败', '请稍后重试。');
  expect(warn).toHaveBeenCalledWith('分享日照信息失败', error);
  await act(async () => root.unmount());
});
