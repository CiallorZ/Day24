import * as Location from 'expo-location';
import { Location as NextLocation, LocationProfile, LocationProvider } from 'expo-location/next';
import { Platform } from 'react-native';
import { ROUTES, type Place } from '@day24/contract';
import { BFF_BASE_URL, BFF_CLIENT_KEY } from './bffConfig';

const LOCATION_MAX_AGE_MS = 10 * 60 * 1000;

type PermissionResult = Pick<Location.LocationPermissionResponse, 'granted' | 'status' | 'canAskAgain'>;

export function locationPermissionError(permission: PermissionResult): string | null {
  if (permission.granted || permission.status === Location.PermissionStatus.GRANTED) return null;
  return permission.canAskAgain
    ? '位置权限还没打开。你可以再允许一次，或者手动选择城市，天气一样能看。'
    : '位置权限已经在系统里关掉了。去设置里打开，或者手动选择城市都可以。';
}

export async function getAndroidCoarsePosition(maxAgeMs = LOCATION_MAX_AGE_MS): Promise<{ latitude: number; longitude: number }> {
  // Framework LocationManager works without GMS and does not open the Google
  // Location Accuracy dialog for a coarse-weather request.
  NextLocation.setLocationProvider(LocationProvider.Android());
  const position = await NextLocation.getPosition({ profile: LocationProfile.LOW_POWER, maxCachedAge: Math.floor(maxAgeMs / 1000), timeout: 12 });
  if (!position) throw new Error('这次没拿到位置。确认手机定位开着，再试一次就好。');
  return position.coordinates;
}

export async function locateCurrentPlace(requestPermission: boolean, maxAgeMs = LOCATION_MAX_AGE_MS): Promise<Place & { nearbyLabel?: string }> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (requestPermission && !permission.granted && permission.status !== Location.PermissionStatus.GRANTED) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  const deniedMessage = locationPermissionError(permission);
  if (deniedMessage) throw new Error(deniedMessage);

  if (!await Location.hasServicesEnabledAsync()) {
    throw new Error('手机的定位服务好像关着，打开后再试一次吧。');
  }

  const coordinates = Platform.OS === 'android' ? await getAndroidCoarsePosition(maxAgeMs) : await (async () => {
    const cached = await Location.getLastKnownPositionAsync({ maxAge: maxAgeMs }).catch(() => null);
    const position = cached ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest });
    return position.coords;
  })();
  const lat = Math.round(coordinates.latitude * 100) / 100;
  const lon = Math.round(coordinates.longitude * 100) / 100;
  let geocodeTimeout: ReturnType<typeof setTimeout> | undefined;
  const [address] = await Promise.race([
    Location.reverseGeocodeAsync({ latitude: lat, longitude: lon }).catch(() => []),
    new Promise<[]>((resolve) => { geocodeTimeout = setTimeout(() => resolve([]), 3000); }),
  ]);
  if (geocodeTimeout) clearTimeout(geocodeTimeout);
  // 反查的是约一公里的网格中心，不能把道路当作精确定位或发送给天气服务。
  const district = address?.district?.trim();
  const street = address?.street?.trim();
  const nearbyLabel = street ? [district ?? address?.city, street + '附近'].filter(Boolean).join(' ') : district;
  return {
    ...(nearbyLabel ? { nearbyLabel } : {}),
    id: `${lat.toFixed(2)},${lon.toFixed(2)}`,
    name: address?.city ?? address?.district ?? '当前位置',
    admin: address?.region ?? undefined,
    lat, lon,
    tz: await resolvePlaceTimezone(lat, lon),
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
    if (!response.ok) return fallback;
    const body = await response.json() as { tz?: unknown };
    return typeof body.tz === 'string' && body.tz.length > 0 ? body.tz : fallback;
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
