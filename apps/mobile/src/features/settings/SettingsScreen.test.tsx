/// <reference types="jest" />
import { act } from 'react';
import { Platform } from 'react-native';
import { useSettings } from '@/data/store';
import { getPushStatusSnapshot, remotePushConfigured, syncRemotePush } from '@/data/pushNotifications';
import { locateCurrentPlace, readLocationAccess, watchLocationAccess } from '@/data/location';
import { SettingsScreen } from './SettingsScreen';
import PermissionPage from '../../../app/permission';

jest.mock('@/data/storage', () => ({
  KEYS: { settings: 'settings' }, kv: { getItem: async () => null, setItem: async () => undefined },
}));
jest.mock('@/data/providers', () => ({ provider: { id: 'bff' } }));
jest.mock('@/data/location', () => ({
  LocationFixError: class extends Error {},
  watchLocationAccess: jest.fn(), readLocationAccess: jest.fn(), locateCurrentPlace: jest.fn(),
}));
jest.mock('@/data/pushNotifications', () => ({
  subscribePushStatus: () => () => {}, getPushStatusSnapshot: jest.fn(),
  remotePushConfigured: jest.fn(), syncRemotePush: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }) }));
const mockRouter = { back: jest.fn(), dismissTo: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('@/design/adaptive', () => ({ useAdaptiveLayout: () => ({ columns: 1, contentWidth: 360, readingWidth: 360 }) }));
jest.mock('@/design/icons', () => ({ Icon: 'Icon' }));
jest.mock('@/components/Atmosphere', () => ({ Atmosphere: 'Atmosphere' }));
jest.mock('@/components/Immersive', () => ({ StatusBarVeil: 'Top', BottomSafeVeil: 'Bottom', GlassActionBar: 'Actions' }));
jest.mock('@/components/chrome', () => ({ Sheet: 'Sheet', Toolbar: 'Toolbar', PrimaryButton: 'PrimaryButton' }));
jest.mock('@/components/primitives', () => ({
  Panel: 'Panel', Row: 'Row', SectionLabel: 'SectionLabel', Segmented: 'Segmented', T: 'T', TextButton: 'TextButton',
}));
jest.mock('@/components/liquidGlass', () => ({ LiquidGlassSwitch: 'Switch' }));

const { createRoot } = jest.requireActual('test-renderer');
type Node = { type: string; props: Record<string, any> };
let root: ReturnType<typeof createRoot>;
const nodes = (type: string) => root.container.queryAll((node: Node) => node.type === type);
const row = (title: string) => nodes('Row').find((node: Node) => node.props.title === title)?.props;

beforeEach(() => {
  jest.clearAllMocks();
  useSettings.setState(useSettings.getInitialState());
  jest.mocked(remotePushConfigured).mockResolvedValue(false);
  jest.mocked(getPushStatusSnapshot).mockReturnValue({ status: 'idle' });
  jest.mocked(watchLocationAccess).mockImplementation(change => { change('ready'); return () => {}; });
  root = createRoot();
});
afterEach(async () => {
  await act(async () => root.unmount());
  jest.restoreAllMocks();
});

test('显示偏好按需打开同一弹层，选择后更新摘要并收起，取消不修改', async () => {
  await act(async () => root.render(<SettingsScreen />));
  expect(nodes('Segmented')).toHaveLength(0);
  expect(row('天气动效预览')).toBeUndefined();
  for (const [title, key, label] of [
    ['外观', 'dark', '深色'], ['单位', 'imperial', '℉ · mph'],
    ['空气质量标准', 'us', '美国 AQI'], ['时间格式', '12', '12 小时制'],
  ] as const) {
    await act(async () => row(title).onPress());
    expect(nodes('Sheet')[0].props).toMatchObject({ title, visible: true });
    expect(nodes('Segmented')[0].props.items).toContainEqual({ key, label });
    await act(async () => nodes('Segmented')[0].props.onChange(key));
    expect(row(title).value).toBe(label);
    expect(nodes('Sheet')[0].props.visible).toBe(false);
  }
  await act(async () => row('外观').onPress());
  await act(async () => nodes('Sheet')[0].props.onClose());
  expect(useSettings.getState()).toMatchObject({ appearance: 'dark', units: 'imperial', aqiScale: 'us', hour12: true });
});

test.each([
  ['android', 'precise', '精确位置'],
  ['android', 'ready', '大致位置'],
  ['ios', 'ready', '自动定位'],
  ['android', 'services', '系统定位已关闭'],
  ['android', 'settings', '位置未授权'],
] as const)('%s 授权为 %s 时显示%s，关闭自动定位后只显示手选', async (os, access, label) => {
  jest.replaceProperty(Platform, 'OS', os);
  const stop = jest.fn();
  jest.mocked(watchLocationAccess).mockImplementation(change => { change(access); return stop; });
  useSettings.setState({ locationOptIn: true, place: { id: 'sg', name: '新加坡', lat: 1.35, lon: 103.82, tz: 'Asia/Singapore' } });
  await act(async () => root.render(<SettingsScreen />));
  expect(row('天气位置').sub).toBe(label + ' · 新加坡');
  await act(async () => useSettings.getState().setLocationOptIn(false));
  expect(row('天气位置').sub).toBe('手动选择 · 新加坡');
  expect(stop).toHaveBeenCalledTimes(1);
  expect(locateCurrentPlace).not.toHaveBeenCalled();
});

test('手选时不查定位，重复选择当前外观不写入设置或重绘提醒', async () => {
  await act(async () => root.render(<SettingsScreen />));
  expect(watchLocationAccess).not.toHaveBeenCalled();
  const reminder = row('日出提醒').onPress;
  const changed = jest.fn();
  const unsubscribe = useSettings.subscribe(changed);
  try {
    await act(async () => row('外观').onPress());
    await act(async () => nodes('Segmented')[0].props.onChange('system'));
    expect(nodes('Sheet')[0].props.visible).toBe(false);
    expect(changed).not.toHaveBeenCalled();
    expect(row('日出提醒').onPress).toBe(reminder);
  } finally {
    unsubscribe();
  }
});

test('无推送通道时仅保留日出提醒和已开启偏好的退订操作', async () => {
  useSettings.setState({ pushRainEnabled: true });
  await act(async () => root.render(<SettingsScreen />));
  expect(row('日出提醒').onPress).toBeDefined();
  expect(nodes('Switch')).toHaveLength(1);
  expect(nodes('Switch')[0].props.accessibilityLabel).toBe('降雨提醒');
  await act(async () => nodes('Switch')[0].props.onValueChange(false));
  expect(syncRemotePush).toHaveBeenCalledWith({ rain: false, alerts: false }, expect.anything(), false);
  expect(nodes('Switch')).toHaveLength(0);
});

test('已知缺少 Firebase 配置时不引导授权', async () => {
  jest.mocked(remotePushConfigured).mockResolvedValue(true);
  jest.mocked(getPushStatusSnapshot).mockReturnValue({ status: 'unavailable', reason: 'missing-firebase-config' });
  await act(async () => root.render(<SettingsScreen />));
  expect(nodes('Switch')).toHaveLength(0);
  expect(syncRemotePush).not.toHaveBeenCalled();
});

test('通道可用时经同步成功再开启提醒', async () => {
  jest.mocked(remotePushConfigured).mockResolvedValue(true);
  jest.mocked(syncRemotePush).mockResolvedValue({ status: 'enabled' });
  await act(async () => root.render(<SettingsScreen />));
  expect(nodes('Switch')).toHaveLength(2);
  await act(async () => nodes('Switch')[1].props.onValueChange(true));
  expect(useSettings.getState().pushAlertsEnabled).toBe(true);
});

test.each(['android', 'ios'] as const)('%s 定位服务关闭时保留手选，只有 Android 提供定位设置入口', async os => {
  jest.replaceProperty(Platform, 'OS', os);
  jest.mocked(watchLocationAccess).mockImplementation(change => { change('services'); return () => {}; });
  await act(async () => root.render(<PermissionPage />));
  if (os === 'android') expect(nodes('PrimaryButton')[0].props.label).toBe('打开定位设置');
  else expect(nodes('PrimaryButton')).toHaveLength(0);
  await act(async () => nodes('TextButton')[0].props.onPress());
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/cities');
  expect(locateCurrentPlace).not.toHaveBeenCalled();
});

test('关闭自动定位保留当前城市，不申请新权限', async () => {
  const place = { id: 'sg', name: '新加坡', lat: 1.35, lon: 103.82, tz: 'Asia/Singapore' };
  useSettings.setState({ locationOptIn: true, place });
  await act(async () => root.render(<PermissionPage />));
  expect(nodes('PrimaryButton')[0].props.label).toBe('更新当前位置');
  const stop = nodes('TextButton').find((node: Node) => node.props.label === '停止自动定位，保留当前城市');
  await act(async () => stop.props.onPress());
  expect(useSettings.getState()).toMatchObject({ locationOptIn: false, place });
  expect(locateCurrentPlace).not.toHaveBeenCalled();
});

test('定位失败后复查授权，切换到应用设置入口并恢复按钮', async () => {
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.mocked(locateCurrentPlace).mockRejectedValueOnce(new Error('native failure'));
  jest.mocked(readLocationAccess).mockResolvedValueOnce('settings');
  await act(async () => root.render(<PermissionPage />));
  const press = nodes('PrimaryButton')[0].props.onPress;
  await act(async () => { press(); press(); });
  expect(locateCurrentPlace).toHaveBeenCalledTimes(1);
  expect(warn).toHaveBeenCalled();
  expect(nodes('PrimaryButton')[0].props).toMatchObject({ label: '打开应用设置', disabled: false });
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
});

test('远程提醒说明保留静默时段的红色预警例外', async () => {
  jest.mocked(remotePushConfigured).mockResolvedValue(true);
  jest.mocked(getPushStatusSnapshot).mockReturnValue({ status: 'enabled' });
  useSettings.setState({ pushAlertsEnabled: true });
  await act(async () => root.render(<SettingsScreen />));
  expect(nodes('T').some((node: Node) => String(node.props.children).includes('仅发送红色预警'))).toBe(true);
});
