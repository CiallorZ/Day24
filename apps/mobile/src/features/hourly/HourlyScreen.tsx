/**
 * 逐时（docs/04 §3）
 * 只回答一个问题：接下来会发生什么。曲线、降水、未来风和抽样细节各司其职。
 */
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAdaptiveLayout } from '@/design/adaptive';
import { AdaptiveColumn, AdaptiveColumns } from '@/components/AdaptiveColumns';
import { compassZh } from '@day24/core';
import { WeatherText } from '@day24/contract';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, PanelHead, Row, T } from '@/components/primitives';
import { Sheet, Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { RainPanel } from './RainPanel';
import { Curve, Dial } from '@/components/charts';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { forecastAxis, forecastTime, forecastWindow } from '@/lib/forecastWindow';
import { nowIndexAt, useNow } from '@/lib/now';
import { formatClock, formatDateTime, formatPercent, formatPrecipAmount, formatTemp, formatWind } from '@/lib/format';
import { alertLevelText } from '@/lib/alertGuidance';
import { activeAlerts, alertTone, highestAlertLevel, notificationCenterLabel } from '@/lib/alertCenter';
import { tidyNarrative } from '@/lib/insights';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { QuietSkeleton } from '@/features/today/Skeleton';
import { TabHeading } from '@/components/TabHeading';
import { SourceAttribution } from '@/components/SourceAttribution';
import { weatherIcon } from '@/design/icons';
import { withAlpha } from '@/lib/color';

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
  const sceneRef = useRef<ComponentRef<typeof View>>(null);
  const { data, isLoading, refetch, fromSnapshot, isError } = useScreen();
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  const nowIndex = useMemo(() => (data ? nowIndexAt(data.hours, now) : 0), [data, now]);
  const hours = useMemo(() => data?.hours ?? [], [data?.hours]);
  const startIndex = Math.floor(nowIndex);
  const { upcoming, details } = useMemo(() => forecastWindow(hours, startIndex), [hours, startIndex]);
  const temperatures = useMemo(() => upcoming.map((hour) => hour.temperature), [upcoming]);
  if (isError && !data) return <WeatherErrorState city={placeName} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  if (isLoading || !data) return <QuietSkeleton insets={insets.top} safeBottom={layout.scrollBottomInset + insets.bottom} />;

  const chartW = chartWidth - layout.panelPadX * 2;
  const bottomInset = navigation === 'rail' ? layout.panelGap * 2 : layout.scrollBottomInset;
  const start = upcoming[0] ? formatClock(upcoming[0].at, data.place.tz, hour12) : '';
  const labels = forecastAxis(upcoming.length, chartW, fontScale, start);
  const localTime = (at: string) => forecastTime(at, now, data.place.tz, hour12);
  const temperaturePeak = upcoming.reduce<(typeof hours)[number] | undefined>((best, hour) => !best || hour.temperature > best.temperature ? hour : best, undefined);
  const windWindow = upcoming.slice(0, 12);
  const windPeak = windWindow.reduce<(typeof hours)[number] | undefined>((best, hour) => {
    if (hour.windDirection === undefined || !Number.isFinite(hour.windSpeed)) return best;
    return !best || hour.windSpeed > best.windSpeed ? hour : best;
  }, undefined);
  const windDirection = windPeak?.windDirection ?? data.current.wind.degree;
  const windSpeed = windPeak?.windSpeed ?? data.current.wind.speed;
  const windCompass = windPeak?.windDirection !== undefined ? compassZh(windPeak.windDirection) : data.current.wind.compass;
  const summary = tidyNarrative(data.insights?.hourlySummary, data.place.name, data.current.text);
  const openAlert = (id: string) => {
    setAlertsOpen(false);
    router.push({ pathname: '/alert/[id]', params: { id } });
  };
  const liveAlerts = activeAlerts(data.alerts, now);
  const tone = alertTone(highestAlertLevel(data.alerts, now));
  const accent = tone === 'blue' ? c.alertBlue : tone === 'yellow' ? c.alertYellow : tone === 'orange' ? c.alertOrange : tone === 'red' ? c.alertRed : c.ink;
  const openAlerts = () => setAlertsOpen(true);

  return (
    <View ref={sceneRef} collapsable={false} style={{ flex: 1 }}>
      <Atmosphere variant="quiet" condition={data.current.condition} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: bottomInset + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink3} progressViewOffset={insets.top} />}
      >
        <Toolbar
          city={placeName}
          onCityPress={() => router.push('/cities')}
          actions={[
            { icon: 'bell', label: notificationCenterLabel(liveAlerts.length), onPress: openAlerts, color: liveAlerts.length ? accent : c.lgLabel, badge: liveAlerts.length > 0, tint: liveAlerts.length ? withAlpha(accent, 0.28) : undefined },
          ]}
        />
        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} />

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
            <TabHeading><T role="largeTitle">逐时</T></TabHeading>
        </View>
        <AdaptiveColumns columns={columns} style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
          <AdaptiveColumn columns={columns}>
            <Panel variant="hero">
              <PanelHead title={upcoming.length ? `未来 ${upcoming.length} 小时气温` : '逐时气温'} summary={temperaturePeak ? `${localTime(temperaturePeak.at)} · 最高 ${Math.round(temperaturePeak.temperature)}°` : undefined} />
              {summary ? <T role="note" style={{ marginBottom: 10 }}>{summary}</T> : null}
              {hours.length ? <Curve values={temperatures} nowIndex={nowIndex % 1} width={chartW} height={96} accessibilityLabel={`未来${upcoming.length}小时温度，最低 ${Math.round(Math.min(...temperatures))} 度，最高 ${Math.round(Math.max(...temperatures))} 度`} /> : <T role="note">暂无逐时气温数据。</T>}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>{labels.map((label, i) => <T key={i} role={i === 0 ? 'axisCurrent' : 'axis'}>{label}</T>)}</View>
            </Panel>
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
                <Row
                  key={hour.at}
                  first={index === 0}
                  icon={weatherIcon[hour.condition]}
                  title={localTime(hour.at)}
                  sub={`${WeatherText[hour.condition]} · 降水量 ${hour.precipMm === undefined ? '暂缺' : formatPrecipAmount(hour.precipMm, data.units)} · 湿度 ${hour.humidity !== undefined ? formatPercent(hour.humidity) : '暂缺'} · 紫外线 ${hour.uvIndex === undefined ? '暂缺' : Math.round(hour.uvIndex)}`}
                  value={formatTemp(hour.temperature, data.units)}
                />
              ))}
            </Panel>}
          </AdaptiveColumn>
        </AdaptiveColumns>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} />
        </View>
      </ScrollView>
      <Sheet visible={alertsOpen} onClose={() => setAlertsOpen(false)} blurTarget={sceneRef} title="通知中心" summary={liveAlerts.length ? `${liveAlerts.length} 条预警` : data.place.name}>
        <View style={{ paddingHorizontal: 20 }}>
          {liveAlerts.length ? <Panel variant="list" padded={false}>
            {liveAlerts.map((item, index) => <Row
              key={item.id}
              first={index === 0}
              icon="bell"
              title={item.title}
              sub={`${alertLevelText(item.level)}预警 · ${formatDateTime(item.issuedAt, data.place.tz, hour12)}`}
              chevron
              onPress={() => openAlert(item.id)}
            />)}
          </Panel> : <T role="note">{isError || fromSnapshot ? '暂无已保存的有效预警。请刷新天气后确认。' : '当前暂无生效的天气预警。'}</T>}
        </View>
      </Sheet>
    </View>
  );
}
