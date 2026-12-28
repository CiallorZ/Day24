import { memo, useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { Atmosphere } from '@/components/Atmosphere';
import { Toolbar } from '@/components/chrome';
import { GlassPressable } from '@/components/glass';
import { StatusBarVeil } from '@/components/Immersive';
import { Panel, Segmented, T, TextButton } from '@/components/primitives';
import { useTheme } from '@/design/theme';
import { useAdaptiveLayout } from '@/design/adaptive';
import { layout, radius, stroke } from '@/design/tokens';
import { useSettings } from '@/data/store';
import { useScreen } from '@/data/queries';
import { formatClock, formatDateTime } from '@/lib/format';
import { useNow } from '@/lib/now';
import { mapTiles, RADAR_FEED, radarFrames, radarUri, type RadarFrame } from '@/lib/radar';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { rainWindow } from '@/features/today/homeForecast';

const headers = { 'User-Agent': 'Day24/26.1228.5 (https://github.com/CiallorZ/Day24)' };

async function loadRadar(signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, 12_000);
  try {
    const response = await fetch(RADAR_FEED, { signal: controller.signal, headers });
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

function credit(url: string) {
  void Linking.openURL(url).catch(error => {
    console.warn('打开地图署名链接失败', error);
    Alert.alert('暂时无法打开链接');
  });
}

type Layer = 'base' | 'coverage' | 'radar';
type LayerProps = {
  layer: Layer; width: number; lat: number; lon: number; zoom: number; frame?: RadarFrame;
  report: (layer: Layer, result: string) => void;
};

// 不预下载其他帧或缩放层级。底图比雷达多一级，保证地名在高密度屏幕可读。
const Tiles = memo(function Tiles({ layer, width, lat, lon, zoom, frame, report }: LayerProps) {
  const base = layer === 'base';
  const tiles = mapTiles(lat, lon, zoom + (base ? 1 : 0), base ? width / 2 : width, width);
  const reduced = useMotionPreference();
  useEffect(() => {
    const timeout = setTimeout(() => report(layer, 'timeout'), 16_000);
    return () => clearTimeout(timeout);
  }, [layer, report]);
  return (
    <View style={[StyleSheet.absoluteFill, { opacity: base ? 1 : layer === 'coverage' ? 0.52 : 0.88 }]} pointerEvents="none">
      {tiles.map(tile => {
        const uri = base ? 'https://tile.openstreetmap.org/' + tile.key + '.png' : radarUri(frame ?? 'coverage', tile);
        return <Image key={uri} accessible={false} source={{ uri, headers }} fadeDuration={reduced ? 0 : 180}
          resizeMode="stretch" style={{ position: 'absolute', left: tile.left, top: tile.top, width: tile.size, height: tile.size }}
          onLoad={() => report(layer, tile.key)}
          onError={() => report(layer, 'error')} />;
      })}
    </View>
  );
});

function RadarMap({ width, lat, lon, zoom, frame, retry }: Omit<LayerProps, 'layer' | 'report'> & { frame: RadarFrame; retry: () => void }) {
  const { c } = useTheme();
  const [loaded, setLoaded] = useState<Record<Layer, string[]>>({ base: [], coverage: [], radar: [] });
  const count = mapTiles(lat, lon, zoom, width, width).length;
  const baseCount = mapTiles(lat, lon, zoom + 1, width / 2, width).length;
  const report = useCallback((layer: Layer, value: string) => {
    setLoaded(previous => {
      if (previous[layer].includes(value) || (value === 'timeout' && previous[layer].length >= (layer === 'base' ? baseCount : count))) return previous;
      return { ...previous, [layer]: [...previous[layer], value] };
    });
  }, [baseCount, count]);
  const missing = (['base', 'coverage', 'radar'] as const).find(key => loaded[key].some(v => v === 'error' || v === 'timeout'));
  const ready = loaded.base.length === baseCount && loaded.coverage.length === count && loaded.radar.length === count;
  const props = { width, lat, lon, zoom, report };
  if (!count) return <T role="note">该纬度超出地图范围。</T>;
  return <View style={{ width, height: width, borderRadius: radius.tile, overflow: 'hidden', backgroundColor: c.well }}>
    <Tiles {...props} layer="base" />
    <Tiles {...props} layer="radar" frame={frame} />
    <Tiles {...props} layer="coverage" />
    {ready && !missing ? (
      <View pointerEvents="none" style={styles.center}>
        <View style={[styles.pin, { borderColor: c.canvas, backgroundColor: c.ink }]} />
      </View>
    ) : <View style={[styles.center, { backgroundColor: c.canvas }]}>
      {missing ? <>
        <T role="note">{missing === 'base' ? '底图' : missing === 'coverage' ? '覆盖范围' : '雷达图'}加载失败</T>
        <TextButton label="重新加载" onPress={retry} />
      </> : <><ActivityIndicator color={c.tint} /><T role="note">正在载入雷达图…</T></>}
    </View>}
  </View>;
}

export default function RadarPage() {
  const { c } = useTheme();
  const router = useRouter();
  const now = useNow();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { readingWidth, availableHeight, fontScale } = useAdaptiveLayout();
  const place = useSettings(s => s.place);
  const hour12 = useSettings(s => s.hour12);
  const { data } = useScreen();
  const rain = data ? rainWindow(data, now) : undefined;
  const [zoom, setZoom] = useState(7);
  const [attempt, setAttempt] = useState(0);
  const [offset, setOffset] = useState(0);
  const width = Math.floor(Math.min(readingWidth - layout.pageMarginList * 2, Math.max(270, availableHeight * 0.62)));
  const query = useQuery({
    queryKey: ['rainviewer', 'radar'], queryFn: ({ signal }) => loadRadar(signal),
    enabled: focused, staleTime: 240_000, refetchInterval: focused ? 300_000 : false, retry: false,
  });
  const frames = query.data ?? [];
  const frame = frames.at(-1 - offset) ?? frames.at(-1);
  const age = frame ? Math.floor((now.getTime() - frame.time) / 60_000) : 0;
  const clock = (f: RadarFrame) => formatClock(new Date(f.time), place.tz, hour12);
  const retry = () => {
    setAttempt(n => n + 1);
    if (query.isError || !frame) void query.refetch();
  };
  return <View style={{ flex: 1 }}>
    <Atmosphere variant="quiet" />
    <ScrollView style={{ marginLeft: insets.left, marginRight: insets.right }}
      contentContainerStyle={{ width: readingWidth, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 32 }}>
      <Toolbar back={() => router.back()} actions={[]} />
      <View style={{ width, alignSelf: 'center', marginTop: layout.panelGap, gap: layout.panelGap }}>
        <View style={styles.line}>
          <View style={{ flex: 1 }}>
            <T role="largeTitle">降水雷达</T>
            <T role="note">{place.name}{frame ? ' · ' + formatDateTime(new Date(frame.time).toISOString(), place.tz, hour12) : ''}</T>
          </View>
          <GlassPressable accessibilityLabel="切换雷达范围" onPress={() => setZoom(z => z === 7 ? 6 : 7)} style={styles.range}>
            <T role="callout">{zoom === 7 ? '看周边' : '看本地'}</T>
          </GlassPressable>
        </View>
        {frame ? <>
          <RadarMap key={[frame.path, zoom, attempt, width, place.lat, place.lon].join(':')}
            frame={frame} lat={place.lat} lon={place.lon} zoom={zoom} width={width} retry={retry} />
          <View style={styles.line}>
            <T role="caption" color={c.ink2}>深灰区域无雷达覆盖</T>
            <T role="caption" color={c.ink2}>蓝色弱 · 黄红色强</T>
          </View>
          <View style={styles.line}>
            <TextButton label="© OpenStreetMap" accessibilityLabel="© OpenStreetMap contributors" onPress={() => credit('https://www.openstreetmap.org/copyright')} />
            <TextButton label="雷达 · RainViewer" onPress={() => credit('https://www.rainviewer.com/')} />
          </View>
          {frames.length > 1 ? <Segmented items={frames.map((f, i) => ({
            key: String(frames.length - i - 1), label: hour12 && (fontScale > 1.1 || width < 345) ? formatClock(new Date(f.time), place.tz) : clock(f),
          }))} value={String(frames.length - frames.indexOf(frame) - 1)} onChange={key => setOffset(Number(key))} /> : null}
          <T role="note">{query.isError ? '更新失败，显示上次雷达观测' : frame !== frames.at(-1) ? '历史雷达观测' : age > 25 ? '观测更新延迟' : '最新雷达观测'} · {age <= 0 ? '刚刚' : age + ' 分钟前'}</T>
        </> : <Panel>
          {query.isFetching ? <ActivityIndicator color={c.tint} /> : <><T role="note">暂时无法获取雷达观测，降水情况请参考下方预报。</T><TextButton label="重试" onPress={retry} /></>}
        </Panel>}
        <Panel>
          <T role="panelTitle">降水预报</T>
          <T role="statement" style={{ marginTop: 8 }}>{rain?.title ?? '预报暂缺'}</T>
          <TextButton label="查看逐小时降水概率" onPress={() => router.navigate('/hourly')} />
        </Panel>
      </View>
    </ScrollView>
    <StatusBarVeil />
  </View>;
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 10 },
  line: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  pin: { width: 16, height: 16, borderRadius: radius.circle, borderWidth: 3 * stroke.rim },
  range: { minHeight: layout.controlMinTarget, paddingHorizontal: 14, justifyContent: 'center' },
});
