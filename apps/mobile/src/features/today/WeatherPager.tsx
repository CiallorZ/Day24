import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { rainWindow } from './homeForecast';
import type { ScreenBundle } from '@day24/contract';
import { Panel, Segmented, T } from '@/components/primitives';
import { Curve } from '@/components/charts';
import { Icon, weatherIcon } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout } from '@/design/tokens';
import { formatClock, formatPercent } from '@/lib/format';
import { useMotionPreference } from '@/lib/useMotionPreference';
import type { SmartInsight } from '@/lib/insights';
import { travelOutlook } from './weatherDetailItems';

const pages = [
  { key: 'rain', label: '短时降水' },
  { key: 'travel', label: '出行建议' },
  { key: 'temperature', label: '今日气温' },
] as const;
type Page = (typeof pages)[number]['key'];

type RainOutlook = ReturnType<typeof rainWindow>;

/** 以定位点为圆心。圆环仅作背景，降水量只在下方时间轴绘制。 */
function Radar({ wet }: { wet: boolean }) {
  const { c } = useTheme();
  const color = wet ? c.tint : c.alertBlue;
  return <View pointerEvents="none" accessible={false} style={{ position: 'absolute', right: 0, top: 0 }}>
    <Svg width={125} height={125} viewBox="0 0 160 160">
      {[20, 38, 56, 74].map(r => <Circle key={r} cx={80} cy={80} r={r}
        stroke={color} strokeOpacity={0.22} strokeWidth={1} fill={color} fillOpacity={0.035} />)}
      <Line x1={6} y1={80} x2={154} y2={80} stroke={color} strokeOpacity={0.17} />
      <Line x1={80} y1={6} x2={80} y2={154} stroke={color} strokeOpacity={0.17} />
      <Path d="M80 80 L80 6 A74 74 0 0 1 144 43 Z" fill={color} fillOpacity={0.13} />
      <Circle cx={80} cy={80} r={10} fill={color} fillOpacity={0.2} />
      <Circle cx={80} cy={80} r={5} fill={color} stroke={c.canvas} strokeWidth={2} />
    </Svg>
  </View>;
}

function Rain({ rain, width, step }: { rain: RainOutlook; width: number; step: number }) {
  const { c } = useTheme();
  const router = useRouter();
  if (!rain.rates.length) return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/hourly')} style={{ gap: 8, paddingVertical: layout.panelPadX }}>
      <T role="statement">{rain.title}</T>
      <T role="note" color={c.tint}>{rain.hint} ›</T>
    </Pressable>
  );
  const minutes = (rain.rates.length - 1) * step;
  const label = (n: number) => n % 60 === 0 ? n / 60 + ' 小时后' : n + ' 分钟后';
  return <>
    <View style={{ justifyContent: 'center', minHeight: rain.dry ? 132 : 94 }}>
      <Radar wet={!rain.dry} />
      <View style={{ maxWidth: '67%', gap: 6 }}>
        <T role="statement">{rain.title}</T>
        <T role="note" color={c.ink2}>{rain.hint}</T>
      </View>
    </View>
    {!rain.dry && minutes > 0 && <>
      <Curve values={rain.rates} width={width} height={66} nowIndex={0}
        accessibilityLabel={'未来 ' + minutes + ' 分钟降水强度曲线'} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {['现在', minutes > 1 ? label(Math.round(minutes / 2)) : '', label(minutes)].map(text =>
          <T key={text} role="axis" color={c.ink2}>{text}</T>)}
      </View>
    </>}
  </>;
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
            {key === 'temperature' ? children : key === 'rain' ? <Rain rain={rain} step={data.insights?.minutely?.stepMinutes ?? 1} width={width} />
              : <Travel data={data} now={now} hour12={hour12} commute={commute} />}
          </View>)}
        </ScrollView>}
      </View>
    </Panel>;
}
