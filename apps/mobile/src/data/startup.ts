import { prefetchLatestWeather, primeFromSnapshot } from './queries';
import { samePlace } from './placeIdentity';
import { useSettings } from './store';
import { locateCurrentPlace, locationPermissionError } from './location';
import * as Location from 'expo-location';

const STARTUP_TIMEOUT_MS = 4500;
const SNAPSHOT_STARTUP_WAIT_MS = 1400;

async function refreshConsentedLocation(): Promise<void> {
  const state = useSettings.getState();
  if (!state.locationOptIn) return;
  const permission = await Location.getForegroundPermissionsAsync();
  if (locationPermissionError(permission)) {
    state.setLocationOptIn(false);
    return;
  }
  try {
    const next = await locateCurrentPlace(false);
    const current = useSettings.getState().place;
    if (samePlace(current, next) && current.lat === next.lat && current.lon === next.lon) return;
    if (!useSettings.getState().locationOptIn) return;
    useSettings.getState().setLocatedPlace(next);
  } catch {
    // 定位失败时使用已选城市，启动流程继续。
  }
}

export async function prepareStartup(): Promise<void> {
  const hasSnapshot = await primeFromSnapshot();
  const work = async () => {
    await refreshConsentedLocation();
    await prefetchLatestWeather();
  };
  const waitMs = hasSnapshot ? SNAPSHOT_STARTUP_WAIT_MS : STARTUP_TIMEOUT_MS;
  await Promise.race([
    work().catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, waitMs)),
  ]);
}
