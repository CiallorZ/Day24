/**
 * 逐时（docs/04 §3）
 * 只回答一个问题：接下来会发生什么。曲线、降水、未来风和抽样细节各司其职。
 */
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAdaptiveLayout } from '@/design/adaptive';
import { AdaptiveColumn, AdaptiveColumns } from '@/components/AdaptiveColumns';
import { WeatherText, type HourPoint } from '@day24/contract';
import { compassZh } from '@day24/core';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, PanelHead, T } from '@/components/primitives';
import { toolbarContentTop } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { WeatherToolbar } from '@/components/WeatherToolbar';
import { SixHourRow } from '@/components/SixHourRow';
import { HourInspector } from './HourInspector';
import { RainPanel } from './RainPanel';
import { Curve, Dial } from '@/components/charts';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { firstForecastIndex, temperatureIndex, forecastAxis, forecastTime, forecastWindow, temperatureAccessibilityLabel } from '@/lib/forecastWindow';
import { nowIndexAt, useNow } from '@/lib/now';
import { formatClock, formatWind } from '@/lib/format';
import { tidyNarrative } from '@/lib/insights';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { QuietSkeleton } from '@/features/today/Skeleton';
import { TabHeading } from '@/components/TabHeading';
import { SourceAttribution } from '@/components/SourceAttribution';

function TemperaturePanel({ hours, width, nowIndex, labels, time, summary }: {
  hours: HourPoint[]; width: number; nowIndex: number; labels: string[];
  time: (at: string) => string; summary?: string;
}) {
  const [selected, select] = useState<number | null>(null);
  const values = useMemo(() => hours.map(hour => hour.temperature), [hours]);
  const peak = values.indexOf(Math.max(...values));
  const index = selected ?? peak;
  const hour = hours[index];
  const reading = hour && (selected === null
    ? time(hour.at) + ' · 最高 ' + Math.round(hour.temperature) + '°'
    : time(hour.at) + ' · ' + WeatherText[hour.condition] + ' ' + Math.round(hour.temperature) + '°');
  return (
    <Panel variant="hero">
      <PanelHead title={hours.length ? '未来 ' + hours.length + ' 小时气温' : '逐时气温'} separateSummary summary={reading} />
      {summary && hours.length ? <T role="note" style={{ marginBottom: 10 }}>{summary}</T> : null}
      {hours.length > 1 ? (
        <HourInspector label={temperatureAccessibilityLabel(values)!} reading={reading} count={hours.length}
          index={index} select={select} inspect={x => select(temperatureIndex(x, width, hours.length))}>
          <Curve values={values} nowIndex={nowIndex} selectedIndex={selected ?? undefined} width={width} height={96} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            {labels.map((label, i) => <T key={label} role={i === 0 ? 'axisCurrent' : 'axis'}>{label}</T>)}
          </View>
        </HourInspector>
      ) : <T role="note">{hours.length ? '仅有一个时段的气温数据。' : '暂无逐时气温数据。'}</T>}
      {hours.length > 1 ? <T role="caption" style={{ marginTop: 8 }}>按住曲线滑动，查看各时段气温。</T> : null}
    </Panel>
  );
}

export function HourlyScreen() {
  const insets = useSafeAreaInsets();
  const { contentWidth: width, columns, navigation, fontScale } = useAdaptiveLayout({ navigationRail: true });
  const chartWidth = columns === 2 ? (width - layout.pageMarginList * 2 - layout.panelGap) / 2 : width - layout.pageMarginList * 2;
  const { c } = useTheme();
  const router = useRouter();
  const hour12 = useSettings((state) => state.hour12);
  const placeName = useSettings((state) => state.place.name);
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const { data, error, isLoading, refetch, fromSnapshot, isError } = useScreen();
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  const nowIndex = useMemo(() => (data ? nowIndexAt(data.hours, now) : 0), [data, now]);
  const hours = useMemo(() => data?.hours ?? [], [data?.hours]);
  const startIndex = firstForecastIndex(hours, now);
  const { upcoming, details } = useMemo(() => forecastWindow(hours, startIndex), [hours, startIndex]);
  if (isError && !data) return <WeatherErrorState city={placeName} error={error} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  if (isLoading || !data) return <QuietSkeleton insets={insets.top} safeBottom={layout.scrollBottomInset + insets.bottom} />;

  const chartW = chartWidth - layout.panelPadX * 2;
  const bottomInset = navigation === 'rail' ? layout.panelGap * 2 : layout.scrollBottomInset;
  const start = upcoming[0] ? formatClock(upcoming[0].at, data.place.tz, hour12) : '';
  const labels = forecastAxis(upcoming.length, chartW, fontScale, start);
  const localTime = (at: string) => forecastTime(at, now, data.place.tz, hour12);
  const windWindow = upcoming.slice(0, 12);
  const windPeak = windWindow.reduce<(typeof hours)[number] | undefined>((best, hour) => {
    if (hour.windDirection === undefined || !Number.isFinite(hour.windSpeed)) return best;
    return !best || hour.windSpeed > best.windSpeed ? hour : best;
  }, undefined);
  const windDirection = windPeak?.windDirection ?? data.current.wind.degree;
  const windSpeed = windPeak?.windSpeed ?? data.current.wind.speed;
  const windCompass = windPeak?.windDirection !== undefined ? compassZh(windPeak.windDirection) : data.current.wind.compass;
  const summary = tidyNarrative(data.insights?.hourlySummary, data.place.name, data.current.text);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" condition={data.current.condition} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: bottomInset + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink3} progressViewOffset={toolbarContentTop(insets.top)} />}
      >
        <WeatherToolbar
          width={width} city={placeName} data={data} now={now} hour12={hour12}
          stale={isError || fromSnapshot} open={alertsOpen} onOpenChange={setAlertsOpen}
        />
        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} />

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
            <TabHeading><T role="largeTitle">逐时</T></TabHeading>
        </View>
        <AdaptiveColumns columns={columns} style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <AdaptiveColumn columns={columns}>
            <TemperaturePanel key={data.place.lat + ',' + data.place.lon + upcoming[0]?.at} hours={upcoming} width={chartW}
              nowIndex={Math.max(0, nowIndex - startIndex)} labels={labels} time={localTime} summary={summary || undefined} />
            <RainPanel key={data.place.tz + upcoming[0]?.at} hours={upcoming} width={chartW} labels={labels} time={localTime} />
          </AdaptiveColumn>
          <AdaptiveColumn columns={columns}>
            <Panel>
              <PanelHead
                title={windPeak ? '风力预报' : '当前风况'}
                summary={windPeak ? `${localTime(windPeak.at)} 最强` : `当前 ${formatWind(windSpeed, data.units)}`}
              />
              <View style={{ alignItems: 'center', marginTop: 2 }}>
                <Dial size={Math.min(chartW, 108)} direction={windDirection} label={windCompass} sublabel={formatWind(windSpeed, data.units)} />
              </View>
            </Panel>
            {details.length > 0 && <Panel variant="list" padded={false}>
              <View style={{ paddingHorizontal: layout.panelPadX, paddingTop: layout.panelPadY }}><T role="panelTitle">每 6 小时预报</T></View>
              {details.map((hour, index) => (
                <SixHourRow
                  key={hour.at}
                  first={index === 0}
                  hour={hour}
                  unit={data.units}
                  localTime={localTime}
                />
              ))}
            </Panel>}
          </AdaptiveColumn>
        </AdaptiveColumns>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} />
        </View>
      </ScrollView>
      <StatusBarVeil />
    </View>
  );
}
