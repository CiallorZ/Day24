import * as Location from 'expo-location';
import { Location as NextLocation, LocationProfile, LocationProvider, RequestPermissionsAccuracyOption } from 'expo-location/next';
import { Platform } from 'react-native';
import { ROUTES, type Place } from '@day24/contract';
import { BFF_BASE_URL, BFF_CLIENT_KEY } from './bffConfig';

const LOCATION_MAX_AGE_MS = 60_000;

type PermissionResult = Pick<Location.LocationPermissionResponse, 'granted' | 'status' | 'canAskAgain'>;

export function locationPermissionError(permission: PermissionResult): string | null {
  if (permission.granted || permission.status === Location.PermissionStatus.GRANTED) return null;
  return permission.canAskAgain
    ? '位置权限还没打开。你可以再允许一次，或者手动选择城市，天气一样能看。'
    : '位置权限已经在系统里关掉了。去设置里打开，或者手动选择城市都可以。';
}

export async function getAndroidCoarsePosition(maxAgeMs = LOCATION_MAX_AGE_MS): Promise<{ latitude: number; longitude: number }> {
  // 平衡定位允许使用系统融合位置。省电模式在没有网络定位源时只能等待其他应用产生位置。
  NextLocation.setLocationProvider(LocationProvider.Android());
  const position = await NextLocation.getPosition({ profile: LocationProfile.DEFAULT, maxCachedAge: Math.floor(maxAgeMs / 1000), timeout: 6 });
  // 原生通道超时时可能返回超过 maxCachedAge 的旧位置。
  if (!position || Date.now() - position.timestamp > maxAgeMs) throw new Error('这次没拿到近期位置。确认手机定位开着，再试一次就好。');
  return position.coordinates;
}

export async function foregroundPermission(requestPermission: boolean, stillActive = () => true): Promise<PermissionResult> {
  const permission = await Location.getForegroundPermissionsAsync();
  if (requestPermission && stillActive() && permission.canAskAgain && locationPermissionError(permission)) {
    // 旧接口在 Android 会同时请求精确权限。天气只申请使用期间的粗略位置。
    return NextLocation.requestForegroundPermissions({ accuracy: RequestPermissionsAccuracyOption.REDUCED });
  }
  return permission;
}

export async function locateCurrentPlace(requestPermission: boolean, maxAgeMs = LOCATION_MAX_AGE_MS) {
  const permission = await foregroundPermission(requestPermission);
  const deniedMessage = locationPermissionError(permission);
  if (deniedMessage) throw new Error(deniedMessage);
  return locateAuthorizedPlace(maxAgeMs);
}

export async function locateAuthorizedPlace(maxAgeMs = LOCATION_MAX_AGE_MS, stillActive = () => true): Promise<Place & { nearbyLabel?: string }> {
  if (!await Location.hasServicesEnabledAsync()) {
    throw new Error('手机的定位服务好像关着，打开后再试一次吧。');
  }

  if (!stillActive()) throw new Error('定位已取消');
  const coordinates = Platform.OS === 'android' ? await getAndroidCoarsePosition(maxAgeMs) : await (async () => {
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
      }, 3000);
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
  const timer = setTimeout(() => ctrl.abort(), 4500);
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
