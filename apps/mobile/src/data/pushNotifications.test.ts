import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { NativeModules, Platform } from 'react-native';
import { KEYS, kv } from './storage';
import {
  getPushStatusSnapshot,
  notificationDeepLink,
  remotePushConfigured,
  syncRemotePush,
} from './pushNotifications';

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  AndroidImportance: { DEFAULT: 5, HIGH: 6 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    easConfig: { projectId: 'project-test' },
    expoConfig: { extra: {} },
  },
}));

jest.mock('./storage', () => ({
  KEYS: { pushToken: 'day24.push.token.v1', miPushRegistered: 'day24.push.mipush-registered.v1' },
  kv: {
    getItem: jest.fn(),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

const mockedNotifications = Notifications as jest.Mocked<typeof Notifications>;
const mockedKv = kv as unknown as {
  getItem: jest.Mock<Promise<string | null>, [string]>;
  setItem: jest.Mock<Promise<void>, [string, string]>;
  removeItem: jest.Mock<Promise<void>, [string]>;
};
const mockedConstants = Constants as unknown as {
  easConfig: { projectId?: string } | null;
  expoConfig: { extra?: { eas?: { projectId?: string } } } | null;
};
const platform = Platform as unknown as { OS: string };
const originalPlatform = platform.OS;
const originalFetch = globalThis.fetch;

const place = { id: 'beijing', name: '北京', admin: '北京市', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' };
const testToken = 'ExponentPushToken[testtoken1234567890]';

const granted = { granted: true, canAskAgain: true, status: 'granted', expires: 'never' } as unknown as Notifications.NotificationPermissionsStatus;
const undetermined = { granted: false, canAskAgain: true, status: 'undetermined', expires: 'never' } as unknown as Notifications.NotificationPermissionsStatus;
const denied = { granted: false, canAskAgain: false, status: 'denied', expires: 'never' } as unknown as Notifications.NotificationPermissionsStatus;

function response(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, json: async () => body } as Response;
}

function sentBody(call: unknown[]): Record<string, unknown> {
  return JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>;
}

let store: Map<string, string>;
let fetchMock: jest.Mock;

beforeEach(async () => {
  jest.clearAllMocks();
  store = new Map();
  mockedKv.getItem.mockImplementation(async (key) => store.get(key) ?? null);
  mockedKv.setItem.mockImplementation(async (key, value) => { store.set(key, value); });
  mockedKv.removeItem.mockImplementation(async (key) => { store.delete(key); });
  mockedConstants.easConfig = { projectId: 'project-test' };
  mockedConstants.expoConfig = { extra: {} };
  delete process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  platform.OS = 'ios';
  mockedNotifications.getPermissionsAsync.mockResolvedValue(granted);
  mockedNotifications.requestPermissionsAsync.mockResolvedValue(granted);
  mockedNotifications.getExpoPushTokenAsync.mockResolvedValue({ type: 'expo', data: testToken });

  fetchMock = jest.fn().mockResolvedValue(response({ ok: true, subscribed: false }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  await syncRemotePush({ rain: false, alerts: false }, place, false);
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(response({ ok: true, subscribed: true }));
});

afterAll(() => {
  platform.OS = originalPlatform;
  globalThis.fetch = originalFetch;
});

test('进入提醒设置只检查通道配置，不触发系统权限和推送注册', async () => {
  expect(await remotePushConfigured()).toBe(true);
  mockedConstants.easConfig = null;
  expect(await remotePushConfigured()).toBe(false);
  expect(mockedNotifications.getPermissionsAsync).not.toHaveBeenCalled();
  expect(mockedNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockedNotifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  expect(mockedNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
});

test('缺少 Expo 项目 ID 时明确不可用，不申请权限也不请求令牌', async () => {
  mockedConstants.easConfig = null;
  mockedConstants.expoConfig = { extra: {} };
  mockedNotifications.getPermissionsAsync.mockResolvedValue(undetermined);
  const result = await syncRemotePush({ rain: true, alerts: false }, place, true, { forceTokenRefresh: true });
  expect(result).toEqual({ status: 'unavailable', reason: 'missing-project-id' });
  expect(mockedNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockedNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(getPushStatusSnapshot()).toEqual(result);
});

test('启动同步不主动申请权限，权限未授予时返回拒绝状态', async () => {
  mockedNotifications.getPermissionsAsync.mockResolvedValue(undetermined);
  const result = await syncRemotePush({ rain: true, alerts: false }, place, false);
  expect(result).toEqual({ status: 'permission-denied' });
  expect(mockedNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockedNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('启动同步在权限已授予时登记订阅，不重复弹权限', async () => {
  const result = await syncRemotePush({ rain: true, alerts: false }, place, false);
  expect(result).toEqual({ status: 'enabled' });
  expect(mockedNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockedNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'project-test' });
  expect(sentBody(fetchMock.mock.calls[0]!)).toMatchObject({ preferences: { rain: true, alerts: false } });
});

test('缺少 easConfig 时从 expoConfig.extra.eas.projectId 读取项目 ID', async () => {
  mockedConstants.easConfig = null;
  mockedConstants.expoConfig = { extra: { eas: { projectId: 'extra-project' } } };
  const result = await syncRemotePush({ rain: true, alerts: false }, place, true, { forceTokenRefresh: true });
  expect(result).toEqual({ status: 'enabled' });
  expect(mockedNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'extra-project' });
});

test('用户主动开启时申请权限，拒绝后不登记远程订阅', async () => {
  mockedNotifications.getPermissionsAsync.mockResolvedValue(undetermined);
  mockedNotifications.requestPermissionsAsync.mockResolvedValue(denied);
  const result = await syncRemotePush({ rain: true, alerts: true }, place, true, { forceTokenRefresh: true });
  expect(result).toEqual({ status: 'permission-denied' });
  expect(mockedNotifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(mockedNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

test('Android 开启推送时创建双通知渠道并登记订阅', async () => {
  platform.OS = 'android';
  const result = await syncRemotePush({ rain: true, alerts: true }, place, true, { forceTokenRefresh: true });
  expect(result).toEqual({ status: 'enabled' });
  expect(mockedNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
  expect(mockedNotifications.setNotificationChannelAsync).toHaveBeenCalledTimes(2);
  expect(mockedNotifications.setNotificationChannelAsync).toHaveBeenNthCalledWith(1, 'day24_rain', expect.objectContaining({
    name: '降雨提醒',
    importance: 5,
    sound: null,
  }));
  expect(mockedNotifications.setNotificationChannelAsync).toHaveBeenNthCalledWith(2, 'day24_alerts', expect.objectContaining({
    name: '天气预警',
    importance: 6,
  }));
  expect((mockedNotifications.setNotificationChannelAsync.mock.calls[1]?.[1] as { sound?: unknown }).sound).toBeUndefined();
  expect(mockedNotifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'project-test' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  expect(url).toBe('https://day24-bff.io2oul.workers.dev/v1/push/subscribe');
  expect(init.method).toBe('POST');
  expect(sentBody(fetchMock.mock.calls[0]!)).toEqual({
    token: testToken,
    platform: 'android',
    place,
    preferences: { rain: true, alerts: true },
  });
  expect(store.get(KEYS.pushToken)).toBe(testToken);
  expect(getPushStatusSnapshot()).toEqual({ status: 'enabled' });
});

test('定位坐标覆盖同城收藏后，推送登记携带最新坐标与稳定收藏 ID', async () => {
  const locatedFoshan = {
    id: 'om-foshan',
    name: '佛山市',
    admin: '广东省',
    lat: 23.02,
    lon: 113.12,
    tz: 'Asia/Shanghai',
  };
  const result = await syncRemotePush({ rain: true, alerts: true }, locatedFoshan, true, { forceTokenRefresh: true });

  expect(result).toEqual({ status: 'enabled' });
  expect(sentBody(fetchMock.mock.calls[0]!).place).toEqual(locatedFoshan);
});

test('取新令牌失败时回退已保存令牌继续同步', async () => {
  const storedToken = 'ExponentPushToken[storedtoken1234567890]';
  store.set(KEYS.pushToken, storedToken);
  mockedNotifications.getExpoPushTokenAsync.mockRejectedValue(new Error('offline'));
  const result = await syncRemotePush({ rain: true, alerts: false }, place, true, { forceTokenRefresh: true });
  expect(result).toEqual({ status: 'enabled' });
  expect(sentBody(fetchMock.mock.calls[0]!)).toMatchObject({ token: storedToken });
});

test('Android 缺少 FCM 配置时明确不可用，不使用旧令牌伪装成功', async () => {
  store.set(KEYS.pushToken, testToken);
  mockedNotifications.getExpoPushTokenAsync.mockRejectedValue(
    new Error('Unable to get Firebase Messaging instance. Did you configure `googleServicesFile` path in app config?'),
  );
  const result = await syncRemotePush({ rain: true, alerts: false }, place, true, { forceTokenRefresh: true });
  expect(result).toEqual({ status: 'unavailable', reason: 'missing-firebase-config' });
  expect(fetchMock).not.toHaveBeenCalled();
});

test('关闭推送时退订并清理本地令牌，退订失败则保留令牌等待重试', async () => {
  store.set(KEYS.pushToken, testToken);
  fetchMock.mockResolvedValueOnce(response({ ok: true, subscribed: false }));
  const disabled = await syncRemotePush({ rain: false, alerts: false }, place, false);
  expect(disabled).toEqual({ status: 'disabled' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect((fetchMock.mock.calls[0] as [string])[0]).toBe('https://day24-bff.io2oul.workers.dev/v1/push/unsubscribe');
  expect(sentBody(fetchMock.mock.calls[0]!)).toEqual({ token: testToken });
  expect(store.has(KEYS.pushToken)).toBe(false);
  expect(getPushStatusSnapshot()).toEqual({ status: 'disabled' });

  store.set(KEYS.pushToken, testToken);
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  const failed = await syncRemotePush({ rain: false, alerts: false }, place, false);
  expect(failed).toEqual({ status: 'error', reason: 'unsubscribe-failed' });
  expect(store.get(KEYS.pushToken)).toBe(testToken);
});

test('令牌格式异常时返回不可用，不向 BFF 登记无效令牌', async () => {
  mockedNotifications.getExpoPushTokenAsync.mockResolvedValue({ type: 'expo', data: 'invalid-token' });
  const result = await syncRemotePush({ rain: true, alerts: false }, place, true, { forceTokenRefresh: true });
  expect(result).toEqual({ status: 'unavailable', reason: 'token-failed' });
  expect(fetchMock).not.toHaveBeenCalled();
});

test('通知深链只允许日出、逐时和预警详情落点', () => {
  expect(notificationDeepLink({ url: 'day24://sun' })).toBe('day24://sun');
  expect(notificationDeepLink({ url: 'day24://hourly' })).toBe('day24://hourly');
  expect(notificationDeepLink({ url: 'day24://alert/caiyun-1' })).toBe('day24://alert/caiyun-1');
  expect(notificationDeepLink({ url: 'day24://alert/a%2Fb' })).toBe('day24://alert/a%2Fb');
  expect(notificationDeepLink({ url: 'day24://alert/..' })).toBeNull();
  expect(notificationDeepLink({ url: 'day24://settings' })).toBeNull();
  expect(notificationDeepLink({ url: 'https://example.com' })).toBeNull();
  expect(notificationDeepLink(null)).toBeNull();
});

test('小米推送只在用户授权后登记 RegID，渠道不混用', async () => {
  platform.OS = 'android';
  const register = jest.fn().mockResolvedValue('mi-test-regid-1234567890');
  NativeModules.Day24MiPush = { available: jest.fn().mockResolvedValue(true), register };
  try {
    expect(await remotePushConfigured()).toBe(true);
    mockedNotifications.getPermissionsAsync.mockResolvedValue(undetermined);
    await expect(syncRemotePush({ rain: true, alerts: false }, place)).resolves.toEqual({ status: 'permission-denied' });
    expect(register).not.toHaveBeenCalled();
    expect(mockedNotifications.requestPermissionsAsync).not.toHaveBeenCalled();
    await expect(syncRemotePush({ rain: true, alerts: false }, place, true)).resolves.toEqual({ status: 'enabled' });
    expect(register).toHaveBeenCalledTimes(1);
    expect(sentBody(fetchMock.mock.calls[0])).toMatchObject({ channel: 'mipush', token: 'mi-test-regid-1234567890' });
    expect(mockedNotifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  } finally {
    delete NativeModules.Day24MiPush;
  }
});
