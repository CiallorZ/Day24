/**
 * 多日预报（docs/04 §4）
 * 行高 54 的单行列表；第一行是「今天」，用 ink 与 tint 强调，其余靠层级退后。
 * 行里只放：星期 · 现象 · 图标 · 温度区间；明显降水只在温度右侧补充概率。
 */
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useAdaptiveLayout } from '@/design/adaptive';
import { AdaptiveColumn, AdaptiveColumns } from '@/components/AdaptiveColumns';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { layout, radius, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Panel, PanelHead, T } from '@/components/primitives';
import { Toolbar, toolbarContentTop } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { WeatherToolbar } from '@/components/WeatherToolbar';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { MoreForecastButton } from '@/features/today/ForecastCards';
import { forecastDayName, localDay, formatPercent, formatUpdatedAt } from '@/lib/format';
import { useNow } from '@/lib/now';
import { Icon, weatherIcon } from '@/design/icons';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { QuietSkeleton } from '@/features/today/Skeleton';
import { TabHeading } from '@/components/TabHeading';
import { SourceAttribution } from '@/components/SourceAttribution';
import { buildWeekOutlook, temperatureRange } from '@/lib/weekOutlook';

export function WeekScreen({ extended = false }: { extended?: boolean } = {}) {
  const insets = useSafeAreaInsets();
  const { contentWidth: width, columns, fontScale, navigation } = useAdaptiveLayout({ navigationRail: !extended });
  const { c } = useTheme();
  const router = useRouter();
  const hour12 = useSettings((state) => state.hour12);
  const placeName = useSettings((state) => state.place.name);
  const now = useNow();
  const [refreshing, setRefreshing] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const { data, error, isLoading, refetch, fromSnapshot, isError } = useScreen(extended ? 14 : 7);
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  const back = extended ? () => router.back() : undefined;
  if (isError && !data) return <WeatherErrorState onBack={back} city={placeName} error={error} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  if (isLoading || !data) return <QuietSkeleton onBack={back} insets={insets.top} safeBottom={layout.scrollBottomInset + insets.bottom} />;

  const todayKey = localDay(now, data.place.tz);
  const days = data.days.filter(d => d.date >= todayKey);
  const minTemp = Math.min(...days.map((d) => d.min));
  const maxTemp = Math.max(...days.map((d) => d.max));
  const rowWidth = (width - 2 * layout.pageMarginList - (columns - 1) * layout.panelGap) / columns - 2 * layout.panelPadX;
  const scale = Math.max(1, fontScale);
  const stackedRows = rowWidth < 282 * scale || fontScale > 1.25;
  const outlook = buildWeekOutlook(days, now.toISOString(), data.place.tz, data.units);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" condition={data.current.condition} />
      <ScrollView
        style={{ flex: 1, marginLeft: extended ? insets.left : 0, marginRight: extended ? insets.right : 0 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: (extended || navigation === 'rail' ? layout.panelGap * 2 : layout.scrollBottomInset) + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink3} progressViewOffset={toolbarContentTop(insets.top)} />}
      >
        {extended ? <Toolbar back={() => router.back()} actions={[]} /> : <WeatherToolbar
          width={width} city={placeName} data={data} now={now} hour12={hour12}
          stale={isError || fromSnapshot} open={alertsOpen} onOpenChange={setAlertsOpen}
        />}
        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} />

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <TabHeading><T role="largeTitle">{days.length ? `${days.length} 日预报` : '多日预报'}</T></TabHeading>
            {extended && <T role="note" style={{ marginTop: 6 }}>
              {data.place.name}{days.length > 1 ? ' · ' + days[0]!.date.slice(5).replace('-', '/') + ' – ' + days[days.length - 1]!.date.slice(5).replace('-', '/') : ''}
            </T>}
        </View>
        <AdaptiveColumns columns={columns} style={{ paddingHorizontal: layout.pageMarginList, marginTop: layout.panelGap }}>
          <AdaptiveColumn columns={columns}>
          <Panel variant="list" padded={false} style={{ paddingVertical: 6 }}>
            {days.length === 0 ? <T role="note" style={{ padding: 16 }}>暂无多日预报，请稍后下拉刷新。</T> : null}
            {days.map((d, i) => {
              const label = forecastDayName(d.date, now, data.place.tz);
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
            {!extended && <View style={{ paddingHorizontal: layout.panelPadX, paddingBottom: 8 }}><MoreForecastButton /></View>}
          </Panel>
          </AdaptiveColumn>
          <AdaptiveColumn columns={columns}>
            {outlook ? <Panel>
              <PanelHead title="天气趋势" />
              <T role="statement">{outlook.title}</T>
              <T role="note" style={{ marginTop: 6 }}>{outlook.detail}</T>
            </Panel> : null}
            {days.some(d => d.uvIndexMax !== undefined) ? <Panel>
              <PanelHead title="每日最高紫外线指数" />
              {days.map(d => (
                <View key={d.date} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
                  <T role="note" tabularNums style={{ flex: 1 }}>{forecastDayName(d.date, now, data.place.tz)} · {d.date.slice(5).replace('-', '/')}</T>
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
    </View>
  );
}
