/**
 * 七日（docs/04 §4）
 * 行高 54 的单行列表；第一行是「今天」，用 ink 与 tint 强调，其余靠层级退后。
 * 行里只放：图标 · 星期 · 现象 · 温度区间。降水概率只在 ≥30% 时以副行出现。
 */
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, Segmented, SingleRowPanel, StatTile, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { dayLabel, formatPercent, formatUpdatedAt } from '@/lib/format';
import { Icon, weatherIcon } from '@/design/icons';

export function WeekScreen() {
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  const router = useRouter();
  const { hour12 } = useSettings();
  const { data, isLoading, isFetching, refetch } = useScreen();
  const [metric, setMetric] = useState<'temp' | 'pop'>('temp');

  if (isLoading || !data) return <View style={{ flex: 1 }}><Atmosphere variant="quiet" /></View>;

  const rain = data.days.reduce((s, d) => s + d.precipMm, 0);
  const hottest = data.days.reduce<(typeof data.days)[number] | undefined>((best, day) => !best || day.max > best.max ? day : best, undefined);
  const minTemp = Math.min(...data.days.map((d) => d.min));
  const maxTemp = Math.max(...data.days.map((d) => d.max));
  const span = maxTemp - minTemp || 1;
  const rainDays = data.days.filter((d) => d.pop >= 0.5).length;

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" condition={data.current.condition} />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: layout.tabBarInsetBottom + layout.tabBarHeight + 28 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} tintColor={c.ink3} />}
      >
        <Toolbar
          city={data.place.name}
          onCityPress={() => router.push('/cities')}
          actions={[{ icon: 'settings', label: '设置', onPress: () => router.push('/settings') }]}
        />

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18 }}>
          <T role="largeTitle">七日</T>
          <View style={{ marginTop: 10 }}>
            <Segmented items={[{ key: 'temp', label: '气温' }, { key: 'pop', label: '降水' }]} value={metric} onChange={setMetric} />
          </View>
          <Panel variant="list" padded={false} style={{ marginTop: 14, paddingVertical: 6 }}>
            {data.days.length === 0 ? <T role="note" style={{ padding: 16 }}>暂无七日预报</T> : null}
            {data.days.map((d, i) => {
              const label = dayLabel(d.date, data.updatedAt, data.place.tz);
              const left = metric === 'temp' ? (d.min - minTemp) / span * 100 : 0;
              const length = metric === 'temp' ? Math.max(6, (d.max - d.min) / span * 100) : d.pop * 100;
              return (
                <View key={d.date} accessibilityLabel={`${label} ${d.text} 最低 ${Math.round(d.min)}度 最高 ${Math.round(d.max)}度 降水概率 ${formatPercent(d.pop)}`} style={{ marginHorizontal: layout.panelPadX, height: 44, borderTopWidth: i ? stroke.hairline : 0, borderTopColor: c.hairline, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <T role={i === 0 ? 'rowTitleCurrent' : 'rowTitle'} style={{ width: 46 }}>{label}</T>
                  <Icon name={weatherIcon[d.condition]} size={19} color={c.ink2} />
                  <View style={{ flex: 1, height: 6, backgroundColor: c.well, borderRadius: radius.progress, overflow: 'hidden' }}>
                    <LinearGradient colors={i === 0 ? [c.glow, c.tint] : [c.ink3, c.ink3]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: `${left}%`, width: `${Math.min(length, 100 - left)}%`, height: '100%', opacity: i === 0 ? 1 : 0.55, borderRadius: radius.progress }} />
                  </View>
                  {metric === 'temp' ? <><T role="rowValue" tabularNums style={{ width: 34, textAlign: 'right' }}>{Math.round(d.min)}°</T><T role="rowTitle" tabularNums style={{ width: 34, textAlign: 'right' }}>{Math.round(d.max)}°</T></> : <T role="rowValue" tabularNums style={{ width: 78, textAlign: 'right' }}>{formatPercent(d.pop)}</T>}
                </View>
              );
            })}
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap, flexDirection: 'row', gap: 10 }}>
          <StatTile label="本周最热" pairs={[{ n: hottest ? Math.round(hottest.max) : '—', u: '°' }]} note={hottest ? dayLabel(hottest.date, data.updatedAt, data.place.tz) : '暂无数据'} />
          <StatTile label="可能有雨" pairs={[{ n: rainDays, u: '天' }]} note={`累计 ${Math.round(rain)} mm`} />
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SingleRowPanel
            icon="air"
            title={data.air ? `空气 ${data.air.aqi} ${data.air.category}` : '空气数据暂缺'}
            sub={data.air ? `首要污染物 ${data.air.primary ?? '—'} · ${data.air.scale === 'cn' ? '国标' : 'AQI'}` : '稍后自动重试'}
            onPress={() => router.push('/')}
          />
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <T role="note" style={{ textAlign: 'center' }}>
            {formatUpdatedAt(data.updatedAt, data.place.tz, hour12)} · {data.attribution.text}
          </T>
        </View>
      </ScrollView>
    </View>
  );
}
