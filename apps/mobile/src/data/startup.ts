import { isCancelledError } from '@tanstack/react-query';
import { prefetchLatestWeather, primeFromSnapshot } from './queries';
import { samePlace } from './placeIdentity';
import { useSettings } from './store';
import { foregroundPermission, locateAuthorizedPlace, locationPermissionError } from './location';

const SNAPSHOT_WAIT_MS = 350;
const LOCATION_HEAD_START_MS = 100;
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

async function prefetchWeather(mode: 'initial' | 'refresh' = 'refresh') {
  try {
    await prefetchLatestWeather(mode);
  } catch (error) {
    if (isCancelledError(error)) return;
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
        // 首次定位没有本地快照，允许复用网格缓存。后续回前台与下拉都主动刷新。
        void prefetchWeather('initial');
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

// 定位很快时只查新位置。定位较慢时先刷新已选城市，坐标变化才再请求一次。
export async function refreshForegroundWeather(stillActive: () => boolean): Promise<void> {
  const { initialLocation, place, locationOptIn } = useSettings.getState();
  if (initialLocation || !stillActive()) return;
  if (!locationOptIn) {
    if (place.id) await prefetchWeather();
    return;
  }
  let started: Promise<void> | undefined;
  const timer = setTimeout(() => {
    if (place.id && stillActive() && useSettings.getState().place === place) started = prefetchWeather();
  }, LOCATION_HEAD_START_MS);
  try {
    await refreshConsentedLocation(stillActive, RECENT_LOCATION_MS);
  } finally {
    clearTimeout(timer);
  }
  const next = useSettings.getState().place;
  if (!stillActive() || !next.id) return;
  if (started && next.id === place.id && next.lat.toFixed(3) === place.lat.toFixed(3) && next.lon.toFixed(3) === place.lon.toFixed(3)) await started;
  else await prefetchWeather();
}

/** 快照读取和强制刷新并行。开屏只等待本地缓存，网络进度留给首页。 */
export async function prepareStartup(stillActive = () => true): Promise<void> {
  if (useSettings.getState().initialLocation) return;
  const snapshot = primeFromSnapshot();
  void refreshForegroundWeather(stillActive).catch(error =>
    console.warn('开屏刷新失败', error instanceof Error ? error.name : '未知错误'));
  if (await waitAtMost(snapshot, SNAPSHOT_WAIT_MS) === undefined) console.warn('读取天气快照超时，继续加载首页');
}
