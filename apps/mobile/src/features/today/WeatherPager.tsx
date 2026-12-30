import { memo, useSyncExternalStore, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Canvas, Image, type SkImage } from '@shopify/react-native-skia';
import { useRouter } from 'expo-router';
import { useSettings } from '@/data/store';
import type { createRadarVisibility } from '@/lib/radar';
import { credit, LOCAL_ZOOM, useRadarActive, useRadarViewport } from '@/lib/radarQueries';
import type { rainWindow } from './homeForecast';
import type { ScreenBundle } from '@day24/contract';
import { Panel, Segmented, T } from '@/components/primitives';
import { Curve } from '@/components/charts';
import { Icon, weatherIcon } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout, motion, radius, stroke } from '@/design/tokens';
import { formatClock, formatPercent } from '@/lib/format';
import { useMotionPreference } from '@/lib/useMotionPreference';
import { travelOutlook } from './weatherDetailItems';

const pages = [
  { key: 'rain', label: '降水预报', short: '降水' },
  { key: 'travel', label: '出行建议', short: '出行' },
  { key: 'temperature', label: '今日气温', short: '气温' },
] as const;
type Page = (typeof pages)[number]['key'];

type RainOutlook = ReturnType<typeof rainWindow>;

const previewSize = 98;
const bounds = { x: 0, y: 0, width: previewSize, height: previewSize };
const PreviewMap = memo(function PreviewMap({ image }: { image: SkImage }) {
  return <Canvas style={StyleSheet.absoluteFill}>
    <Image image={image} {...bounds} />
  </Canvas>;
});

function Radar({ selected }: { selected: boolean }) {
  const { c } = useTheme();
  const active = useRadarActive();
  return <View pointerEvents="none" accessible={false}
    style={{ width: previewSize, height: previewSize, borderRadius: radius.ribbon, backgroundColor: c.well,
      overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
    {selected && active ? <RadarLayers enabled={active} /> : null}
  </View>;
}

function RadarLayers({ enabled }: { enabled: boolean }) {
  const { c } = useTheme();
  // 和详情使用同一个设备选点，避免天气快照坐标的舍入造成重复底图。
  const { lat, lon } = useSettings(s => s.place);
  const { base, echo, cover, ready, failure, uncovered, region } = useRadarViewport(lat, lon, LOCAL_ZOOM, enabled);
  return <>
    {base.data ? <>
      <PreviewMap image={base.data.image} />
      {ready && echo.data && cover.data ? <Canvas style={StyleSheet.absoluteFill}>
        <Image image={echo.data.image} {...bounds} opacity={0.88} />
        <Image image={cover.data.image} {...bounds} opacity={0.52} />
      </Canvas> : null}
      <View style={{ width: 10, height: 10, borderRadius: radius.circle, borderWidth: 2 * stroke.rim,
        borderColor: c.canvas, backgroundColor: c.ink }} />
    </> : enabled && region && !failure ? <ActivityIndicator color={c.tint} /> : null}
    {enabled && (!region || failure || uncovered || cover.data?.coverage === 'nearby' || !ready) ? <View style={{ position: 'absolute', bottom: 0,
      backgroundColor: c.canvas, paddingHorizontal: 4 }}>
      <T role="caption">{!region || failure ? '暂不可用' : uncovered || cover.data?.coverage === 'nearby' ? '中心无覆盖' : '加载中'}</T>
    </View> : null}
  </>;
}

function Rain({ rain, width, selected }: { rain: RainOutlook; width: number; selected: boolean }) {
  const { c } = useTheme();
  const router = useRouter();
  const { minutes } = rain;
  const { fontScale } = useWindowDimensions();
  const compact = width < 230 * fontScale;
  const hint = rain.showHint === false ? '' : rain.hint;
  const label = (n: number) => n % 60 === 0 ? n / 60 + ' 小时后' : n + ' 分钟后';
  const stacked = width < 104 + 148 * fontScale;
  return <View>
    <Pressable accessibilityRole="button" accessibilityLabel={[rain.title, hint, '查看降水雷达'].filter(Boolean).join('，')}
      onPress={() => router.push('/radar')} style={({ pressed }) => ({ opacity: pressed ? motion.pressOpacity : 1 })}>
      <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: 'center', gap: layout.panelGapTight, minHeight: 112 }}>
        <View style={{ flex: stacked ? undefined : 1, gap: 6 }}>
          <T role="statement">{rain.title}</T>
          {!!hint && <T role="note" color={c.ink2}>{hint}</T>}
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <T role="label" color={c.alertBlue} style={{ flexShrink: 1 }}>降水雷达</T>
            <Icon name="chevron" size={14} color={c.alertBlue} />
          </View>
        </View>
        <Radar selected={selected} />
      </View>
      {!rain.dry && rain.rates.some(value => value > 0) && minutes > 0 && <View style={{ marginTop: 8, gap: 6 }}>
        <Curve values={rain.rates} width={width} height={66} nowIndex={0}
          accessibilityLabel={'未来 ' + minutes + ' 分钟降水强度曲线'} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {['现在', minutes % 2 === 0 && !compact ? label(minutes / 2) : '', label(minutes)].map(text =>
            text ? <T key={text} role="note" style={{ flexShrink: 1 }}>{text}</T> : null)}
        </View>
      </View>}
    </Pressable>
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
      <Pressable accessibilityRole="link" onPress={() => credit('https://www.openstreetmap.org/copyright')}>
        <T role="caption" color={c.ink2}>© OpenStreetMap contributors</T>
      </Pressable>
      <Pressable accessibilityRole="link" onPress={() => credit('https://www.rainviewer.com/')}>
        <T role="caption" color={c.ink2}>RainViewer</T>
      </Pressable>
    </View>
  </View>;
}

type Props = { data: ScreenBundle; now: Date; hour12: boolean; children: ReactNode };

function Travel({ data, now, hour12, width }: Omit<Props, 'children'> & { width: number }) {
  const { c } = useTheme();
  const { hours, complete } = travelOutlook(data, now);
  const peak = hours.reduce<typeof hours[number] | undefined>((highest, h) =>
    (h.pop ?? 0) > (highest?.pop ?? 0) ? h : highest, undefined);
  const maximum = peak?.pop ?? 0;
  const compare = complete && maximum >= 0.3
    && hours.every(h => h.pop !== undefined && (h === peak || h.pop < maximum));
  const title = compare && peak ? formatClock(peak.at, data.place.tz, hour12) + ' 降水概率最高' : complete ? '接下来三小时' : '部分时段暂无预报';
  const { fontScale } = useWindowDimensions();
  const compact = width < hours.length * (hour12 ? 84 : 76) * fontScale + (hours.length - 1) * 8;
  return <View style={{ gap: layout.panelGap }}>
    <T role="statement">{hours.length ? title : '逐时预报暂缺'}</T>
    <View style={{ flexDirection: compact ? 'column' : 'row', gap: 8 }}>
      {hours.map(h => <View key={h.at} style={compact
        ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 }
        : { flex: 1, alignItems: 'center', gap: 8 }}>
        <T role="note" tabularNums>{formatClock(h.at, data.place.tz, hour12)}</T>
        <View style={{ flexDirection: compact ? 'row' : 'column', alignItems: 'center', gap: 6 }}>
          <Icon name={weatherIcon[h.condition]} color={h.condition === 'clear' ? c.tint : c.ink2} size={24} />
          <T role="rowValueCurrent" tabularNums>{Math.round(h.temperature)}°</T>
        </View>
        <T role="note" tabularNums>{h.pop === undefined ? '概率暂缺' : '降水 ' + formatPercent(h.pop)}</T>
      </View>)}
    </View>
  </View>;
}

/** 用实际内宽分页，字体放大时由最高一页撑开整个卡片。 */
export function WeatherPager({ data, now, hour12, children, rain, visibility }: Props & { rain: RainOutlook; visibility: ReturnType<typeof createRadarVisibility> }) {
  const visible = useSyncExternalStore(visibility.subscribe, visibility.read, visibility.read);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const reduced = useMotionPreference();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const { fontScale } = useWindowDimensions();
  const compactTabs = width > 0 && width < 210 * fontScale;
  const alignedWidth = useRef(0);
  const target = useRef<number | null>(null);
  const select = (key: Page) => {
    const next = pages.findIndex(p => p.key === key);
    if (next === index) return;
    target.current = next;
    setIndex(next);
    pager.current?.scrollTo({ x: next * width, animated: !reduced });
  };
  return <Panel>
      <Segmented items={pages.map(({ key, label, short }) => ({ key, label: compactTabs ? short : label }))} value={pages[index]!.key} onChange={select} />
      <View style={{ marginTop: layout.panelGap }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && <ScrollView horizontal pagingEnabled directionalLockEnabled ref={pager}
          showsHorizontalScrollIndicator={false} bounces={false}
          onContentSizeChange={() => {
            // 仅宽度变化需要重新对齐。曲线加载或文案换行不应打断横滑。
            if (alignedWidth.current === width) return;
            alignedWidth.current = width;
            if (index === 0) return;
            pager.current?.scrollTo({ x: index * width, animated: false });
          }}
          onScrollBeginDrag={() => { target.current = null; }}
          onScrollEndDrag={e => {
            // 系统已给出吸附终点时，松手即可切换标签，无需等惯性滚动结束。
            const x = e.nativeEvent.targetContentOffset?.x;
            if (x !== undefined && target.current === null) {
              setIndex(Math.min(pages.length - 1, Math.max(0, Math.round(x / width))));
            }
          }}
          onMomentumScrollEnd={e => {
            const page = Math.min(pages.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width)));
            // 快速连点时，前一次滚动的结束事件可能晚于下一次选择。
            if (target.current !== null && target.current !== page) return;
            target.current = null;
            setIndex(page);
          }}>
          {pages.map(({ key }, i) => <View key={key} style={{ width, justifyContent: 'center', overflow: 'hidden' }}
            accessibilityElementsHidden={i !== index} importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}>
            {key === 'temperature' ? children : key === 'rain' ? <Rain rain={rain} selected={visible && index === i} width={width} />
              : <Travel width={width} data={data} now={now} hour12={hour12} />}
          </View>)}
        </ScrollView>}
      </View>
    </Panel>;
}
