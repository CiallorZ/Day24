import * as Location from 'expo-location';
import { Location as NextLocation, LocationProfile, LocationProvider } from 'expo-location/next';
import { Platform } from 'react-native';
import type { Place } from '@day24/contract';

const LOCATION_MAX_AGE_MS = 10 * 60 * 1000;

type PermissionResult = Pick<Location.LocationPermissionResponse, 'granted' | 'status' | 'canAskAgain'>;

export function locationPermissionError(permission: PermissionResult): string | null {
  if (permission.granted || permission.status === Location.PermissionStatus.GRANTED) return null;
  return permission.canAskAgain ? '尚未允许位置权限，也可以手动选择城市。' : '位置权限已关闭，请在系统设置中允许后重试。';
}

export async function getAndroidCoarsePosition(): Promise<{ latitude: number; longitude: number }> {
  // Framework LocationManager works without GMS and does not open the Google
  // Location Accuracy dialog for a coarse-weather request.
  NextLocation.setLocationProvider(LocationProvider.Android());
  const position = await NextLocation.getPosition({ profile: LocationProfile.LOW_POWER, maxCachedAge: 600, timeout: 12 });
  if (!position) throw new Error('暂时没拿到位置，请确认系统定位可用后重试。');
  return position.coordinates;
}

export async function locateCurrentPlace(requestPermission: boolean): Promise<Place> {
  let permission = await Location.getForegroundPermissionsAsync();
  if (requestPermission && !permission.granted && permission.status !== Location.PermissionStatus.GRANTED) {
    permission = await Location.requestForegroundPermissionsAsync();
  }
  const deniedMessage = locationPermissionError(permission);
  if (deniedMessage) throw new Error(deniedMessage);

  if (!await Location.hasServicesEnabledAsync()) {
    throw new Error('系统定位服务未开启，请开启后重试。');
  }

  const coordinates = Platform.OS === 'android' ? await getAndroidCoarsePosition() : await (async () => {
    const cached = await Location.getLastKnownPositionAsync({ maxAge: LOCATION_MAX_AGE_MS }).catch(() => null);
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
  return {
    id: `${lat.toFixed(2)},${lon.toFixed(2)}`,
    name: address?.city ?? address?.district ?? '当前位置',
    admin: address?.region ?? undefined,
    lat, lon,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}
