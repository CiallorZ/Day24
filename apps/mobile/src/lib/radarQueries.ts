import { useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RADAR_FEED, RADAR_HEADERS, radarFrames, radarPlan, type RadarLayer } from './radar';
import { loadRadarLayer } from './radarCache';

export const LOCAL_ZOOM = 7;

async function loadRadar(signal: AbortSignal) {
  const controller = new AbortController();
  if (signal.aborted) throw new Error('雷达目录请求中止');
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, 12_000);
  try {
    const response = await fetch(RADAR_FEED, { signal: controller.signal, headers: RADAR_HEADERS });
    if (!response.ok) throw new Error('雷达服务 HTTP ' + response.status);
    return radarFrames(await response.json(), Date.now());
  } catch (error) {
    if (!signal.aborted) console.warn('获取雷达目录失败', error);
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    clearTimeout(timer);
  }
}

export function credit(url: string) {
  void Linking.openURL(url).catch(error => {
    console.warn('打开地图署名链接失败', error);
    Alert.alert('暂时无法打开链接');
  });
}

export function useRadarActive() {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const client = useQueryClient();
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      setForeground(state === 'active');
      // 路由交接时继续共用在途请求，只有应用退到后台才取消整个雷达组。
      if (state !== 'active') void client.cancelQueries({ queryKey: ['rainviewer'] });
    });
    return () => sub.remove();
  }, [client]);
  return focused && foreground;
}

export function useLayer(lat: number, lon: number, zoom: number, layer: RadarLayer | undefined, active: boolean) {
  const plan = useMemo(() => radarPlan(lat, lon, zoom, layer ?? 'coverage'), [lat, lon, zoom, layer]);
  const query = useQuery({
    queryKey: ['rainviewer', 'layer', plan.region, layer ? plan.id : 'waiting'],
    queryFn: ({ signal }) => loadRadarLayer(plan, layer!, signal),
    enabled: active && !!layer && !!plan.region,
    structuralSharing: false, retry: false, gcTime: 90_000,
    staleTime: query => Math.max(0, (query.state.data?.expires ?? 0) - query.state.dataUpdatedAt),
  });
  return { query, region: plan.region };
}

// 预览和详情固定用同一网格和缓存键。只轮询目录，实际路径变化才请求新回波。
export function useRadarViewport(lat: number, lon: number, zoom: number, active: boolean, target?: number) {
  const { query: base, region } = useLayer(lat, lon, zoom, 'base', active);
  const { query: cover } = useLayer(lat, lon, zoom, 'coverage', active);
  const uncovered = cover.data?.coverage === 'none';
  const enabled = active && !!region && !uncovered;
  const query = useQuery({
    queryKey: ['rainviewer', 'radar'], queryFn: ({ signal }) => loadRadar(signal),
    enabled, staleTime: 240_000, refetchInterval: enabled ? 300_000 : false, retry: false,
  });
  const frames = uncovered ? [] : query.data ?? [];
  const wanted = frames.find(f => f.time === target) ?? frames.at(-1);
  const { query: echo } = useLayer(lat, lon, zoom, wanted, enabled && !!cover.data);
  const failure = base.isError ? '底图' : cover.isError ? '覆盖范围' : uncovered ? ''
    : echo.isError ? '雷达回波' : query.isError ? '雷达目录' : '';
  const ready = !!base.data && !!cover.data && !!echo.data && !uncovered;
  return { region, base, cover, query, frames, wanted, echo, failure, ready, uncovered };
}
