/**
 * 逐时（docs/04 §3）
 * 只回答一个问题：接下来会发生什么。所以一条曲线 + 一个风向盘 + 一个结论句，没有行列表。
 */
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, PanelHead, Row, Segmented, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { Bars, Curve, Dial } from '@/components/charts';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { nowIndexAt, useNow } from '@/lib/now';
import { formatClock, formatPercent, formatWind, formatWindFull } from '@/lib/format';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { TabHeading } from '@/components/TabHeading';
import { SourceAttribution } from '@/components/SourceAttribution';

type Metric = 'temp' | 'pop' | 'wind';

export function HourlyScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);
  const { c } = useTheme();
  const router = useRouter();
  const hour12 = useSettings((state) => state.hour12);
  const placeName = useSettings((state) => state.place.name);
  const now = useNow();
  const { data, isLoading, isFetching, refetch, fromSnapshot, isError } = useScreen();
  const [metric, setMetric] = useState<Metric>('temp');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offsets = useRef<Record<Metric, number>>({ temp: 0, pop: 0, wind: 0 });

  const nowIndex = useMemo(() => (data ? nowIndexAt(data.hours, now) : 0), [data, now]);
  const hours = useMemo(() => data?.hours ?? [], [data?.hours]);
  const temperatures = useMemo(() => hours.map((hour) => hour.temperature), [hours]);
  if (isError && !data) return <WeatherErrorState city={placeName} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  if (isLoading || !data) return <View style={{ flex: 1 }}><Atmosphere variant="quiet" /></View>;

  const chartW = width - layout.pageMarginList * 2 - layout.panelPadX * 2;
  const labels = [0, 12, 24, 36, hours.length - 1].map((i) => (hours[i] ? formatClock(hours[i]!.at, data.place.tz, hour12) : ''));
  const temperaturePeak = hours.reduce<(typeof hours)[number] | undefined>((best, hour) => !best || hour.temperature > best.temperature ? hour : best, undefined);
  const probabilities = hours.flatMap((hour) => hour.pop === undefined ? [] : [hour.pop]);
  const peakPop = probabilities.length ? Math.max(...probabilities) : undefined;
  const peakAt = peakPop === undefined ? undefined : hours.find((h) => h.pop === peakPop);
  const hasCompleteProbabilities = hours.length > 0 && probabilities.length === hours.length;
  const wind = data.current.wind;

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" condition={data.current.condition} />
      <ScrollView
        ref={scroll}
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

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
            <TabHeading><T role="largeTitle">逐时</T></TabHeading>
            <View style={{ marginTop: 10 }}>
              <Segmented
                items={[
                  { key: 'temp', label: '气温' },
                  { key: 'pop', label: '降水' },
                  { key: 'wind', label: '风' },
                ]}
                value={metric}
                onChange={(next) => {
                  setMetric(next);
                  scroll.current?.scrollTo({ y: next === 'temp' ? 0 : Math.max(0, offsets.current[next]), animated: true });
                }}
              />
            </View>

        </View>
        <View onLayout={(e) => { offsets.current.temp = e.nativeEvent.layout.y; }} style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
          <Panel variant="hero">
            <PanelHead title={`未来 ${hours.length} 小时气温`} summary={temperaturePeak ? `${Math.round(temperaturePeak.temperature)}° 最高 · ${formatClock(temperaturePeak.at, data.place.tz, hour12)}` : undefined} />
            {data.insights?.hourlySummary ? <T role="note" style={{ marginBottom: 10 }}>{data.insights.hourlySummary}</T> : null}
            {hours.length ? <Curve values={temperatures} nowIndex={nowIndex} width={chartW} height={96} accessibilityLabel={`未来${hours.length}小时温度，最低 ${Math.round(Math.min(...temperatures))} 度，最高 ${Math.round(Math.max(...temperatures))} 度`} /> : <T role="note">暂无逐时气温</T>}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{labels.map((label, i) => <T key={i} role="axis">{label}</T>)}</View>
          </Panel>
        </View>
        <View onLayout={(e) => { offsets.current.pop = e.nativeEvent.layout.y; }} style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <Panel>
            <PanelHead title="降水概率" summary={peakAt && peakPop !== undefined ? `${formatClock(peakAt.at, data.place.tz, hour12)} 前后 ${formatPercent(peakPop)}` : undefined} />
            {hasCompleteProbabilities ? <Bars values={hours.filter((_, i) => i % 4 === 0).map((h) => Math.round(h.pop! * 100))} width={chartW} height={74} nowIndex={nowIndex / 4} labels={labels} nowLabel={0} /> : <T role="note">{hours.length ? '部分时段降水概率暂缺' : '暂无降水数据'}</T>}
          </Panel>
        </View>
        <View onLayout={(e) => { offsets.current.wind = e.nativeEvent.layout.y; }} style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <Panel>
            <PanelHead title="风" summary={`${formatWindFull(wind.compass, wind.scale)} · 当前 ${formatWind(wind.speed, data.units)}`} />
            <View style={{ alignItems: 'center', marginTop: 2 }}>
              <Dial
                size={Math.min(chartW, 94)}
                direction={wind.degree}
                label={wind.compass}
                sublabel={formatWind(wind.speed, data.units)}
              />
            </View>
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <Panel variant="list" padded={false}>
            <View style={{ paddingHorizontal: layout.panelPadX, paddingTop: layout.panelPadY }}><T role="panelTitle">未来天气变化</T></View>
            {hours.filter((_, index) => index % 6 === 0).slice(0, 8).map((hour, index) => (
              <Row key={hour.at} first={index === 0} title={formatClock(hour.at, data.place.tz, hour12)} sub={`降水 ${hour.pop === undefined ? '暂缺' : formatPercent(hour.pop)} · 湿度 ${hour.humidity !== undefined ? formatPercent(hour.humidity) : '暂无'} · 紫外线 ${hour.uvIndex === undefined ? '暂缺' : Math.round(hour.uvIndex)}`} value={`${Math.round(hour.temperature)}°`} />
            ))}
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} />
        </View>
      </ScrollView>
    </View>
  );
}
