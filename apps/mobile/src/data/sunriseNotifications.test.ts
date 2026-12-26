import { syncSunriseReminder } from './sunriseNotifications';
import { upcomingSunrises } from '@/lib/sunriseReminders';
import * as Notifications from 'expo-notifications';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
  cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
  scheduleNotificationAsync: jest.fn().mockResolvedValue('scheduled'),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { PROVISIONAL: 4 },
  PermissionStatus: { GRANTED: 'granted', UNDETERMINED: 'undetermined' },
}));

jest.mock('@/lib/sunriseReminders', () => ({
  upcomingSunrises: jest.fn(),
}));

const place = { id: 'bj', name: '北京', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' };
const mocked = Notifications as jest.Mocked<typeof Notifications>;
const mockedSunrises = upcomingSunrises as jest.MockedFunction<typeof upcomingSunrises>;

describe('日出提醒系统调度', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocked.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true, status: Notifications.PermissionStatus.GRANTED, expires: 'never' });
    mocked.getAllScheduledNotificationsAsync.mockResolvedValue([]);
    mockedSunrises.mockReturnValue(Array.from({ length: 14 }, (_, index) => new Date(Date.now() + (index + 1) * 86400000)));
  });

  test('已授权时安排未来 14 次，不重复申请权限', async () => {
    const result = await syncSunriseReminder(true, place, true);
    expect(result.status).toBe('enabled');
    expect(mocked.scheduleNotificationAsync).toHaveBeenCalledTimes(14);
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(new Set(mocked.scheduleNotificationAsync.mock.calls.map(([request]) => request.identifier)).size).toBe(14);
  });

  test('启动同步不主动弹权限，拒绝时不创建通知', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true, status: Notifications.PermissionStatus.UNDETERMINED, expires: 'never' });
    const result = await syncSunriseReminder(true, place);
    expect(result.status).toBe('permission-denied');
    expect(mocked.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  test('用户开启时才申请权限，拒绝后返回未授权状态', async () => {
    mocked.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true, status: Notifications.PermissionStatus.UNDETERMINED, expires: 'never' });
    mocked.requestPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false, status: Notifications.PermissionStatus.DENIED, expires: 'never' });
    const result = await syncSunriseReminder(true, place, true);
    expect(result.status).toBe('permission-denied');
    expect(mocked.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  test('调度中途失败时清理本轮通知并抛出错误', async () => {
    mocked.scheduleNotificationAsync
      .mockResolvedValueOnce('first')
      .mockRejectedValueOnce(new Error('native scheduler unavailable'));
    mocked.getAllScheduledNotificationsAsync
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ identifier: 'day24.sunrise.bj.first' }] as never);
    await expect(syncSunriseReminder(true, place, true)).rejects.toThrow('native scheduler unavailable');
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith('day24.sunrise.bj.first');
  });

  test('关闭时只取消日出提醒，不影响其他通知', async () => {
    mocked.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'day24.sunrise.bj.one' },
      { identifier: 'other-notification' },
    ] as never);
    const result = await syncSunriseReminder(false, place);
    expect(result.status).toBe('disabled');
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith('day24.sunrise.bj.one');
  });

  test('新城市没有可安排的日出时清理旧城市通知', async () => {
    mockedSunrises.mockReturnValue([]);
    mocked.getAllScheduledNotificationsAsync.mockResolvedValue([
      { identifier: 'day24.sunrise.singapore.old' },
      { identifier: 'other-notification' },
    ] as never);
    const result = await syncSunriseReminder(true, place);
    expect(result.status).toBe('unavailable');
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
    expect(mocked.cancelScheduledNotificationAsync).toHaveBeenCalledWith('day24.sunrise.singapore.old');
    expect(mocked.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});
