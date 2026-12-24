/**
 * 今日（docs/04 §2）
 * 首屏突出当前气温、天气场景和紧急通知，后续空气与生活信息向下展开。
 * 正文拥有独立滚动区域，顶部安全区与底部导航不覆盖内容。
 */
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, RefreshControl, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { Icon, weatherIcon } from '@/design/icons';
import { Panel, PanelHead, Figure, QuickActions, Row, Stamps, T } from '@/components/primitives';
import { PrimaryButton, Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { Curve } from '@/components/charts';
import { Sheet } from '@/components/chrome';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { useNow, nowIndexAt } from '@/lib/now';
import { formatClock, formatDateTime } from '@/lib/format';
import { withAlpha } from '@/lib/color';
import { CloudySkeleton } from './Skeleton';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { WeatherMotion } from '@/components/WeatherMotion';
import { TabHeading } from '@/components/TabHeading';
import { WeatherDetailCard } from './WeatherDetails';
import { weatherDetailItems, type WeatherDetailKind } from './weatherDetailItems';
import { InsightCarousel } from '@/components/InsightCarousel';
import { buildHeroLine, buildSmartInsights, buildUvPlan, uvGuidance, type UvSource } from '@/lib/insights';
import { tapLight } from '@/lib/haptics';
import { SourceAttribution } from '@/components/SourceAttribution';
import { StatusBarVeil } from '@/components/Immersive';
import { useReducedMotion } from 'react-native-reanimated';
import { alertLevelText } from '@/lib/alertGuidance';
import { resolveTodayHigh } from '@/lib/todayHigh';

export function TodayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight, fontScale } = useWindowDimensions();
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);
  const compact = width < 365;
  const tightFold = windowHeight - insets.top - insets.bottom < 865;
  const sectionGap = layout.panelGap;
  const heroToPanel = tightFold ? layout.heroToPanelTight : layout.heroToPanel;
  const { c } = useTheme();
  const hour12 = useSettings((state) => state.hour12);
  const placeName = useSettings((state) => state.place.name);
  const now = useNow();
  const { data, isLoading, isError, refetch, fromSnapshot } = useScreen();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [uvOpen, setUvOpen] = useState(false);
  const [weatherReplay, setWeatherReplay] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const reducedMotion = useReducedMotion();
  const listRef = useRef<FlashListRef<WeatherDetailKind>>(null);
  const sceneRef = useRef<ComponentRef<typeof View>>(null);
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  const todayHours = data?.todayHours ?? data?.hours ?? [];
  const temperatures = useMemo(() => todayHours.map((hour) => hour.temperature), [todayHours]);
  const nowIndex = useMemo(() => nowIndexAt(todayHours, now), [todayHours, now]);

  if (isError && !data) {
    return <WeatherErrorState city={placeName} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  }

  if (isLoading || !data) {
    return <CloudySkeleton insets={insets.top} safeBottom={12} />;
  }

  const chartW = width - layout.pageMarginHero * 2 - layout.panelPadX * 2;
  const today = data.days[0];
  const todayHigh = resolveTodayHigh({
    dailyMax: today?.max,
    currentTemperature: data.current.temperature,
    hours: todayHours,
  });
  const peak = data.hours.reduce<(typeof data.hours)[number] | undefined>((best, hour) => hour.pop !== undefined && (!best || hour.pop > (best.pop ?? -1)) ? hour : best, undefined);
  const alert = data.alerts[0];
  const openAlert = (id: string) => {
    setAlertsOpen(false);
    router.push({ pathname: '/alert/[id]', params: { id } });
  };
  const openAlerts = () => {
    if (data.alerts.length > 1) setAlertsOpen(true);
    else if (alert) openAlert(alert.id);
  };
  const heroLine = buildHeroLine({
    feelsLike: data.current.feelsLike, temperature: data.current.temperature,
    summary: data.insights?.summary, placeName: data.place.name, conditionText: data.current.text,
  });
  const statement = heroLine.text;
  const shareWeather = () => void Share.share({ message: `${data.place.name} ${Math.round(data.current.temperature)}° ${data.current.text} · ${statement}` });
  const temperature = Math.round(data.current.temperature);
  const artWidth = Math.min(156, Math.max(90, (width - layout.pageMarginHero * 2) * 0.43));
  const figureSize = compact || fontScale > 1.35 ? 'panel' : 'hero';
  const nextDay = data.days[1];
  const uvNow = data.current.uvIndex;
  const todayUvPeak = data.days[0]?.uvIndexMax;
  const tomorrowUv = data.days[1]?.uvIndexMax;
  const uvPlan = buildUvPlan({
    now,
    timezone: data.place.tz,
    sunrise: data.sun.sunrise,
    sunset: data.sun.sunset,
    current: uvNow,
    todayMax: todayUvPeak,
    tomorrowMax: tomorrowUv,
  });
  const planUv = uvPlan.value;
  const planUvValue = planUv === undefined ? undefined : Math.round(planUv);
  const planGuidance = planUvValue === undefined ? undefined : uvGuidance(planUvValue);
  const smartInsights = buildSmartInsights({
    now, timezone: data.place.tz, minTemp: today?.min ?? data.current.temperature, maxTemp: today?.max ?? data.current.temperature,
    feelsLike: data.current.feelsLike, upcoming: data.hours, humidity: data.current.humidity,
    nextDayPop: nextDay?.pop ?? peak?.pop, nextDayMin: nextDay?.min, nextDayMax: nextDay?.max, nextDayText: nextDay?.text,
    peakPop: peak?.pop, uvIndex: data.current.uvIndex,
  });
  const detailItems = weatherDetailItems(data);
  const scrollToAir = () => {
    const index = detailItems.indexOf('air');
    if (index >= 0) void listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0 });
  };
  const quickActions = [
    ...(data.air ? [{ key: 'air', icon: 'air' as const, label: '空气质量', accessibilityLabel: '空气质量，查看详情', accent: data.air.aqi >= 100, onPress: scrollToAir }] : []),
    { key: 'rain', icon: 'umbrella' as const, label: '降水详情', onPress: () => router.push('/hourly') },
    { key: 'sun', icon: 'sunrise' as const, label: '日出日落', onPress: () => router.push('/sun') },
    { key: 'share', icon: 'share' as const, label: '分享', onPress: shareWeather },
  ];
  const toolbarActions = [
    { icon: 'settings' as const, label: '设置', onPress: () => router.push('/settings') },
    ...(data.alerts.length ? [{ icon: 'bell' as const, label: '天气预警', onPress: openAlerts }] : []),
  ];


  return (
    <View style={{ flex: 1 }}>
      <View ref={sceneRef} collapsable={false} style={{ flex: 1 }}>
      <Atmosphere variant="scenic" condition={data.current.condition} />
      <FlashList
        ref={listRef}
        data={detailItems}
        maxItemsInRecyclePool={0}
        keyExtractor={(item) => item}
        getItemType={(item) => item}
        renderItem={({ item }) => <WeatherDetailCard kind={item} data={data} width={width} hour12={hour12} />}
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: layout.scrollBottomInset + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink3} progressViewOffset={insets.top} />}
        ListHeaderComponent={<>
        <Toolbar
          city={placeName}
          onCityPress={() => router.push('/cities')}
          actions={toolbarActions}
        />

        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} />

        {alert ? (
          <Pressable accessibilityRole="button" accessibilityLabel={data.alerts.length > 1 ? `查看全部 ${data.alerts.length} 条天气预警` : `${alert.title}，查看预警详情`} onPress={openAlerts}>
          <View style={[styles.ribbon, { backgroundColor: withAlpha(c.error, 0.12) }]}>
            <Icon name="bell" size={16} color={c.error} />
            <T role="caption" color={c.error} style={{ marginLeft: 8, flex: 1 }}>{alert.title}{data.alerts.length > 1 ? ` · 另有 ${data.alerts.length - 1} 条` : ''}</T>
            <Icon name="chevron" size={15} color={c.error} />
          </View>
          </Pressable>
        ) : null}

        {/* hero：城市已在工具栏，这里只留「现在」与现象 */}
        <View style={[styles.hero, tightFold && { marginTop: 14 }]} accessible accessibilityLabel={`现在 ${Math.round(data.current.temperature)} 度，${data.current.text}，体感 ${Math.round(data.current.feelsLike)} 度。${statement}`}>
          <View style={styles.heroRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <TabHeading style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon name={weatherIcon[data.current.condition]} size={18} color={c.ink2} />
                  <Text style={[font('eyebrow'), { color: c.ink2, flexShrink: 1 }]}>现在 · {data.current.text}</Text>
                </View>
              </TabHeading>
              <Figure size={figureSize} pairs={[{ n: temperature, u: '°' }]} />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`重播${data.current.text}动效`} onPress={() => { if (!reducedMotion) setWeatherReplay((value) => value + 1); void tapLight(); }} style={({ pressed }) => ({ opacity: pressed ? 0.82 : 1, transform: [{ scale: pressed && !reducedMotion ? 0.97 : 1 }] })}>
              <WeatherMotion key={`${data.current.condition}-${weatherReplay}`} condition={data.current.condition} width={artWidth} active={!uvOpen && !alertsOpen} />
            </Pressable>
          </View>
          <T role="statement" numberOfLines={1} style={{ marginTop: 6 }}>{statement}</T>
          {heroLine.detail ? <T role="note" numberOfLines={1} style={{ marginTop: 3 }}>{heroLine.detail}</T> : null}
        </View>

        {/* 温度面板：96–104pt 高的曲线 + 两枚 stamp，无坐标轴 */}
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: heroToPanel }}>
          <Panel variant="hero">
            <PanelHead title="今日气温" summary={today ? `${Math.round(today.min)}° – ${Math.round(today.max)}°` : undefined} />
            {todayHours.length > 0 ? <Curve values={temperatures} nowIndex={nowIndex} width={chartW} height={tightFold ? 82 : 96} accessibilityLabel={`今日温度曲线，最低 ${Math.round(Math.min(...todayHours.map((hour) => hour.temperature)))} 度，最高 ${Math.round(todayHigh.value)} 度，现在 ${Math.round(data.current.temperature)} 度。`} /> : <T role="note">今天的逐时气温还没回来，先看下面的天气细节。</T>}
            <Stamps
              items={[
                { label: uvPlan.stampLabel, value: uvPlan.value === undefined ? '暂缺' : String(Math.round(uvPlan.value)), accent: planUvValue !== undefined && planUvValue >= 6, onPress: () => setUvOpen(true), accessibilityHint: '查看防晒建议' },
                { label: todayHigh.hour ? `最高 ${formatClock(todayHigh.hour.at, data.place.tz, hour12)}` : '今日最高', value: `${Math.round(todayHigh.value)}°` },
              ]}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: sectionGap }}>
          <QuickActions
            items={quickActions}
          />
        </View>

        {smartInsights.length ? <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: sectionGap }}>
          <InsightCarousel items={smartInsights} onAction={() => router.push('/hourly')} />
        </View> : null}

        </>}
        ListFooterComponent={
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} coverage={data.insights?.coverage} prefix={`${formatClock(data.updatedAt, data.place.tz, hour12)} 更新`} />
        </View>
        }
      />
      <StatusBarVeil />
      </View>

      {/* 紫外线详情：防晒建议，并保留日出日落入口 */}
      <Sheet
        visible={uvOpen}
        onClose={() => setUvOpen(false)}
        blurTarget={sceneRef}
        title="紫外线"
        summary={planGuidance && planUvValue !== undefined ? `${uvPlan.label} ${planUvValue} · ${planGuidance.level}` : undefined}
      >
        <View style={{ paddingHorizontal: 20 }}>
          {planGuidance && planUvValue !== undefined ? (
            <>
              <Figure size="panel" pairs={[{ n: planUvValue, u: 'UVI', animate: true }]} />
              <T role="statement" style={{ marginTop: 4 }}>{planGuidance.advice}</T>
              {uvPlan.note ? <T role="note" style={{ marginTop: 6 }}>{uvPlan.note}</T> : null}
            </>
          ) : (
            <T role="rowTitle">这一带暂时没有紫外线数据，先按天气现象安排出行。</T>
          )}
          <View style={{ marginTop: 14 }}>
            {[
              { source: 'now' as UvSource, label: '现在', value: uvNow },
              { source: 'todayMax' as UvSource, label: '今日最高', value: todayUvPeak },
              { source: 'tomorrowMax' as UvSource, label: '明日最高', value: tomorrowUv },
            ].filter((item): item is { source: UvSource; label: string; value: number } => item.value !== undefined && item.source !== uvPlan.source).map((item, index) => (
              <Row key={item.label} first={index === 0} title={item.label} value={`${Math.round(item.value)} · ${uvGuidance(Math.round(item.value)).level}`} />
            ))}
          </View>
          <View style={{ marginTop: 18 }}>
            <PrimaryButton label="好" onPress={() => setUvOpen(false)} />
          </View>
        </View>
      </Sheet>

      <Sheet visible={alertsOpen} onClose={() => setAlertsOpen(false)} blurTarget={sceneRef} title="天气预警" summary={`${data.alerts.length} 条`}>
        <View style={{ paddingHorizontal: 20 }}>
          <Panel variant="list" padded={false}>
            {data.alerts.map((item, index) => <Row
              key={item.id}
              first={index === 0}
              icon="bell"
              title={item.title}
              sub={`${alertLevelText(item.level)}预警 · ${formatDateTime(item.issuedAt, data.place.tz, hour12)}`}
              chevron
              onPress={() => openAlert(item.id)}
            />)}
          </Panel>
        </View>
      </Sheet>

    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: layout.pageMarginHero, marginTop: 22 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ribbon: {
    marginHorizontal: layout.pageMarginList,
    marginTop: 12,
    minHeight: 36,
    paddingVertical: 6,
    borderRadius: radius.ribbon, // 唯一允许的小圆角：ribbon
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
});
