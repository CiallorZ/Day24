import { prefetchLatestWeather, primeFromSnapshot } from './queries';
import { samePlace } from './placeIdentity';
import { useSettings } from './store';
import { foregroundPermission, locateAuthorizedPlace, locationPermissionError } from './location';

const STARTUP_TIMEOUT_MS = 4500;
const SNAPSHOT_STARTUP_WAIT_MS = 1400;
const FIRST_LOCATION_TIMEOUT_MS = 8000;
const RECENT_LOCATION_MS = 60_000;

async function waitAtMost<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function prefetchWeather() {
  try {
    await prefetchLatestWeather();
  } catch (error) {
    console.warn('天气预取失败，交由页面加载', error instanceof Error ? error.name : '未知错误');
  }
}

/** 首次开屏仅在点击「使用当前位置」后调用。用户在系统弹窗中考虑的时间不占定位预算。 */
export async function requestInitialLocation(inForeground = () => true): Promise<'home' | 'cities' | undefined> {
  if (useSettings.getState().initialLocation !== 'choose') return;
  useSettings.setState({ initialLocation: 'locating', onboardingComplete: true });
  const pending = () => useSettings.getState().initialLocation === 'locating';
  const canLocate = () => pending() && inForeground();
  try {
    const permission = await foregroundPermission(true, canLocate);
    if (!pending()) return;
    if (!locationPermissionError(permission) && inForeground()) {
      const next = await waitAtMost(locateAuthorizedPlace(RECENT_LOCATION_MS, canLocate), FIRST_LOCATION_TIMEOUT_MS);
      if (!pending()) return;
      if (next && inForeground() && useSettings.getState().setLocatedPlace(next)) {
        // 天气请求与首页共享查询键，网络慢时也可立即进入首页。
        void prefetchWeather();
        return 'home';
      }
      if (inForeground()) console.warn(next ? '收藏已满，转入手选城市' : '首次定位超时，转入手选城市');
    }
  } catch (error) {
    if (!pending()) return;
    console.warn('首次定位失败，转入手选城市', error instanceof Error ? error.name : '未知错误');
  }
  useSettings.getState().completeOnboarding();
  return 'cities';
}

async function refreshConsentedLocation(stillActive: () => boolean, maxAgeMs?: number): Promise<void> {
  const { place, locationOptIn } = useSettings.getState();
  if (!locationOptIn || !stillActive()) return;
  const pending = () => {
    const current = useSettings.getState();
    return stillActive() && current.locationOptIn && current.place === place;
  };
  try {
    const permission = await foregroundPermission(false);
    if (!pending()) return;
    if (locationPermissionError(permission)) {
      useSettings.getState().setLocationOptIn(false);
      return;
    }
    const next = await locateAuthorizedPlace(maxAgeMs, pending);
    if (!pending()) return;
    if (samePlace(place, next) && place.lat === next.lat && place.lon === next.lon && next.nearbyLabel === useSettings.getState().nearbyLabel) return;
    if (!useSettings.getState().setLocatedPlace(next)) console.warn('收藏已满，继续使用当前城市');
  } catch (error) {
    if (pending()) console.warn('更新定位失败，继续使用当前城市', error instanceof Error ? error.name : '未知错误');
  }
}

export async function prepareStartup(stillActive = () => true): Promise<void> {
  if (useSettings.getState().initialLocation) return;
  const started = Date.now();
  const hasSnapshot = await waitAtMost(primeFromSnapshot(), STARTUP_TIMEOUT_MS);
  if (hasSnapshot === undefined) console.warn('读取天气快照超时，继续加载首页');
  const work = async () => {
    await refreshConsentedLocation(stillActive);
    if (stillActive()) await prefetchWeather();
  };
  const waitMs = hasSnapshot ? SNAPSHOT_STARTUP_WAIT_MS : STARTUP_TIMEOUT_MS;
  // 读取快照也算入开屏预算，离开开屏后仍可完成本次刷新。
  const remaining = waitMs - (Date.now() - started);
  if (remaining > 0) await waitAtMost(work(), remaining);
  else void work();
}

export async function refreshForegroundWeather(stillActive: () => boolean): Promise<void> {
  if (useSettings.getState().initialLocation) return;
  await refreshConsentedLocation(stillActive, RECENT_LOCATION_MS);
  if (stillActive()) await prefetchWeather();
}
