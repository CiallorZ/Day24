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

type PermissionResult = Pick<Location.LocationPermissionResponse, 'granted' | 'status' | 'canAskAgain'>;
type AndroidFix = { latitude: number; longitude: number; ageMs: number };
type AndroidLocation = {
  hasAccess(): boolean;
  readSources(): Promise<{ providers: string[]; cached: AndroidFix | null }>;
  current(source: string, timeoutMs: number): Promise<AndroidFix | null>;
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

export async function foregroundPermission(requestPermission: boolean, stillActive = () => true): Promise<PermissionResult> {
  const permission = await Location.getForegroundPermissionsAsync();
  if (requestPermission && stillActive() && permission.canAskAgain && locationPermissionError(permission)) {
    const result = await NextLocation.requestForegroundPermissions({ accuracy: RequestPermissionsAccuracyOption.REDUCED });
    // Android 的授权回调合并了粗略和精确权限的可询问状态，重新单独读取粗略授权。
    return Platform.OS === 'android' ? Location.getForegroundPermissionsAsync() : result;
  }
  return permission;
}

export type LocationAccess = 'ready' | 'request' | 'settings' | 'services' | 'restricted' | 'unknown';

function androidAccess(): LocationAccess {
  // 定位总开关、应用权限和系统对本次访问的限制彼此独立。
  if (!NextLocation.hasLocationServicesEnabled()) return 'services';
  return androidLocation().hasAccess() ? 'ready' : 'restricted';
}

export async function readLocationAccess(): Promise<LocationAccess> {
  const permission = await foregroundPermission(false);
  if (locationPermissionError(permission)) return permission.canAskAgain ? 'request' : 'settings';
  if (Platform.OS === 'android') return androidAccess();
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
  if (access === 'restricted') throw new Error('系统未允许访问粗略位置，请检查应用的位置权限。');
}

function fresh(fix: AndroidFix | null, maxAgeMs: number): fix is AndroidFix {
  return !!fix && fix.ageMs >= 0 && fix.ageMs <= maxAgeMs
    && Math.abs(fix.latitude) <= 90 && Math.abs(fix.longitude) <= 180;
}

export async function getAndroidCoarsePosition(maxAgeMs = LOCATION_MAX_AGE_MS, stillActive = () => true): Promise<{ latitude: number; longitude: number }> {
  ensureAndroidAccess(stillActive);
  const native = androidLocation();
  const { providers, cached } = await native.readSources().catch((error) => {
    console.warn('读取系统定位源失败', error instanceof Error ? error.name : '未知错误');
    ensureAndroidAccess(stillActive);
    throw new Error('无法读取手机定位源，请稍后重试或手动选择城市。');
  });
  ensureAndroidAccess(stillActive);
  if (fresh(cached, maxAgeMs)) return { latitude: cached.latitude, longitude: cached.longitude };
  if (!providers.length) throw new Error('手机没有可用的粗略定位源，请稍后重试或手动选择城市。');

  // 只尝试系统允许的主动定位源。共用一次定位预算，某个源失效时给其余源留出时间。
  const deadline = performance.now() + LOCATION_TIMEOUT_MS;
  for (const [index, source] of providers.entries()) {
    const remaining = deadline - performance.now();
    if (remaining <= 0) break;
    let fix: AndroidFix | null;
    try {
      fix = await native.current(source, Math.ceil(remaining / (providers.length - index)));
    } catch (error) {
      console.warn('系统定位源请求失败', source, error instanceof Error ? error.name : '未知错误');
      ensureAndroidAccess(stillActive);
      continue;
    }
    ensureAndroidAccess(stillActive);
    if (fresh(fix, maxAgeMs)) return { latitude: fix.latitude, longitude: fix.longitude };
    console.warn('系统定位源未返回近期有效位置', source);
  }
  throw new Error('这次没拿到近期位置。请稍后重试或手动选择城市。');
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
  const coordinates = Platform.OS === 'android' ? await getAndroidCoarsePosition(maxAgeMs, stillActive) : await (async () => {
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
  let geocodeTimeout: ReturnType<typeof setTimeout> | undefined;
  const addressLookup = Promise.race([
    Location.reverseGeocodeAsync({ latitude: lat, longitude: lon }).catch((error) => {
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
  // 反查的是约一公里的网格中心，不能把道路当作精确定位或发送给天气服务。
  const district = address?.district?.trim();
  const road = address?.street?.trim();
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
