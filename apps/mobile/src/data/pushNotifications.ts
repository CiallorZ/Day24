import { NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import {
  EXPO_PUSH_TOKEN_PATTERN,
  MIPUSH_REG_ID_PATTERN,
  PUSH_CHANNELS,
  PushSubscriptionResponse,
  ROUTES,
  UPA_CID_PATTERN,
  type Place,
} from '@day24/contract';
import { BFF_BASE_URL, BFF_CLIENT_KEY } from './bffConfig';
import { KEYS, kv } from './storage';

export type RemotePushPreferences = {
  rain: boolean;
  alerts: boolean;
};

export type PushStatusReason =
  | 'missing-project-id'
  | 'missing-firebase-config'
  | 'unsupported-platform'
  | 'token-failed'
  | 'network'
  | 'unsubscribe-failed';

export type PushSyncResult =
  | { status: 'enabled' }
  | { status: 'disabled' }
  | { status: 'permission-denied' }
  | { status: 'unavailable'; reason: Extract<PushStatusReason, 'missing-project-id' | 'missing-firebase-config' | 'unsupported-platform' | 'token-failed'> }
  | { status: 'error'; reason: Extract<PushStatusReason, 'network' | 'unsubscribe-failed'> };

export type PushStatusSnapshot = PushSyncResult | { status: 'idle' } | { status: 'syncing' };

const BFF_TIMEOUT_MS = 12_000;

let snapshot: PushStatusSnapshot = { status: 'idle' };
const listeners = new Set<() => void>();
let sessionToken: string | null = null;
let queue: Promise<void> = Promise.resolve();

function setSnapshot(next: PushStatusSnapshot): void {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

export function subscribePushStatus(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPushStatusSnapshot(): PushStatusSnapshot {
  return snapshot;
}

function permitted(permissions: Notifications.NotificationPermissionsStatus): boolean {
  return permissions.granted || permissions.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

async function notificationPermission(request: boolean): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (permitted(current)) return true;
  if (!request || !current.canAskAgain) return false;
  return permitted(await Notifications.requestPermissionsAsync());
}

function projectIdFromConfig(): string | undefined {
  const eas = Constants.easConfig as { projectId?: unknown } | null | undefined;
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: unknown } } | undefined;
  const value = eas?.projectId ?? extra?.eas?.projectId ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function currentPlatform(): 'ios' | 'android' | null {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return null;
}

async function prepareChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(PUSH_CHANNELS.rain, {
    name: '降雨提醒',
    description: '开始下雨前与雨快停时提醒',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: null,
    enableVibrate: false,
    showBadge: false,
  });
  await Notifications.setNotificationChannelAsync(PUSH_CHANNELS.alerts, {
    name: '天气预警',
    description: '气象部门发布或升级预警时提醒',
    importance: Notifications.AndroidImportance.HIGH,
    enableVibrate: false,
    showBadge: true,
  });
}

function validToken(value: unknown): value is string {
  return typeof value === 'string' && EXPO_PUSH_TOKEN_PATTERN.test(value);
}

function validUpaCid(value: unknown): value is string {
  return typeof value === 'string' && UPA_CID_PATTERN.test(value);
}

async function storedUpaCid(): Promise<string | null> {
  const fromEnv = process.env.EXPO_PUBLIC_UPA_CID?.trim();
  if (validUpaCid(fromEnv)) return fromEnv;
  const stored = await kv.getItem(KEYS.upaCid);
  return validUpaCid(stored) ? stored : null;
}

function missingFirebaseConfig(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /googleServicesFile|Firebase Messaging instance|Default FirebaseApp/i.test(message);
}

type TokenResolution =
  | { token: string; channel?: 'upa' }
  | { reason: 'missing-firebase-config' | 'token-failed' };

async function resolveToken(projectId: string, forceRefresh: boolean): Promise<TokenResolution> {
  if (!forceRefresh && validToken(sessionToken)) return { token: sessionToken };
  try {
    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!validToken(result.data)) return { reason: 'token-failed' };
    sessionToken = result.data;
    await kv.setItem(KEYS.pushToken, result.data).catch(() => undefined);
    return { token: result.data };
  } catch (error) {
    if (missingFirebaseConfig(error)) return { reason: 'missing-firebase-config' };
    const stored = await kv.getItem(KEYS.pushToken).catch(() => null);
    if (validToken(stored)) {
      sessionToken = stored;
      return { token: stored };
    }
    return { reason: 'token-failed' };
  }
}

async function postJson(path: string, body: unknown): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BFF_TIMEOUT_MS);
  try {
    const response = await fetch(`${BFF_BASE_URL}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(BFF_CLIENT_KEY ? { 'x-day24-client': BFF_CLIENT_KEY } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`bff push ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

// 先确认有可用推送通道，避免无配置的构建弹出系统授权框。
async function pushChannel() {
  const platform = currentPlatform();
  if (!platform) return { reason: 'unsupported-platform' } as const;
  if (platform === 'android' && await NativeModules.Day24MiPush?.available()) return { platform, miPush: true } as const;
  const cid = platform === 'android' ? await storedUpaCid() : null;
  if (cid) return { platform, cid } as const;
  const projectId = projectIdFromConfig();
  if (!projectId) return { reason: 'missing-project-id' } as const;
  return { platform, projectId } as const;
}

export async function remotePushConfigured() {
  return !('reason' in await pushChannel());
}

async function enableRemotePush(
  preferences: RemotePushPreferences,
  place: Place,
  requestPermission: boolean,
  forceTokenRefresh: boolean,
): Promise<PushSyncResult> {
  const config = await pushChannel();
  if (config.reason) return { status: 'unavailable', reason: config.reason };
  const { platform, cid } = config;
  if (!await notificationPermission(requestPermission)) return { status: 'permission-denied' };
  await prepareChannels();
  const previous = validSubscriptionToken(sessionToken)
    ? sessionToken
    : await kv.getItem(KEYS.pushToken).catch(() => null);

  let token: string;
  let channel: 'upa' | 'mipush' | undefined;
  if ('miPush' in config && config.miPush) {
    try {
      const id: unknown = await NativeModules.Day24MiPush.register();
      if (typeof id !== 'string' || !MIPUSH_REG_ID_PATTERN.test(id)) throw new Error('无效 RegID');
      token = id;
      channel = 'mipush';
    } catch (error) {
      console.warn('小米推送登记失败', error instanceof Error ? error.name : '未知错误');
      return { status: 'unavailable', reason: 'token-failed' };
    }
    sessionToken = token;
    await kv.setItem(KEYS.pushToken, token);
    await kv.setItem(KEYS.miPushRegistered, '1');
  } else if (cid !== undefined) {
    token = cid;
    channel = 'upa';
    sessionToken = cid;
    await kv.setItem(KEYS.pushToken, cid).catch(() => undefined);
    await kv.setItem(KEYS.upaCid, cid).catch(() => undefined);
  } else {
    if (!config.projectId) return { status: 'unavailable', reason: 'missing-project-id' };
    const resolved = await resolveToken(config.projectId, forceTokenRefresh);
    if ('reason' in resolved) return { status: 'unavailable', reason: resolved.reason };
    token = resolved.token;
  }

  if (previous && previous !== token) {
    await postJson(ROUTES.pushUnsubscribe, { token: previous }).catch(() => undefined);
  }

  try {
    const raw = await postJson(ROUTES.pushSubscribe, {
      token,
      ...(channel ? { channel } : {}),
      platform,
      place: {
        id: place.id,
        name: place.name,
        ...(place.admin ? { admin: place.admin } : {}),
        lat: place.lat,
        lon: place.lon,
        tz: place.tz,
      },
      preferences,
    });
    const parsed = PushSubscriptionResponse.parse(raw);
    if (!parsed.subscribed) throw new Error('subscription inactive');
    return { status: 'enabled' };
  } catch {
    return { status: 'error', reason: 'network' };
  }
}

function validSubscriptionToken(value: unknown): value is string {
  return validToken(value) || (typeof value === 'string' && MIPUSH_REG_ID_PATTERN.test(value));
}

async function disableRemotePush(): Promise<PushSyncResult> {
  if (Platform.OS === 'android' && await NativeModules.Day24MiPush?.available() && await kv.getItem(KEYS.miPushRegistered) === '1') {
    await NativeModules.Day24MiPush.unregister();
    await kv.removeItem(KEYS.miPushRegistered);
  }
  const stored = validSubscriptionToken(sessionToken)
    ? sessionToken
    : await kv.getItem(KEYS.pushToken).catch(() => null);
  if (!validSubscriptionToken(stored)) {
    sessionToken = null;
    return { status: 'disabled' };
  }
  try {
    const raw = await postJson(ROUTES.pushUnsubscribe, { token: stored });
    PushSubscriptionResponse.parse(raw);
    sessionToken = null;
    await kv.removeItem(KEYS.pushToken).catch(() => undefined);
    await kv.removeItem(KEYS.upaCid).catch(() => undefined);
    return { status: 'disabled' };
  } catch {
    return { status: 'error', reason: 'unsubscribe-failed' };
  }
}

export function syncRemotePush(
  preferences: RemotePushPreferences,
  place: Place,
  requestPermission = false,
  options: { forceTokenRefresh?: boolean } = {},
): Promise<PushSyncResult> {
  const result = queue.then(async (): Promise<PushSyncResult> => {
    setSnapshot({ status: 'syncing' });
    let outcome: PushSyncResult;
    try {
      outcome = !preferences.rain && !preferences.alerts
        ? await disableRemotePush()
        : await enableRemotePush(preferences, place, requestPermission, options.forceTokenRefresh ?? false);
    } catch {
      outcome = !preferences.rain && !preferences.alerts
        ? { status: 'error', reason: 'unsubscribe-failed' }
        : { status: 'error', reason: 'network' };
    }
    setSnapshot(outcome);
    return outcome;
  });
  queue = result.then(() => undefined, () => undefined);
  return result;
}

/** 只接受应用内已定义的三种通知落点，避免伪造推送撬动任意深链。 */
export function notificationDeepLink(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const url = (data as { url?: unknown }).url;
  if (url === 'day24://sun' || url === 'day24://hourly') return url;
  if (typeof url === 'string' && /^day24:\/\/alert\/[A-Za-z0-9._~!*'()%-]{1,200}$/.test(url)) {
    const id = url.slice('day24://alert/'.length);
    if (id !== '.' && id !== '..') return url;
  }
  return null;
}
