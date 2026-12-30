import * as Notifications from 'expo-notifications';
import type { Place } from '@day24/contract';
import { upcomingSunrises } from '@/lib/sunriseReminders';

const CHANNEL_ID = 'sunrise';
const ID_PREFIX = 'day24.sunrise.';
const REMINDER_COUNT = 14;

export type SunriseReminderResult = {
  status: 'enabled' | 'disabled' | 'permission-denied' | 'unavailable';
  next?: Date;
};

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const kind = notification.request.content.data?.kind;
    return {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: kind === 'alert' || kind === 'alert_upgrade',
      shouldSetBadge: false,
    };
  },
});

const permitted = (permissions: Notifications.NotificationPermissionsStatus) =>
  permissions.granted || permissions.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

async function prepareChannel(): Promise<void> {
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: '日出提醒',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: null,
    enableVibrate: false,
    showBadge: false,
  });
}

async function notificationPermission(request: boolean): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (permitted(current)) return true;
  if (!request || !current.canAskAgain) return false;
  return permitted(await Notifications.requestPermissionsAsync());
}

async function cancelExisting(): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((item) => item.identifier.startsWith(ID_PREFIX)).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
}

async function updateReminder(enabled: boolean, place: Place, requestPermission: boolean): Promise<SunriseReminderResult> {
  if (!enabled) {
    await cancelExisting();
    return { status: 'disabled' };
  }

  await prepareChannel();
  if (!await notificationPermission(requestPermission)) {
    await cancelExisting();
    return { status: 'permission-denied' };
  }
  const dates = upcomingSunrises(new Date(), place, REMINDER_COUNT);
  await cancelExisting();
  if (!dates.length) return { status: 'unavailable' };

  try {
    for (const date of dates) {
      await Notifications.scheduleNotificationAsync({
        identifier: `${ID_PREFIX}${place.id}.${date.toISOString()}`,
        content: {
          title: `早安 · ${place.name}`,
          body: `天亮了，${place.name}的日出到了。点开看看今天的日照。`,
          data: { kind: 'sunrise', url: 'day24://sun' },
          sound: false,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID, delivery: 'bestEffort' },
      });
    }
  } catch (error) {
    await cancelExisting();
    throw error;
  }
  return { status: 'enabled', next: dates[0] };
}

let pending = Promise.resolve();

export function syncSunriseReminder(enabled: boolean, place: Place, requestPermission = false): Promise<SunriseReminderResult> {
  const result = pending.then(() => updateReminder(enabled, place, requestPermission));
  pending = result.then(() => undefined, () => undefined);
  return result;
}
