/**
 * 服务器状态：一次 /v1/screen 拿全屏所需的一切（docs/05 §2）。
 * 因此「今日」「逐时」「七日」共享同一个 queryKey —— 切 Tab 不再发请求。
 */
import { QueryClient, useQuery } from '@tanstack/react-query';
import { ScreenBundle } from '@day24/contract';
import { provider } from './providers';
import { KEYS, readJSON, writeJSON } from './storage';
import { useSettings } from './store';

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

export function useScreen() {
  const { place, units, aqiScale, mockWeather } = useSettings();
  const preview = provider.id === 'mock' && mockWeather !== 'auto' ? mockWeather : undefined;
  const key = screenKey({ id: place.id, lat: place.lat, lon: place.lon, units, aqiScale, hours: 24, days: 7 });

  return useQuery({
    queryKey: preview ? [...key, preview] : key,
    queryFn: async ({ signal }) => {
      try {
        const bundle = await provider.getScreen({ place, hours: 24, days: 7, units, aqiScale, signal, mockWeather: preview });
        if (!preview) void writeJSON(KEYS.snapshot, { key: place.id, at: Date.now(), bundle });
        return bundle;
      } catch (err) {
        // 断网/上游挂了：拿上一条快照顶上，界面里由 updatedAt 显示「几点的数据」
        if (preview) throw err;
        const snap = await readJSON<{ key: string; bundle: unknown }>(KEYS.snapshot);
        if (snap && snap.key === place.id) return ScreenBundle.parse(snap.bundle);
        throw err;
      }
    },
  });
}

/** 首屏用：有快照就立刻渲染，不必等网络 */
export async function primeFromSnapshot(): Promise<void> {
  const snap = await readJSON<{ key: string; bundle: unknown }>(KEYS.snapshot);
  if (!snap) return;
  try {
    const bundle = ScreenBundle.parse(snap.bundle);
    queryClient.setQueryData(
      screenKey({
        id: snap.key,
        lat: bundle.place.lat,
        lon: bundle.place.lon,
        units: bundle.units,
        aqiScale: bundle.air?.scale ?? 'cn',
        hours: 24,
        days: 7,
      }),
      bundle
    );
  } catch {
    /* 旧版本快照，丢弃即可 */
  }
}
