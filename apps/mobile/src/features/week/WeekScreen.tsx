/**
 * 多日预报（docs/04 §4）
 * 行高 54 的单行列表；第一行是「今天」，用 ink 与 tint 强调，其余靠层级退后。
 * 行里只放：星期 · 现象 · 图标 · 温度区间；明显降水只在温度右侧补充概率。
 */
import { useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useAdaptiveLayout } from '@/design/adaptive';
import { AdaptiveColumn, AdaptiveColumns } from '@/components/AdaptiveColumns';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, PanelHead, T } from '@/components/primitives';
import { FloatingToolbar, Sheet, toolbarContentTop } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { AlertListRow } from '@/components/AlertListRow';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { dayLabel, formatPercent, formatUpdatedAt } from '@/lib/format';
import { activeAlerts, alertTone, highestAlertLevel, notificationCenterLabel } from '@/lib/alertCenter';
import { useNow } from '@/lib/now';
import { Icon, weatherIcon } from '@/design/icons';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { QuietSkeleton } from '@/features/today/Skeleton';
import { TabHeading } from '@/components/TabHeading';
import { SourceAttribution } from '@/components/SourceAttribution';
import { buildWeekOutlook, temperatureRange } from '@/lib/weekOutlook';
import { withAlpha } from '@/lib/color';

export function WeekScreen() {
  const insets = useSafeAreaInsets();
  const { contentWidth: width, columns, fontScale, navigation } = useAdaptiveLayout({ navigationRail: true });
  const { c } = useTheme();
  const router = useRouter();
  const hour12 = useSettings((state) => state.hour12);
  const placeName = useSettings((state) => state.place.name);
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const sceneRef = useRef<ComponentRef<typeof View>>(null);
  const { data, error, isLoading, refetch, fromSnapshot, isError } = useScreen();
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  if (isError && !data) return <WeatherErrorState city={placeName} error={error} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  if (isLoading || !data) return <QuietSkeleton insets={insets.top} safeBottom={layout.scrollBottomInset + insets.bottom} />;

  const minTemp = Math.min(...data.days.map((d) => d.min));
  const maxTemp = Math.max(...data.days.map((d) => d.max));
  const rowWidth = (width - 2 * layout.pageMarginList - (columns - 1) * layout.panelGap) / columns - 2 * layout.panelPadX;
  const scale = Math.max(1, fontScale);
  const stackedRows = rowWidth < 282 * scale || fontScale > 1.25;
  const outlook = buildWeekOutlook(data.days, now.toISOString(), data.place.tz);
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
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: toolbarContentTop(insets.top), paddingBottom: (navigation === 'rail' ? layout.panelGap * 2 : layout.scrollBottomInset) + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink3} progressViewOffset={toolbarContentTop(insets.top)} />}
      >
        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} />

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18 }}>
          <TabHeading><T role="largeTitle">{data.days.length ? `${data.days.length} 日预报` : '多日预报'}</T></TabHeading>
        </View>
        <AdaptiveColumns columns={columns} style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
          <AdaptiveColumn columns={columns}>
          <Panel variant="list" padded={false} style={{ paddingVertical: 6 }}>
            {data.days.length === 0 ? <T role="note" style={{ padding: 16 }}>暂无多日预报，请稍后下拉刷新。</T> : null}
            {data.days.map((d, i) => {
              const label = dayLabel(d.date, now.toISOString(), data.place.tz);
              const today = label === '今天';
              const date = d.date.slice(5, 10).replace('-', '/');
              const { left, width: length } = temperatureRange(d.min, d.max, minTemp, maxTemp);
              const popLabel = d.pop === undefined ? '暂缺' : formatPercent(d.pop);
              const range = (
                <View style={{ flex: stackedRows ? undefined : 1, flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <T role="rowValue" tabularNums style={{ minWidth: 36 * scale, textAlign: 'right' }}>{Math.round(d.min)}°</T>
                  <View style={{ flex: 1, height: 6, backgroundColor: c.well, borderRadius: radius.progress, overflow: 'hidden' }}>
                    <LinearGradient colors={today ? [c.glow, c.tint] : [c.ink3, c.ink3]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                      style={{ position: 'absolute', left: `${left}%`, width: `${length}%`, height: '100%', borderRadius: radius.progress, opacity: today ? 1 : 0.65 }} />
                  </View>
                  <T role="rowTitle" tabularNums style={{ minWidth: 36 * scale, textAlign: 'right' }}>{Math.round(d.max)}°</T>
                </View>
              );
              return (
                <View key={d.date} accessible
                  accessibilityLabel={`${date} ${label}，${d.text}，降水概率 ${popLabel}，最低 ${Math.round(d.min)} 度，最高 ${Math.round(d.max)} 度`}
                  style={{ marginHorizontal: layout.panelPadX, paddingVertical: 10, borderTopWidth: i ? stroke.hairline : 0,
                    borderTopColor: c.hairline, flexDirection: stackedRows ? 'column' : 'row', alignItems: stackedRows ? 'stretch' : 'center', gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 46 * scale }}>
                      <T role={today ? 'rowTitleCurrent' : 'rowTitle'}>{label}</T>
                      <T role="caption" tabularNums color={c.ink2}>{date}</T>
                    </View>
                    <Icon name={weatherIcon[d.condition]} size={19} color={c.ink2} />
                    <View style={stackedRows ? { flex: 1 } : { width: 72 * scale }}>
                      <T role="rowTitle">{d.text}</T>
                      <T role="caption" tabularNums color={c.ink2}>降水 {popLabel}</T>
                    </View>
                  </View>
                  {range}
                </View>
              );
            })}
          </Panel>
          </AdaptiveColumn>
          <AdaptiveColumn columns={columns}>
            {outlook ? <Panel>
              <PanelHead title="天气趋势" />
              <T role="statement">{outlook.title}</T>
              <T role="note" style={{ marginTop: 6 }}>{outlook.detail}</T>
            </Panel> : null}
            {data.days.some(d => d.uvIndexMax !== undefined) ? <Panel>
              <PanelHead title="每日紫外线指数峰值" />
              {data.days.map(d => (
                <View key={d.date} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
                  <T role="note" tabularNums style={{ flex: 1 }}>{dayLabel(d.date, now.toISOString(), data.place.tz)} · {d.date.slice(5).replace('-', '/')}</T>
                  <T role="rowTitle" tabularNums>{d.uvIndexMax === undefined ? '暂缺' : Math.round(d.uvIndexMax)}</T>
                </View>
              ))}
            </Panel> : null}
          </AdaptiveColumn>
        </AdaptiveColumns>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} prefix={formatUpdatedAt(data.updatedAt, data.place.tz, hour12)} />
        </View>
      </ScrollView>
      <StatusBarVeil />
      <FloatingToolbar
        width={width}
        city={placeName}
        onCityPress={() => router.push('/cities')}
        actions={[
          { icon: 'bell', label: notificationCenterLabel(liveAlerts.length), onPress: openAlerts, color: liveAlerts.length ? accent : c.lgLabel, badge: liveAlerts.length > 0, tint: liveAlerts.length ? withAlpha(accent, 0.28) : undefined },
        ]}
      />
      <Sheet visible={alertsOpen} onClose={() => setAlertsOpen(false)} blurTarget={sceneRef} title="通知中心" summary={liveAlerts.length ? `${liveAlerts.length} 条预警` : data.place.name}>
        <View>
          {liveAlerts.length ? <View>
            {liveAlerts.map((item, index) => <AlertListRow
              key={item.id}
              first={index === 0}
              alert={item}
              timezone={data.place.tz}
              hour12={hour12}
              onPress={() => openAlert(item.id)}
            />)}
          </View> : <View style={{ paddingHorizontal: layout.panelPadX }}><T role="note">{isError || fromSnapshot ? '暂无已保存的有效预警。请刷新天气后确认。' : '当前暂无生效的天气预警。'}</T></View>}
        </View>
      </Sheet>
    </View>
  );
}
