import { memo, useEffect, useLayoutEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, Image, type SkImage } from '@shopify/react-native-skia';
import { cancelAnimation, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { Atmosphere } from '@/components/Atmosphere';
import { Toolbar } from '@/components/chrome';
import { GlassPressable } from '@/components/glass';
import { StatusBarVeil } from '@/components/Immersive';
import { Panel, Segmented, T, TextButton } from '@/components/primitives';
import { useTheme } from '@/design/theme';
import { useAdaptiveLayout } from '@/design/adaptive';
import { layout, motion, radius, stroke } from '@/design/tokens';
import { useSettings } from '@/data/store';
import { useScreen } from '@/data/queries';
import { formatClock, formatDateTime } from '@/lib/format';
import { useNow } from '@/lib/now';
import { nextRadarFrame, type RadarFrame } from '@/lib/radar';
import { credit, LOCAL_ZOOM, useLayer, useRadarActive, useRadarViewport } from '@/lib/radarQueries';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { rainWindow } from '@/features/today/homeForecast';

const StaticMap = memo(function StaticMap({ image, width }: { image: SkImage; width: number }) {
  return <Canvas style={{ width, height: width }} pointerEvents="none">
    <Image image={image} x={0} y={0} width={width} height={width} />
  </Canvas>;
});

type Observation = { frame: RadarFrame; image: SkImage; region: string };

const Echo = memo(function Echo({ current, previous, coverage, width, animate }: {
  current: SkImage; previous?: SkImage; coverage: SkImage; width: number; animate: boolean;
}) {
  const opacity = useSharedValue(0.88);
  const outgoing = useDerivedValue(() => 0.88 - opacity.value);
  useLayoutEffect(() => {
    if (previous && animate) {
      opacity.value = 0;
      opacity.value = withTiming(0.88, { duration: motion.duration.slow });
    } else opacity.value = 0.88;
    return () => cancelAnimation(opacity);
  }, [current, previous, animate, opacity]);
  const bounds = { x: 0, y: 0, width, height: width };
  return <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
    {previous ? <Image image={previous} {...bounds} opacity={outgoing} /> : null}
    <Image image={current} {...bounds} opacity={opacity} />
    <Image image={coverage} {...bounds} opacity={0.52} />
  </Canvas>;
});

export default function RadarPage() {
  const { c } = useTheme();
  const router = useRouter();
  const now = useNow();
  const active = useRadarActive();
  const insets = useSafeAreaInsets();
  const { readingWidth, availableHeight, fontScale } = useAdaptiveLayout();
  const place = useSettings(s => s.place);
  const hour12 = useSettings(s => s.hour12);
  const { data } = useScreen();
  const rain = data ? rainWindow(data, now) : undefined;
  const [zoom, setZoom] = useState(LOCAL_ZOOM);
  const reduced = useMotionPreference();
  const [paused, setPaused] = useState(false);
  const [target, setTarget] = useState<number>();
  const [display, setDisplay] = useState<{ current: Observation; previous?: SkImage }>();
  const width = Math.floor(Math.min(readingWidth - layout.pageMarginList * 2, Math.max(270, availableHeight * 0.62)));
  const { lat, lon } = place;
  const { region, base, cover, query, frames, wanted, echo, failure, ready, uncovered } =
    useRadarViewport(lat, lon, zoom, active, target);
  const previous = !uncovered && display?.current.region === region ? display : undefined;
  // 命中预览缓存时首帧直接绘制，避免先显示空白回波再通过副作用补帧。
  const shown = !previous && ready && wanted && echo.data
    ? { current: { frame: wanted, image: echo.data.image, region }, previous: undefined } : previous;
  const frame = shown?.current.frame;
  useLayoutEffect(() => {
    if (!active || !ready || !wanted || !echo.data || previous?.current.image === echo.data.image) return;
    setDisplay({ current: { frame: wanted, image: echo.data.image, region }, previous: previous?.current.image });
  }, [active, ready, wanted, echo.data, previous, region]);
  const playing = active && !paused && !reduced;
  // 当前帧停留期间只准备紧随其后的真实回波，切换时直接复用同一查询。
  const next = frame && frame.time === wanted?.time && ready && !failure
    ? nextRadarFrame(frames, frame, active, paused, reduced) : undefined;
  const { query: upcoming } = useLayer(lat, lon, zoom, next, !!next);
  const error = failure || (next && upcoming.isError ? '下一帧' : '');
  useEffect(() => {
    if (!next || !frame || error || !upcoming.data) return;
    const timer = setTimeout(() => setTarget(next.time), frame.time === frames.at(-1)?.time ? 2400 : 1500);
    return () => clearTimeout(timer);
  }, [next, frame, frames, error, upcoming.data]);
  const delayed = frame && frame.time === frames.at(-1)?.time && now.getTime() - frame.time > 25 * 60_000;
  const retry = () => {
    if (base.isError) void base.refetch();
    if (cover.isError) void cover.refetch();
    if (echo.isError) void echo.refetch();
    if (next && upcoming.isError) void upcoming.refetch();
    if (!uncovered && query.isError) void query.refetch();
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
          <GlassPressable accessibilityLabel="切换雷达范围" onPress={() => setZoom(z => z === LOCAL_ZOOM ? 6 : LOCAL_ZOOM)} style={styles.range}>
            <T role="callout">{zoom === LOCAL_ZOOM ? '看周边' : '看本地'}</T>
          </GlassPressable>
        </View>
        {region ? <>
          <View style={{ width, height: width, borderRadius: radius.tile, overflow: 'hidden', backgroundColor: c.well }}>
            {base.data ? <StaticMap image={base.data.image} width={width} /> : null}
            {shown && cover.data ? <Echo current={shown.current.image} previous={active && !reduced ? shown.previous : undefined}
              coverage={cover.data.image} width={width} animate={active && !reduced} /> : null}
            <View pointerEvents="none" style={styles.center}>
              {base.data ? <View style={[styles.pin, { borderColor: c.canvas, backgroundColor: c.ink }]} /> : null}
              {!base.data && !failure ? <ActivityIndicator color={c.tint} /> : null}
            </View>
          </View>
          <View style={styles.line}>
            <TextButton label="© OpenStreetMap contributors" onPress={() => credit('https://www.openstreetmap.org/copyright')} />
            <TextButton label="雷达 · RainViewer" onPress={() => credit('https://www.rainviewer.com/')} />
          </View>
          {frames.length > 1 ? <Segmented items={frames.map(f => ({
            key: String(f.time), label: formatClock(new Date(f.time), place.tz, hour12 && fontScale <= 1.1 && width >= 345),
          }))} value={String(frame?.time ?? wanted?.time)} onChange={key => { setPaused(true); setTarget(Number(key)); }} /> : null}
          <View style={styles.line}>
            <View style={{ flex: 1 }}>
              <T role="note">{error ? error + '加载失败' : uncovered ? '该区域无雷达覆盖'
                : cover.data?.coverage === 'nearby' ? '中心无覆盖，仅显示周边'
                : !frame ? '雷达加载中…' : delayed ? '更新延迟' : '灰色无覆盖 · 蓝弱红强'}</T>
            </View>
            {error ? <TextButton label="重试" onPress={retry} /> : null}
            {!reduced && frames.length > 1 ? <TextButton label={playing ? '暂停' : '播放'} onPress={() => {
              if (playing && frame) setTarget(frame.time);
              setPaused(playing);
            }} /> : null}
          </View>
        </> : <T role="note">该纬度超出地图范围。</T>}
        <Panel>
          <T role="panelTitle">降水预报</T>
          <T role="statement" style={{ marginTop: 8 }}>{rain?.title ?? '预报暂缺'}</T>
          <TextButton label="逐小时降水概率" onPress={() => router.navigate('/hourly')} />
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
