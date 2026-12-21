import * as Location from 'expo-location';
import { prefetchLatestWeather, primeFromSnapshot } from './queries';
import { useSettings } from './store';

const STARTUP_TIMEOUT_MS = 4500;
const LOCATION_MAX_AGE_MS = 10 * 60 * 1000;

async function refreshConsentedLocation(): Promise<void> {
  const state = useSettings.getState();
  if (!state.locationOptIn) return;
  const permission = await Location.getForegroundPermissionsAsync();
  if (permission.status !== 'granted') {
    state.setLocationOptIn(false);
    return;
  }
  try {
    const cached = await Location.getLastKnownPositionAsync({ maxAge: LOCATION_MAX_AGE_MS });
    const position = cached ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const lat = Math.round(position.coords.latitude * 100) / 100;
    const lon = Math.round(position.coords.longitude * 100) / 100;
    const current = useSettings.getState().place;
    if (current.lat === lat && current.lon === lon) return;
    const [address] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon }).catch(() => []);
    if (!useSettings.getState().locationOptIn) return;
    const next = {
      id: `${lat.toFixed(2)},${lon.toFixed(2)}`,
      name: address?.city ?? address?.district ?? '当前位置',
      admin: address?.region ?? undefined,
      lat, lon, tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    if (useSettings.getState().addPlace(next)) useSettings.getState().setLocationOptIn(true);
  } catch {
    // 定位失败时使用已选城市，启动流程继续。
  }
}

export async function prepareStartup(): Promise<void> {
  await primeFromSnapshot();
  const work = async () => {
    await refreshConsentedLocation();
    await prefetchLatestWeather();
  };
  await Promise.race([
    work().catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, STARTUP_TIMEOUT_MS)),
  ]);
}
