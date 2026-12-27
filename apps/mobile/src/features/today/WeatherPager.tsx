import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import type { ScreenBundle } from '@day24/contract';
import { Panel, Segmented, T } from '@/components/primitives';
import { Curve } from '@/components/charts';
import { Icon, weatherIcon } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout } from '@/design/tokens';
import { formatClock, formatPercent } from '@/lib/format';
import { useMotionPreference } from '@/lib/useMotionPreference';
import type { SmartInsight } from '@/lib/insights';
import { imminentRain, travelOutlook } from './weatherDetailItems';

const pages = [
  { key: 'temperature', label: '今日气温' },
  { key: 'rain', label: '短时降水' },
  { key: 'travel', label: '出行建议' },
] as const;
type Page = (typeof pages)[number]['key'];

function Rain({ data, width }: { data: ScreenBundle; width: number }) {
  const { c } = useTheme();
  const rain = data.insights?.minutely;
  if (!rain?.precipitation.length) return <T role="note">暂时没有短时降水数据。</T>;
  const step = rain.stepMinutes ?? 1;
  const minutes = (rain.precipitation.length - 1) * step;
  const label = (n: number) => n % 60 === 0 ? n / 60 + ' 小时后' : n + ' 分钟后';
  return <>
    <T role="rowTitle">{rain.description || (imminentRain(data) ? '预计有降水' : '暂无明显降水')}</T>
    {minutes > 0 && <>
      <View style={{ marginTop: layout.panelGap }}>
        <Curve values={rain.precipitation} width={width} height={72} nowIndex={0}
          accessibilityLabel={`未来 ${minutes} 分钟降水强度曲线`} />
      </View>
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
export function WeatherPager({ data, now, hour12, commute, children }: Props) {
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const reduced = useMotionPreference();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(() => imminentRain(data) ? 1 : 0);
  const select = (key: Page) => {
    const next = pages.findIndex(p => p.key === key);
    setIndex(next);
    pager.current?.scrollTo({ x: next * width, animated: !reduced });
  };
  return <View style={{ paddingHorizontal: layout.pageMarginHero }}>
    <Panel variant="hero">
      <Segmented items={[...pages]} value={pages[index]!.key} onChange={select} />
      <View style={{ marginTop: layout.panelGap }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && <ScrollView horizontal pagingEnabled directionalLockEnabled ref={pager}
          key={width} showsHorizontalScrollIndicator={false} bounces={false}
          onContentSizeChange={() => pager.current?.scrollTo({ x: index * width, animated: false })}
          onMomentumScrollEnd={e => setIndex(Math.min(pages.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}>
          {pages.map(({ key }, i) => <View key={key} style={{ width, justifyContent: 'center' }}
            accessibilityElementsHidden={i !== index} importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}>
            {key === 'temperature' ? children : key === 'rain' ? <Rain data={data} width={width} />
              : <Travel data={data} now={now} hour12={hour12} commute={commute} />}
          </View>)}
        </ScrollView>}
      </View>
    </Panel>
  </View>;
}
