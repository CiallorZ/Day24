/**
 * 多日预报（docs/04 §4）
 * 行高 54 的单行列表；第一行是「今天」，用 ink 与 tint 强调，其余靠层级退后。
 * 行里只放：图标 · 星期 · 现象 · 温度区间。降水概率只在 ≥30% 时以副行出现。
 */
import { useState } from 'react';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, Row, Segmented, SingleRowPanel, StatTile, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { dayLabel, formatPercent, formatUpdatedAt } from '@/lib/format';
import { Icon, weatherIcon } from '@/design/icons';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { TabHeading } from '@/components/TabHeading';
import { SourceAttribution } from '@/components/SourceAttribution';
import { averageDailyPrecipitation } from '@/lib/weatherMetrics';

export function WeekScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);
  const { c } = useTheme();
  const router = useRouter();
  const hour12 = useSettings((state) => state.hour12);
  const placeName = useSettings((state) => state.place.name);
  const { data, isLoading, isFetching, refetch, fromSnapshot, isError } = useScreen();
  const [metric, setMetric] = useState<'temp' | 'pop'>('temp');

  if (isError && !data) return <WeatherErrorState city={placeName} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  if (isLoading || !data) return <View style={{ flex: 1 }}><Atmosphere variant="quiet" /></View>;

  const averageRain = averageDailyPrecipitation(data.days);
  const hottest = data.days.reduce<(typeof data.days)[number] | undefined>((best, day) => !best || day.max > best.max ? day : best, undefined);
  const minTemp = Math.min(...data.days.map((d) => d.min));
  const maxTemp = Math.max(...data.days.map((d) => d.max));
  const span = maxTemp - minTemp || 1;
  const rainDays = data.days.filter((d) => (d.pop ?? 0) >= 0.5).length;
  const textColumnScale = Math.min(1.5, Math.max(1, fontScale));

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" condition={data.current.condition} />
      <ScrollView
        style={{ marginTop: insets.top }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingBottom: layout.scrollBottomInset + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} tintColor={c.ink3} />}
      >
        <Toolbar
          city={placeName}
          onCityPress={() => router.push('/cities')}
          actions={[{ icon: 'settings', label: '设置', onPress: () => router.push('/settings') }]}
        />
        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} />

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18 }}>
          <TabHeading><T role="largeTitle">{data.days.length} 日预报</T></TabHeading>
          <View style={{ marginTop: 10 }}>
            <Segmented items={[{ key: 'temp', label: '气温' }, { key: 'pop', label: '降水' }]} value={metric} onChange={setMetric} />
          </View>
          <Panel variant="list" padded={false} style={{ marginTop: 14, paddingVertical: 6 }}>
            {data.days.length === 0 ? <T role="note" style={{ padding: 16 }}>暂无可用的逐日预报</T> : null}
            {data.days.map((d, i) => {
              const label = dayLabel(d.date, data.updatedAt, data.place.tz);
              const left = metric === 'temp' ? (d.min - minTemp) / span * 100 : 0;
              const length = metric === 'temp' ? Math.max(6, (d.max - d.min) / span * 100) : (d.pop ?? 0) * 100;
              const popLabel = d.pop === undefined ? '暂缺' : formatPercent(d.pop);
              return (
                <View key={d.date} accessibilityLabel={`${label} ${d.text} 最低 ${Math.round(d.min)}度 最高 ${Math.round(d.max)}度 降水概率 ${popLabel}`} style={{ marginHorizontal: layout.panelPadX, minHeight: 44, paddingVertical: 6, borderTopWidth: i ? stroke.hairline : 0, borderTopColor: c.hairline, flexDirection: 'row', alignItems: 'center', gap: width < 365 ? 6 : 10 }}>
                  <T role={i === 0 ? 'rowTitleCurrent' : 'rowTitle'} style={{ width: 46 * textColumnScale }}>{label}</T>
                  <Icon name={weatherIcon[d.condition]} size={19} color={c.ink2} />
                  <View style={{ flex: 1, height: 6, backgroundColor: c.well, borderRadius: radius.progress, overflow: 'hidden' }}>
                    {i === 0 ? <LinearGradient colors={[c.glow, c.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: `${left}%`, width: `${Math.min(length, 100 - left)}%`, height: '100%', borderRadius: radius.progress }} /> : <View style={{ position: 'absolute', left: `${left}%`, width: `${Math.min(length, 100 - left)}%`, height: '100%', opacity: 0.55, borderRadius: radius.progress, backgroundColor: c.ink3 }} />}
                  </View>
                  {metric === 'temp' ? <><T role="rowValue" tabularNums numberOfLines={1} style={{ width: 44 * textColumnScale, textAlign: 'right' }}>{Math.round(d.min)}°</T><T role="rowTitle" tabularNums numberOfLines={1} style={{ width: 44 * textColumnScale, textAlign: 'right' }}>{Math.round(d.max)}°</T></> : <T role="rowValue" tabularNums style={{ width: 78 * textColumnScale, textAlign: 'right' }}>{popLabel}</T>}
                </View>
              );
            })}
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap, flexDirection: 'row', gap: 10 }}>
          <StatTile label="预报期最热" pairs={[{ n: hottest ? Math.round(hottest.max) : '—', u: '°' }]} note={hottest ? dayLabel(hottest.date, data.updatedAt, data.place.tz) : '暂无数据'} />
          <StatTile label="可能有雨" pairs={[{ n: rainDays, u: '天' }]} note={averageRain === null ? '暂无降水数据' : `日均降水量 ${averageRain.toFixed(1)}\u00a0${data.units === 'metric' ? 'mm' : 'in'}`} />
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <SingleRowPanel
            icon="air"
            title={data.air ? `空气 ${data.air.aqi} ${data.air.category}` : '空气数据暂缺'}
            sub={data.air ? `${data.air.primary ? `首要污染物 ${data.air.primary} · ` : ''}${data.air.scale === 'cn' ? '国标' : '美标'}` : '稍后自动重试'}
            onPress={() => router.push('/')}
          />
        </View>

        {data.insights?.lifeIndices.length ? (
          <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
            <Panel variant="list" padded={false}>
              <View style={{ paddingHorizontal: layout.panelPadX, paddingTop: layout.panelPadY }}><T role="panelTitle">今日生活建议</T></View>
              {data.insights.lifeIndices.map((item, index) => <Row key={item.key} first={index === 0} title={item.title} value={item.description} />)}
            </Panel>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} prefix={formatUpdatedAt(data.updatedAt, data.place.tz, hour12)} />
        </View>
      </ScrollView>
    </View>
  );
}
