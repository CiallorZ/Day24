import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useIsFocused, useRouter } from 'expo-router';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { rainWindow } from './homeForecast';
import type { ScreenBundle } from '@day24/contract';
import { Panel, Segmented, T } from '@/components/primitives';
import { Curve } from '@/components/charts';
import { Icon, weatherIcon } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout, motion } from '@/design/tokens';
import { formatClock, formatPercent } from '@/lib/format';
import { useMotionPreference } from '@/lib/useMotionPreference';
import type { SmartInsight } from '@/lib/insights';
import { travelOutlook } from './weatherDetailItems';

const pages = [
  { key: 'rain', label: '降水预报' },
  { key: 'travel', label: '出行建议' },
  { key: 'temperature', label: '今日气温' },
] as const;
type Page = (typeof pages)[number]['key'];

type RainOutlook = ReturnType<typeof rainWindow>;

// 圆环是进入雷达地图的动效提示，不在首页模拟雷达回波。
function Radar({ selected }: { selected: boolean }) {
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const focused = useIsFocused();
  const angle = useSharedValue(0);
  useEffect(() => {
    if (!selected || !focused || reduced) return;
    angle.value = 0;
    angle.value = withTiming(360, { duration: 2000, easing: Easing.out(Easing.quad) });
    return () => cancelAnimation(angle);
  }, [angle, focused, reduced, selected]);
  const rotation = useAnimatedStyle(() => ({ transform: [{ rotate: angle.value + 'deg' }] }));
  return <View pointerEvents="none" accessible={false} style={{ width: 98, height: 98 }}>
    <Svg width={98} height={98} viewBox="0 0 100 100">
      {[16, 31, 46].map(r => <Circle key={r} cx={50} cy={50} r={r} stroke={c.alertBlue} strokeOpacity={0.28}
        fill={c.alertBlue} fillOpacity={0.045} />)}
      <Line x1={4} y1={50} x2={96} y2={50} stroke={c.alertBlue} strokeOpacity={0.17} />
      <Line x1={50} y1={4} x2={50} y2={96} stroke={c.alertBlue} strokeOpacity={0.17} />
      <Circle cx={50} cy={50} r={5} fill={c.alertBlue} stroke={c.canvas} strokeWidth={2} />
    </Svg>
    <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, rotation]}>
      <Svg width={98} height={98} viewBox="0 0 100 100">
        {[0, 15, 30, 45].map(deg => <Path key={deg} rotation={deg} origin="50, 50"
          d="M50 50V4A46 46 0 0 1 61.91 5.57Z" fill={c.alertBlue} fillOpacity={0.05 + deg / 200} />)}
        <Line x1={50} y1={50} x2={89.84} y2={27} stroke={c.alertBlue} strokeWidth={1.6} />
      </Svg>
    </Animated.View>
  </View>;
}

function Rain({ rain, width, selected }: { rain: RainOutlook; width: number; selected: boolean }) {
  const { c } = useTheme();
  const router = useRouter();
  const { minutes } = rain;
  const label = (n: number) => n % 60 === 0 ? n / 60 + ' 小时后' : n + ' 分钟后';
  return <Pressable accessibilityRole="button" accessibilityLabel={rain.title + '，查看降水雷达地图'}
    onPress={() => router.push('/radar')} style={({ pressed }) => ({ opacity: pressed ? motion.pressOpacity : 1 })}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 112 }}>
      <View style={{ flex: 1, gap: 6 }}>
        <T role="statement">{rain.title}</T>
        {!!rain.rates.length && <T role="note" color={c.ink2}>{rain.hint}</T>}
        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          <T role="callout" color={c.alertBlue}>查看降水雷达</T>
          <Icon name="chevron" size={14} color={c.alertBlue} />
        </View>
      </View>
      {width >= 242 && <Radar selected={selected} />}
    </View>
    {!rain.dry && rain.rates.some(value => value > 0) && minutes > 0 && <>
      <Curve values={rain.rates} width={width} height={66} nowIndex={0}
        accessibilityLabel={'未来 ' + minutes + ' 分钟降水强度曲线'} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {['现在', minutes > 1 ? label(Math.round(minutes / 2)) : '', label(minutes)].map(text =>
          <T key={text} role="axis" color={c.ink2}>{text}</T>)}
      </View>
    </>}
  </Pressable>;
}

type Props = { data: ScreenBundle; now: Date; hour12: boolean; children: ReactNode; commute?: SmartInsight };

function Travel({ data, now, hour12, commute }: Omit<Props, 'children'>) {
  const { c } = useTheme();
  const { hours, title } = travelOutlook(data, now);
  return <>
    <T role="rowTitle">{title}</T>
    {commute && !commute.topics?.includes('rain') && <T role="caption" style={{ marginTop: 4 }}>{commute.title}</T>}
    <View style={{ flexDirection: 'row', marginTop: layout.panelGap }}>
      {hours.map(h => <View key={h.at} style={{ flex: 1, alignItems: 'center', gap: 5 }}>
        <T role="caption" tabularNums>{formatClock(h.at, data.place.tz, hour12)}</T>
        <Icon name={weatherIcon[h.condition]} color={c.tint} size={26} />
        <T role="rowValue">{Math.round(h.temperature)}°</T>
        <T role="caption">{h.pop === undefined ? '降水暂缺' : '降水 ' + formatPercent(h.pop)}</T>
      </View>)}
    </View>
  </>;
}

/** 用实际内宽分页，字体放大时由最高一页撑开整个卡片。 */
export function WeatherPager({ data, now, hour12, commute, children, rain }: Props & { rain: RainOutlook }) {
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const reduced = useMotionPreference();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const select = (key: Page) => {
    const next = pages.findIndex(p => p.key === key);
    setIndex(next);
    pager.current?.scrollTo({ x: next * width, animated: !reduced });
  };
  return <Panel>
      <Segmented items={[...pages]} value={pages[index]!.key} onChange={select} />
      <View style={{ marginTop: layout.panelGap }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && <ScrollView horizontal pagingEnabled directionalLockEnabled ref={pager}
          key={width} showsHorizontalScrollIndicator={false} bounces={false}
          onContentSizeChange={() => pager.current?.scrollTo({ x: index * width, animated: false })}
          onMomentumScrollEnd={e => setIndex(Math.min(pages.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}>
          {pages.map(({ key }, i) => <View key={key} style={{ width, justifyContent: 'center', overflow: 'hidden' }}
            accessibilityElementsHidden={i !== index} importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}>
            {key === 'temperature' ? children : key === 'rain' ? <Rain rain={rain} selected={index === i} width={width} />
              : <Travel data={data} now={now} hour12={hour12} commute={commute} />}
          </View>)}
        </ScrollView>}
      </View>
    </Panel>;
}
