/**
 * 服务器状态：一次 /v1/screen 拿全屏所需的一切（docs/05 §2）。
 * 因此「今日」「逐时」「预报」共享同一个 queryKey —— 切 Tab 不再发请求。
 */
import { QueryClient, useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ScreenBundle, type Place } from '@day24/contract';
import { provider } from './providers';
import { isInitialScreen, isStaleScreen } from './providers/bff';
import { readJSON, writeJSON } from './storage';
import { useSettings } from './store';
import { canonicalPlaceId, isWithinSamePlaceRadius, legacyHongKongSnapshotKey, samePlace } from './placeIdentity';
import { canReuseScreenPlaceholder } from '@/lib/screenQueryPlaceholder';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 30 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export const screenKey = (args: {
  id: string;
  lat: number;
  lon: number;
  units: string;
  aqiScale: string;
  hours: number;
  days: number;
}) => ['screen', args.id, args.lat.toFixed(3), args.lon.toFixed(3), args.units, args.aqiScale, args.hours, args.days] as const;

export type Snapshot = { key: string; cityId: string; bundle: ScreenBundle };
type ScreenResult = { bundle: ScreenBundle; fromSnapshot: boolean; enriching?: boolean };
type SnapshotIdentity = {
  id: string;
  lat: number;
  lon: number;
  units: string;
  aqiScale: string;
  hours: number;
  days: number;
};
// v3：旧 v2 快照在部分源 imperial 下混存了 inch 降水值，升级 key 避免升级后把 inch 当 mm 展示。
const snapshotKey = 'day24.snapshots.v3';
let pendingWrite = Promise.resolve();

function parseSnapshotIdentity(key: string): SnapshotIdentity | null {
  try {
    const parts: unknown = JSON.parse(key);
    if (
      !Array.isArray(parts)
      || parts.length !== 8
      || parts[0] !== 'screen'
      || typeof parts[1] !== 'string'
      || typeof parts[2] !== 'string'
      || typeof parts[3] !== 'string'
      || typeof parts[4] !== 'string'
      || typeof parts[5] !== 'string'
      || typeof parts[6] !== 'number'
      || typeof parts[7] !== 'number'
    ) return null;
    const lat = Number(parts[2]);
    const lon = Number(parts[3]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      id: parts[1],
      lat,
      lon,
      units: parts[4],
      aqiScale: parts[5],
      hours: parts[6],
      days: parts[7],
    };
  } catch {
    return null;
  }
}

function sameSnapshotQuery(a: SnapshotIdentity, b: SnapshotIdentity): boolean {
  return a.units === b.units
    && a.aqiScale === b.aqiScale
    && a.hours === b.hours
    && a.days === b.days;
}

function snapshotPlace(identity: SnapshotIdentity, bundle: ScreenBundle): Place {
  return {
    id: identity.id,
    name: bundle.place.name,
    lat: bundle.place.lat,
    lon: bundle.place.lon,
    tz: bundle.place.tz,
  };
}

function sameCoordinates(a: Pick<Place, 'lat' | 'lon' | 'tz'>, b: Pick<Place, 'lat' | 'lon' | 'tz'>): boolean {
  return a.tz === b.tz && Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lon - b.lon) < 0.001;
}

function reusableSnapshot(
  entry: Snapshot,
  requestedKey: SnapshotIdentity,
  place: Place,
): ScreenBundle | undefined {
  const stored = parseSnapshotIdentity(entry.key);
  if (!stored || !sameSnapshotQuery(requestedKey, stored)) return undefined;
  const parsed = ScreenBundle.safeParse(entry.bundle);
  if (!parsed.success || parsed.data.units !== requestedKey.units) return undefined;
  const storedPlace = snapshotPlace(stored, parsed.data);
  if (sameCoordinates(place, storedPlace)) return parsed.data;
  if (place.tz === storedPlace.tz && isWithinSamePlaceRadius(place, storedPlace) && samePlace(place, storedPlace)) {
    return parsed.data;
  }
  return undefined;
}

/** 从离线快照中选出与当前地点和查询口径一致的一条，兼容旧 ID 归并与同城坐标合并。 */
function findSnapshot(entries: Snapshot[], requestedKey: string, place: Place) {
  const requested = parseSnapshotIdentity(requestedKey);
  if (!requested) return undefined;
  const legacyKey = legacyHongKongSnapshotKey(requestedKey);
  const ordered = [
    entries.find((entry) => entry.key === requestedKey),
    legacyKey ? entries.find((entry) => entry.key === legacyKey) : undefined,
    ...entries.filter((entry) => entry.key !== requestedKey && entry.key !== legacyKey),
  ].filter((entry): entry is Snapshot => Boolean(entry));
  for (const entry of ordered) {
    const bundle = reusableSnapshot(entry, requested, place);
    if (bundle) return { entry, bundle };
  }
  return undefined;
}

export function selectReusableSnapshot(entries: Snapshot[], requestedKey: string, place: Place): Snapshot | undefined {
  return findSnapshot(entries, requestedKey, place)?.entry;
}

function sameSnapshotSlot(a: Snapshot, b: Snapshot): boolean {
  if (canonicalPlaceId(a.cityId, a.bundle?.place?.tz) === canonicalPlaceId(b.cityId, b.bundle?.place?.tz)) return true;
  const pa = parseSnapshotIdentity(a.key);
  const pb = parseSnapshotIdentity(b.key);
  if (!pa || !pb || !sameSnapshotQuery(pa, pb)) return false;
  const ba = ScreenBundle.safeParse(a.bundle);
  const bb = ScreenBundle.safeParse(b.bundle);
  if (!ba.success || !bb.success) return false;
  const placeA = snapshotPlace(pa, ba.data);
  const placeB = snapshotPlace(pb, bb.data);
  return sameCoordinates(placeA, placeB)
    || (placeA.tz === placeB.tz && isWithinSamePlaceRadius(placeA, placeB) && samePlace(placeA, placeB));
}

/** 新快照写入后替换同城旧记录，最多保留三个不同城市。 */
export function compactSnapshots(saved: Snapshot[], entry: Snapshot): Snapshot[] {
  const entries = Array.isArray(saved) ? saved : [];
  return [entry, ...entries.filter((item) => !sameSnapshotSlot(item, entry))].slice(0, 3);
}

async function readSnapshot(key: string, place: Place): Promise<ScreenBundle | undefined> {
  const entries = await readJSON<Snapshot[]>(snapshotKey);
  if (!Array.isArray(entries)) return undefined;
  return findSnapshot(entries, key, place)?.bundle;
}

function checkActive(signal: AbortSignal) {
  if (signal.aborted) throw Object.assign(new Error('天气请求已取消'), { name: 'AbortError' });
}

function saveSnapshot(entry: Snapshot) {
  pendingWrite = pendingWrite.then(async () => {
    const saved = await readJSON<Snapshot[]>(snapshotKey);
    const entries = Array.isArray(saved) ? saved : [];
    await writeJSON(snapshotKey, compactSnapshots(entries, entry));
  });
}

export async function loadScreenResult(args: {
  place: ReturnType<typeof useSettings.getState>['place'];
  units: ReturnType<typeof useSettings.getState>['units'];
  aqiScale: ReturnType<typeof useSettings.getState>['aqiScale'];
  preview?: Parameters<typeof provider.getScreen>[0]['mockWeather'];
  mockAgeMinutes: number;
  identity: string;
  signal: AbortSignal;
  fresh?: boolean;
  days?: 7 | 14;
}): Promise<ScreenResult> {
  const { place, units, aqiScale, preview, mockAgeMinutes, identity, signal, fresh, days = 7 } = args;
  if (!place.id) throw new Error('请先选择城市');
  checkActive(signal);
  const shortKey = screenKey({ ...place, units, aqiScale, hours: 48, days: 7 });
  const cached = () => queryClient.getQueryData<ScreenResult>(shortKey)?.bundle;
  try {
    const request = { place, hours: 48, days, units, aqiScale, signal, mockWeather: preview, mockAgeMinutes } as const;
    let bundle = await provider.getScreen({ ...request, fresh, progressive: days === 7 });
    checkActive(signal);
    if (provider.id === 'mock') return { bundle, fromSnapshot: false };
    // Worker 返回旧包后会在后台重建，客户端先显示旧包，再主动校验一次。
    // 同一查询保留原取消信号，不让切城或刷新被旧响应覆盖。
    if (days === 7 && !fresh && isStaleScreen(bundle)) {
      const existing = cached();
      const interim = existing && Date.parse(existing.updatedAt) > Date.parse(bundle.updatedAt) ? existing : bundle;
      queryClient.setQueryData<ScreenResult>(shortKey, { bundle: interim, fromSnapshot: true }, { updatedAt: 0 });
      console.info('天气服务返回过期缓存，已展示已有天气并请求一次更新');
      checkActive(signal);
      bundle = await provider.getScreen({ ...request, fresh: true });
      checkActive(signal);
    }
    if (days === 7 && isInitialScreen(bundle)) {
      // 国内源通过契约校验即可显示。续取不带强刷或首包标记，复用服务端同一轮融合。
      const previous = cached();
      const interim = previous && Date.parse(previous.updatedAt) > Date.parse(bundle.updatedAt) ? previous : bundle;
      queryClient.setQueryData<ScreenResult>(shortKey, { bundle: interim, fromSnapshot: false, enriching: true });
      checkActive(signal);
      try {
        const full = await provider.getScreen(request);
        checkActive(signal);
        if (!isStaleScreen(full) && !isInitialScreen(full) && Date.parse(full.updatedAt) >= Date.parse(interim.updatedAt)) {
          bundle = full;
        } else {
          console.warn('融合响应过期或不完整，保留首屏天气');
          bundle = interim;
        }
      } catch (error) {
        checkActive(signal);
        console.warn('后台融合暂不可用，保留首屏天气', error instanceof Error ? error.name : '请求失败');
        bundle = interim;
      }
    }
    const previous = days === 7 ? cached() : undefined;
    if (previous && Date.parse(previous.updatedAt) > Date.parse(bundle.updatedAt)) {
      console.warn('天气响应早于已有数据，保留较新的天气记录');
      return { bundle: previous, fromSnapshot: true };
    }
    const fromSnapshot = isStaleScreen(bundle);
    if (days === 7 && !fromSnapshot) saveSnapshot({ key: identity, cityId: place.id, bundle });
    return { bundle, fromSnapshot };
  } catch (err) {
    if (provider.id !== 'bff' || signal.aborted) throw err;
    // 优先保留当前键的内存数据，避免刷新失败后用旧磁盘记录覆盖它。
    const recent = cached() ?? await readSnapshot(JSON.stringify(shortKey), place);
    checkActive(signal);
    if (!recent) throw err;
    console.warn(days === 14 ? '14 日预报暂不可用，显示已取得的多日预报' : '天气刷新失败，显示已保存的天气',
      err instanceof Error ? err.name : '请求失败');
    return { bundle: recent, fromSnapshot: true };
  }
}

export function useScreen(days: 7 | 14 = 7) {
  const { place, units, aqiScale, mockWeather, mockAgeMinutes } = useSettings(useShallow((state) => ({
    place: state.place, units: state.units, aqiScale: state.aqiScale,
    mockWeather: state.mockWeather, mockAgeMinutes: state.mockAgeMinutes,
  })));
  const preview = provider.id === 'mock' && mockWeather !== 'auto' ? mockWeather : undefined;
  const baseKey = screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours: 48, days });
  const key = provider.id === 'mock' ? [...baseKey, 'mock', preview ?? 'auto', mockAgeMinutes] : baseKey;
  const identity = JSON.stringify(baseKey);
  const forceFresh = useRef(false);

  // 切换城市也并行恢复本地天气，不等待网络失败。多个页面共享一次读取。
  useEffect(() => {
    if (days === 7 && place.id && provider.id === 'bff') {
      void primeFromSnapshot().catch(error => console.warn('天气快照读取失败', error instanceof Error ? error.name : '未知错误'));
    }
  }, [identity, days, place.id]);

  const query = useQuery<ScreenResult>({
    queryKey: key,
    enabled: Boolean(place.id),
    // 主备地址已在传输层处理，避免页面再重放整轮超时。
    retry: false,
    staleTime: (query) => query.state.data?.fromSnapshot ? 0 : 60_000,
    placeholderData: (previousData, previousQuery) => (
      canReuseScreenPlaceholder(previousQuery?.queryKey, key) ? previousData : undefined
    ),
    queryFn: ({ signal }) => loadScreenResult({ place, units, aqiScale, preview, mockAgeMinutes, identity, signal, days, fresh: forceFresh.current }),
  });
  return {
    data: query.data?.bundle,
    enriching: query.data?.enriching === true,
    fromSnapshot: query.isPlaceholderData || (query.data?.fromSnapshot ?? false),
    isLoading: query.isLoading,
    get isFetching() { return query.isFetching; },
    isError: query.isError,
    error: query.error,
    dataUpdatedAt: query.data?.fromSnapshot ? 0 : query.dataUpdatedAt,
    refetch: async () => {
      forceFresh.current = true;
      try {
        return await query.refetch({ cancelRefetch: false });
      } finally {
        forceFresh.current = false;
      }
    },
  };
}

const priming = new Map<string, Promise<boolean>>();

/** 首屏用：有快照就立刻渲染，不必等网络 */
export async function primeFromSnapshot(): Promise<boolean> {
  if (provider.id !== 'bff') return false;
  const { place, units, aqiScale } = useSettings.getState();
  const key = screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours: 48, days: 7 });
  if (!place.id) return false;
  if (queryClient.getQueryData(key)) return true;
  const identity = JSON.stringify(key);
  const pending = priming.get(identity);
  if (pending) return pending;
  const work = readSnapshot(identity, place).then(bundle => {
    if (queryClient.getQueryData(key)) return true;
    if (!bundle) return false;
    queryClient.setQueryData<ScreenResult>(key, { bundle, fromSnapshot: true }, { updatedAt: 0 });
    return true;
  }).finally(() => priming.delete(identity));
  priming.set(identity, work);
  return work;
}

/** 开屏预取与三主屏共享同一个 QueryClient 和查询键。 */
export async function prefetchLatestWeather(mode: 'initial' | 'refresh' = 'refresh'): Promise<void> {
  if (provider.id !== 'bff') return;
  const { place, units, aqiScale } = useSettings.getState();
  const key = screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours: 48, days: 7 });
  const identity = JSON.stringify(key);
  if (!place.id) return;
  // 开屏预取可能早于页面挂载，尚无观察者可在切城时自动取消。
  const unsubscribe = useSettings.subscribe(next => {
    if (next.place === place && next.units === units && next.aqiScale === aqiScale) return;
    const nextKey = screenKey({ ...next.place, units: next.units, aqiScale: next.aqiScale, hours: 48, days: 7 });
    if (JSON.stringify(nextKey) !== identity) void queryClient.cancelQueries({ queryKey: key, exact: true });
  });
  try {
    await queryClient.fetchQuery({
      queryKey: key,
      queryFn: ({ signal }) => loadScreenResult({ place, units, aqiScale, preview: undefined, mockAgeMinutes: 0, identity, signal, fresh: mode === 'refresh' }),
      staleTime: 0,
      retry: 0,
    });
  } finally {
    unsubscribe();
  }
}
