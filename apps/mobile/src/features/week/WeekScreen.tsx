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
import { Panel, PanelHead, Row, T } from '@/components/primitives';
import { Sheet, Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { dayLabel, formatDateTime, formatPercent, formatUpdatedAt } from '@/lib/format';
import { alertLevelText } from '@/lib/alertGuidance';
import { activeAlerts, alertTone, highestAlertLevel, notificationCenterLabel } from '@/lib/alertCenter';
import { useNow } from '@/lib/now';
import { Icon, weatherIcon } from '@/design/icons';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { QuietSkeleton } from '@/features/today/Skeleton';
import { TabHeading } from '@/components/TabHeading';
import { SourceAttribution } from '@/components/SourceAttribution';
import { buildWeekOutlook } from '@/lib/weekOutlook';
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
  const { data, isLoading, refetch, fromSnapshot, isError } = useScreen();
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  if (isError && !data) return <WeatherErrorState city={placeName} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  if (isLoading || !data) return <QuietSkeleton insets={insets.top} safeBottom={layout.scrollBottomInset + insets.bottom} />;

  const minTemp = Math.min(...data.days.map((d) => d.min));
  const maxTemp = Math.max(...data.days.map((d) => d.max));
  const span = maxTemp - minTemp || 1;
  const stackedRows = fontScale > 1.25;
  const textColumnScale = Math.min(1.2, Math.max(1, fontScale));
  const outlook = buildWeekOutlook(data.days, data.updatedAt, data.place.tz);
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
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: (navigation === 'rail' ? layout.panelGap * 2 : layout.scrollBottomInset) + insets.bottom }}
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

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18 }}>
          <TabHeading><T role="largeTitle">{data.days.length} 日预报</T></TabHeading>
        </View>
        <AdaptiveColumns columns={columns} style={{ paddingHorizontal: layout.pageMarginList, marginTop: 14 }}>
          <AdaptiveColumn columns={columns}>
          <Panel variant="list" padded={false} style={{ paddingVertical: 6 }}>
            {data.days.length === 0 ? <T role="note" style={{ padding: 16 }}>这几天的预报还没回来。</T> : null}
            {data.days.map((d, i) => {
              const label = dayLabel(d.date, data.updatedAt, data.place.tz);
              const left = (d.min - minTemp) / span * 100;
              const length = Math.max(6, (d.max - d.min) / span * 100);
              const popLabel = d.pop === undefined ? '暂缺' : formatPercent(d.pop);
              const showPop = d.pop !== undefined && d.pop >= 0.3;
              const rangeBar = (
                <View style={{ flex: 1, height: 6, backgroundColor: c.well, borderRadius: radius.progress, overflow: 'hidden' }}>
                  {i === 0 ? <LinearGradient colors={[c.glow, c.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', left: `${left}%`, width: `${Math.min(length, 100 - left)}%`, height: '100%', borderRadius: radius.progress }} /> : <View style={{ position: 'absolute', left: `${left}%`, width: `${Math.min(length, 100 - left)}%`, height: '100%', opacity: 0.55, borderRadius: radius.progress, backgroundColor: c.ink3 }} />}
                </View>
              );
              if (stackedRows) {
                return (
                  <View
                    key={d.date}
                    accessible
                    accessibilityLabel={`${label} ${d.text} 最低 ${Math.round(d.min)}度 最高 ${Math.round(d.max)}度 降水概率 ${popLabel}`}
                    style={{ marginHorizontal: layout.panelPadX, paddingVertical: 10, borderTopWidth: i ? stroke.hairline : 0, borderTopColor: c.hairline }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <T role={i === 0 ? 'rowTitleCurrent' : 'rowTitle'}>{label}</T>
                        <T role="caption" color={c.ink2} style={{ marginTop: 2 }}>{d.text}</T>
                      </View>
                      <Icon name={weatherIcon[d.condition]} size={19} color={c.ink2} />
                      <T role="rowValue" tabularNums>{Math.round(d.min)}°</T>
                      <T role="rowTitle" tabularNums>{Math.round(d.max)}°</T>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
                      {rangeBar}
                      {showPop ? <T role="caption" color={c.ink2}>降水 {popLabel}</T> : null}
                    </View>
                  </View>
                );
              }
              return (
                <View key={d.date} accessible accessibilityLabel={`${label} ${d.text} 最低 ${Math.round(d.min)}度 最高 ${Math.round(d.max)}度 降水概率 ${popLabel}`} style={{ marginHorizontal: layout.panelPadX, minHeight: 48, paddingVertical: 6, borderTopWidth: i ? stroke.hairline : 0, borderTopColor: c.hairline, flexDirection: 'row', alignItems: 'center', gap: width < 365 ? 6 : 10 }}>
                  <View style={{ width: 64 * textColumnScale }}>
                    <T role={i === 0 ? 'rowTitleCurrent' : 'rowTitle'} numberOfLines={1}>{label}</T>
                    <T role="caption" color={c.ink2} numberOfLines={1} style={{ marginTop: 2 }}>{d.text}</T>
                  </View>
                  <Icon name={weatherIcon[d.condition]} size={19} color={c.ink2} />
                  {rangeBar}
                  <T role="rowValue" tabularNums numberOfLines={1} style={{ width: 40 * textColumnScale, textAlign: 'right' }}>{Math.round(d.min)}°</T>
                  <View style={{ width: 66 * textColumnScale, alignItems: 'flex-end' }}>
                    <T role="rowTitle" tabularNums numberOfLines={1}>{Math.round(d.max)}°</T>
                    {showPop ? <T role="caption" color={c.ink2} numberOfLines={1} style={{ marginTop: 1 }}>降水 {popLabel}</T> : null}
                  </View>
                </View>
              );
            })}
          </Panel>
          </AdaptiveColumn>
          <AdaptiveColumn columns={columns}>
            {outlook ? <Panel>
              <PanelHead title={data.days.length >= 7 ? '这一周' : `这${data.days.length}天`} />
              <T role="statement">{outlook.title}</T>
              <T role="note" style={{ marginTop: 6 }}>{outlook.detail}</T>
            </Panel> : null}
            {data.days.length > 0 && (columns === 2 || data.days.length < 7) ? <Panel>
              <PanelHead title="逐日详情" />
              {data.days.map((d) => <T key={d.date} role="note" style={{ marginTop: 6 }}>{dayLabel(d.date, data.updatedAt, data.place.tz)} · {d.text} · {Math.round(d.min)}°–{Math.round(d.max)}°{d.pop !== undefined ? ` · 降水概率 ${formatPercent(d.pop)}` : ''}{d.uvIndexMax !== undefined ? ` · 紫外线最高 ${Math.round(d.uvIndexMax)}` : ''}</T>)}
            </Panel> : null}
          </AdaptiveColumn>
        </AdaptiveColumns>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} prefix={formatUpdatedAt(data.updatedAt, data.place.tz, hour12)} />
        </View>
      </ScrollView>
      <Sheet visible={alertsOpen} onClose={() => setAlertsOpen(false)} blurTarget={sceneRef} title="通知中心" summary={liveAlerts.length ? `${liveAlerts.length} 条` : '暂无预警'}>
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
          </Panel> : <T role="note">现在没有生效中的天气预警。</T>}
        </View>
      </Sheet>
    </View>
  );
}
