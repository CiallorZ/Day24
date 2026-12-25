/**
 * 服务器状态：一次 /v1/screen 拿全屏所需的一切（docs/05 §2）。
 * 因此「今日」「逐时」「预报」共享同一个 queryKey —— 切 Tab 不再发请求。
 */
import { QueryClient, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ScreenBundle } from '@day24/contract';
import { provider } from './providers';
import { readJSON, writeJSON } from './storage';
import { useSettings } from './store';
import { canonicalPlaceId, legacyHongKongSnapshotKey } from './placeIdentity';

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

type Snapshot = { key: string; cityId: string; bundle: ScreenBundle };
type ScreenResult = { bundle: ScreenBundle; fromSnapshot: boolean };
// v3：旧 v2 快照在部分源 imperial 下混存了 inch 降水值，升级 key 避免升级后把 inch 当 mm 展示。
const snapshotKey = 'day24.snapshots.v3';
let pendingWrite = Promise.resolve();

async function readSnapshot(key: string): Promise<ScreenBundle | undefined> {
  const entries = await readJSON<Snapshot[]>(snapshotKey);
  if (!Array.isArray(entries)) return undefined;
  const legacyKey = legacyHongKongSnapshotKey(key);
  const match = entries.find((entry) => entry.key === key) ?? (legacyKey ? entries.find((entry) => entry.key === legacyKey) : undefined);
  const parsed = ScreenBundle.safeParse(match?.bundle);
  return parsed.success ? parsed.data : undefined;
}

function saveSnapshot(entry: Snapshot) {
  pendingWrite = pendingWrite.then(async () => {
    const saved = await readJSON<Snapshot[]>(snapshotKey);
    const entries = Array.isArray(saved) ? saved : [];
    await writeJSON(snapshotKey, [entry, ...entries.filter(item => canonicalPlaceId(item.cityId, item.bundle?.place?.tz) !== entry.cityId)].slice(0, 3));
  });
}

async function loadScreenResult(args: {
  place: ReturnType<typeof useSettings.getState>['place'];
  units: ReturnType<typeof useSettings.getState>['units'];
  aqiScale: ReturnType<typeof useSettings.getState>['aqiScale'];
  preview?: Parameters<typeof provider.getScreen>[0]['mockWeather'];
  mockAgeMinutes: number;
  identity: string;
  signal: AbortSignal;
  fresh?: boolean;
}): Promise<ScreenResult> {
  const { place, units, aqiScale, preview, mockAgeMinutes, identity, signal, fresh } = args;
  try {
    const bundle = await provider.getScreen({ place, hours: 48, days: 7, units, aqiScale, signal, mockWeather: preview, mockAgeMinutes, fresh });
    if (provider.id === 'bff' && !signal.aborted) saveSnapshot({ key: identity, cityId: place.id, bundle });
    return { bundle, fromSnapshot: false };
  } catch (err) {
    if (provider.id !== 'bff' || signal.aborted) throw err;
    const bundle = await readSnapshot(identity);
    if (bundle) return { bundle, fromSnapshot: true };
    throw err;
  }
}

export function useScreen() {
  const { place, units, aqiScale, mockWeather, mockAgeMinutes } = useSettings(useShallow((state) => ({
    place: state.place, units: state.units, aqiScale: state.aqiScale,
    mockWeather: state.mockWeather, mockAgeMinutes: state.mockAgeMinutes,
  })));
  const preview = provider.id === 'mock' && mockWeather !== 'auto' ? mockWeather : undefined;
  const baseKey = screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours: 48, days: 7 });
  const key = provider.id === 'mock' ? [...baseKey, 'mock', preview ?? 'auto', mockAgeMinutes] : baseKey;
  const identity = JSON.stringify(baseKey);
  const forceFresh = useRef(false);

  const query = useQuery<ScreenResult>({
    queryKey: key,
    staleTime: (query) => query.state.data?.fromSnapshot ? 0 : 60_000,
    queryFn: ({ signal }) => loadScreenResult({ place, units, aqiScale, preview, mockAgeMinutes, identity, signal, fresh: forceFresh.current }),
  });
  return {
    data: query.data?.bundle,
    fromSnapshot: query.data?.fromSnapshot ?? false,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    dataUpdatedAt: query.dataUpdatedAt,
    refetch: async () => {
      forceFresh.current = true;
      try {
        return await query.refetch();
      } finally {
        forceFresh.current = false;
      }
    },
  };
}

/** 首屏用：有快照就立刻渲染，不必等网络 */
export async function primeFromSnapshot(): Promise<boolean> {
  if (provider.id !== 'bff') return false;
  const { place, units, aqiScale } = useSettings.getState();
  const key = screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours: 48, days: 7 });
  const bundle = await readSnapshot(JSON.stringify(key));
  if (bundle && !queryClient.getQueryData(key)) queryClient.setQueryData<ScreenResult>(key, { bundle, fromSnapshot: true }, { updatedAt: 0 });
  return Boolean(bundle || queryClient.getQueryData(key));
}

/** 开屏预取与三主屏共享同一个 QueryClient 和查询键。 */
export async function prefetchLatestWeather(): Promise<void> {
  if (provider.id !== 'bff') return;
  const { place, units, aqiScale } = useSettings.getState();
  const key = screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours: 48, days: 7 });
  const identity = JSON.stringify(key);
  await queryClient.prefetchQuery({
    queryKey: key,
    queryFn: ({ signal }) => loadScreenResult({ place, units, aqiScale, preview: undefined, mockAgeMinutes: 0, identity, signal }),
    staleTime: 60_000,
    retry: 0,
  });
}
