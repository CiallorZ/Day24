import { requireNativeModule } from 'expo';
import * as Location from 'expo-location';
import { Location as NextLocation, RequestPermissionsAccuracyOption } from 'expo-location/next';
import { AppState, Platform } from 'react-native';
import { ROUTES, type Place } from '@day24/contract';
import { BFF_BASE_URL, BFF_CLIENT_KEY } from './bffConfig';

const LOCATION_MAX_AGE_MS = 60_000;
const LOCATION_TIMEOUT_MS = 6000;
// 已有坐标时不让地址反查或时区请求耗尽首次定位的八秒预算。
const METADATA_TIMEOUT_MS = 1500;

type PermissionResult = Pick<Location.LocationPermissionResponse, 'granted' | 'status' | 'canAskAgain' | 'android'>;
type AndroidFix = { latitude: number; longitude: number; accuracy?: number | null; ageMs: number };
type AndroidLocation = {
  hasAccess(): boolean;
  hasPreciseAccess(): boolean;
  readSources(): Promise<{ providers: string[]; cached: AndroidFix | null }>;
  current(source: string, timeoutMs: number, id: number): Promise<AndroidFix | null>;
  cancel(id: number): boolean;
};

function androidLocation() {
  return requireNativeModule<AndroidLocation>('Day24Location');
}

export function locationPermissionError(permission: PermissionResult): string | null {
  if (permission.granted) return null;
  return permission.canAskAgain
    ? '位置权限还没打开。你可以再允许一次，或者手动选择城市，天气一样能看。'
    : '位置权限尚未开启。去应用设置里打开，或者手动选择城市都可以。';
}

// 系统授权面板可能先返回结果，稍后才恢复应用前台生命周期。
// 只等待刚结束的授权流程，避免在后台发起定位。
async function awaitPermissionReturn() {
  if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') return;
  await new Promise<void>(resolve => {
    const finish = () => { clearTimeout(timer); listener.remove(); resolve(); };
    const listener = AppState.addEventListener('change', state => { if (state === 'active') finish(); });
    const timer = setTimeout(finish, 1500);
    if (AppState.currentState === 'active') finish();
  });
}

export async function foregroundPermission(requestPermission: boolean, stillActive = () => true): Promise<PermissionResult> {
  const permission = await Location.getForegroundPermissionsAsync();
  if (requestPermission && stillActive() && permission.canAskAgain && locationPermissionError(permission)) {
    // Android 在一次系统弹窗中提供精确与大致两种选择。已有大致授权时不再次弹窗。
    const result = await NextLocation.requestForegroundPermissions({
      accuracy: Platform.OS === 'android' ? RequestPermissionsAccuracyOption.FULL : RequestPermissionsAccuracyOption.REDUCED,
    });
    // Android 的授权回调合并了粗略和精确权限的可询问状态，重新单独读取粗略授权。
    if (Platform.OS !== 'android') return result;
    await awaitPermissionReturn();
    return Location.getForegroundPermissionsAsync();
  }
  return permission;
}

export type LocationAccess = 'precise' | 'ready' | 'request' | 'settings' | 'services' | 'restricted' | 'unknown';

function androidAccess(): LocationAccess {
  // 定位总开关、应用权限和系统对本次访问的限制彼此独立。
  if (!NextLocation.hasLocationServicesEnabled()) return 'services';
  return androidLocation().hasAccess() ? 'ready' : 'restricted';
}

export async function readLocationAccess(): Promise<LocationAccess> {
  const permission = await foregroundPermission(false);
  if (locationPermissionError(permission)) return permission.canAskAgain ? 'request' : 'settings';
  if (Platform.OS === 'android') {
    const access = androidAccess();
    return access === 'ready' && permission.android?.accuracy === 'fine' && androidLocation().hasPreciseAccess() ? 'precise' : access;
  }
  return await Location.hasServicesEnabledAsync() ? 'ready' : 'services';
}

export function watchLocationAccess(onChange: (access: LocationAccess) => void) {
  let revision = 0;
  const refresh = async () => {
    const id = ++revision;
    try {
      const access = await readLocationAccess();
      if (id === revision) onChange(access);
    } catch (error) {
      console.warn('读取定位授权状态失败', error instanceof Error ? error.name : '未知错误');
      if (id === revision) onChange('unknown');
    }
  };
  void refresh();
  const listener = AppState.addEventListener('change', state => {
    if (state === 'active') void refresh();
    else revision++;
  });
  return () => { revision++; listener.remove(); };
}

function ensureAndroidAccess(stillActive: () => boolean) {
  if (!stillActive() || AppState.currentState === 'background') throw new Error('定位已取消');
  const access = androidAccess();
  if (access === 'services') throw new Error('手机的定位服务已关闭，请打开后再试。');
  if (access === 'restricted') throw new Error('位置访问受限，请检查应用权限。');
}

function fresh(fix: AndroidFix | null, maxAgeMs: number): fix is AndroidFix {
  return !!fix && fix.ageMs >= 0 && fix.ageMs <= maxAgeMs
    && Math.abs(fix.latitude) <= 90 && Math.abs(fix.longitude) <= 180;
}

export class LocationFixError extends Error {}

let nextLocationId = 0;

export async function getAndroidPosition(maxAgeMs = LOCATION_MAX_AGE_MS, stillActive = () => true): Promise<{ latitude: number; longitude: number; accuracy?: number | null }> {
  ensureAndroidAccess(stillActive);
  const native = androidLocation();
  const { providers, cached } = await native.readSources().catch((error) => {
    console.warn('读取系统定位源失败', error instanceof Error ? error.name : '未知错误');
    ensureAndroidAccess(stillActive);
    throw new Error('无法读取手机定位源，请稍后重试或手动选择城市。');
  });
  ensureAndroidAccess(stillActive);
  if (fresh(cached, maxAgeMs)) return { latitude: cached.latitude, longitude: cached.longitude, accuracy: cached.accuracy };
  if (!providers.length) throw new LocationFixError('没有可用的定位源，请检查系统定位服务或手动选城。');

  // 系统融合定位在没有对应服务的设备上可能一直等待。各源共享整段时限，
  // 首个有效位置即结束，按请求编号取消其余源，不干扰其他前台请求。
  const pending = new Set<number>();
  let finished = false;
  try {
    return await new Promise<{ latitude: number; longitude: number; accuracy?: number | null }>((resolve, reject) => {
      for (const source of providers) {
        const id = ++nextLocationId;
        pending.add(id);
        void native.current(source, LOCATION_TIMEOUT_MS, id).catch(error => {
          if (!finished) console.warn('系统定位源请求失败', source, error instanceof Error ? error.name : '未知错误');
          return undefined;
        }).then(fix => {
          pending.delete(id);
          if (finished) return;
          ensureAndroidAccess(stillActive);
          if (fix && fresh(fix, maxAgeMs)) {
            finished = true;
            resolve({ latitude: fix.latitude, longitude: fix.longitude, accuracy: fix.accuracy });
            return;
          }
          if (fix !== undefined) console.warn('系统定位源未返回近期有效位置', source);
          if (!pending.size) reject(new LocationFixError('暂未获得新位置。可开启精确位置，或到开阔处重试。'));
        }).catch(error => { finished = true; reject(error); });
      }
    });
  } finally {
    finished = true;
    for (const id of pending) native.cancel(id);
  }
}

export async function locateCurrentPlace(requestPermission: boolean, maxAgeMs = LOCATION_MAX_AGE_MS, stillActive = () => true) {
  const permission = await foregroundPermission(requestPermission, stillActive);
  if (!stillActive()) throw new Error('定位已取消');
  const deniedMessage = locationPermissionError(permission);
  if (deniedMessage) throw new Error(deniedMessage);
  return locateAuthorizedPlace(maxAgeMs, stillActive);
}

export async function locateAuthorizedPlace(maxAgeMs = LOCATION_MAX_AGE_MS, stillActive = () => true): Promise<Place & { nearbyLabel?: string }> {
  if (Platform.OS !== 'android' && !await Location.hasServicesEnabledAsync()) {
    throw new Error('手机的定位服务已关闭，请打开后再试。');
  }

  if (!stillActive()) throw new Error('定位已取消');
  const coordinates = Platform.OS === 'android' ? await getAndroidPosition(maxAgeMs, stillActive) : await (async () => {
    const cached = await Location.getLastKnownPositionAsync({ maxAge: maxAgeMs }).catch((error) => {
      console.warn('读取近期位置失败，改用本次定位', error instanceof Error ? error.name : '未知错误');
      return null;
    });
    if (!stillActive()) throw new Error('定位已取消');
    const position = cached ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest });
    return position.coords;
  })();
  if (!stillActive()) throw new Error('定位已取消');
  const lat = Math.round(coordinates.latitude * 100) / 100;
  const lon = Math.round(coordinates.longitude * 100) / 100;
  // 仅在系统允许精确定位且定位误差较小时，交给系统地理编码器识别道路。
  // 天气、时区、推送及本机持久化始终只使用约一公里的网格。
  const precise = Platform.OS === 'android' && coordinates.accuracy != null && coordinates.accuracy >= 0
    && coordinates.accuracy <= 150 && androidLocation().hasPreciseAccess();
  const addressPoint = precise ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : { latitude: lat, longitude: lon };
  let geocodeTimeout: ReturnType<typeof setTimeout> | undefined;
  const addressLookup = Promise.race([
    Location.reverseGeocodeAsync(addressPoint).catch((error) => {
      console.warn('位置名称反查失败，保留粗略坐标', error instanceof Error ? error.name : '未知错误');
      return [];
    }),
    new Promise<[]>((resolve) => {
      geocodeTimeout = setTimeout(() => {
        console.warn('位置名称反查超时，保留粗略坐标');
        resolve([]);
      }, METADATA_TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(geocodeTimeout));
  const [[address], tz] = await Promise.all([addressLookup, resolvePlaceTimezone(lat, lon)]);
  // 街道只在当前会话显示，避免把网格中心的道路误认为用户所在街道。
  const district = address?.district?.trim();
  const road = Platform.OS !== 'android' || precise ? address?.street?.trim() : undefined;
  const street = road && !/^(?:unnamed(?: road| street)?|无名路|未命名道路)$/i.test(road) ? road : undefined;
  const nearbyLabel = street ? [district ?? address?.city, street + '附近'].filter(Boolean).join(' ') : district;
  return {
    ...(nearbyLabel ? { nearbyLabel } : {}),
    id: `${lat.toFixed(2)},${lon.toFixed(2)}`,
    name: address?.city ?? address?.district ?? '当前位置',
    admin: address?.region ?? undefined,
    lat, lon,
    tz,
  };
}

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** 定位城市用坐标对应的 IANA 时区；BFF 不可用时才回退到手机系统时区。 */
export async function resolvePlaceTimezone(lat: number, lon: number, fetcher: typeof fetch = fetch): Promise<string> {
  const fallback = deviceTimeZone();
  if (!BFF_BASE_URL) return fallback;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), METADATA_TIMEOUT_MS);
  try {
    const query = new URLSearchParams({ lat: String(lat), lon: String(lon) });
    const response = await fetcher(`${BFF_BASE_URL}${ROUTES.timezone}?${query}`, {
      headers: BFF_CLIENT_KEY ? { 'x-day24-client': BFF_CLIENT_KEY } : undefined,
      signal: ctrl.signal,
    });
    if (!response.ok) {
      console.warn('时区查询失败，使用系统时区', response.status);
      return fallback;
    }
    const body = await response.json() as { tz?: unknown };
    if (typeof body.tz === 'string' && body.tz.length > 0) return body.tz;
    console.warn('时区查询结果无效，使用系统时区');
    return fallback;
  } catch (error) {
    console.warn('时区查询异常，使用系统时区', error instanceof Error ? error.name : '未知错误');
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
