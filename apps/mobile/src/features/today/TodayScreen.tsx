/**
 * 今日（docs/04 §2）
 * 首屏突出当前气温、天气场景和通知中心，后续空气与生活信息向下展开。
 */
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useAdaptiveLayout } from '@/design/adaptive';
import { font } from '@/design/typography';
import { Icon, weatherIcon } from '@/design/icons';
import { Panel, Figure, QuickActions, Row, Stamps, T } from '@/components/primitives';
import { FloatingToolbar, PrimaryButton, toolbarContentTop } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { AlertListRow } from '@/components/AlertListRow';
import { TodayCurve } from './TodayCurve';
import { Sheet } from '@/components/chrome';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { useNow, nowIndexAt } from '@/lib/now';
import { formatClock, formatDateTime } from '@/lib/format';
import { CloudySkeleton } from './Skeleton';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { WeatherMotion } from '@/components/WeatherMotion';
import { TabHeading } from '@/components/TabHeading';
import { WeatherDetailCard } from './WeatherDetails';
import { weatherDetailItems, type WeatherDetailKind } from './weatherDetailItems';
import { InsightCarousel } from '@/components/InsightCarousel';
import { buildSmartInsights, buildUvPlan, uvGuidance, type UvSource } from '@/lib/insights';
import { SourceAttribution } from '@/components/SourceAttribution';
import { resolveTodayHigh } from '@/lib/todayHigh';
import { NoticeTicker } from '@/components/NoticeTicker';
import { buildNoticeTicker } from '@/lib/noticeTicker';
import { AlertTipCard } from '@/components/AlertTipCard';
import { activeAlerts, alertTone, notificationCenterLabel, pickIssueTip } from '@/lib/alertCenter';
import { markAlertTipSeen, readSeenAlertTips } from '@/data/alertTips';
import { WeatherAnalysisCard } from '@/components/WeatherAnalysisCard';
import { buildWeatherAnalysis } from '@/lib/weatherAnalysis';
import { shareAnalysisCard } from '@/lib/shareAnalysis';
import { withAlpha } from '@/lib/color';

export function TodayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { contentWidth: width, availableHeight, columns, fontScale, navigation } = useAdaptiveLayout({ navigationRail: true });
  const compact = width < 365;
  const tightFold = availableHeight < 865;
  const sectionGap = layout.panelGap;
  const heroToPanel = tightFold ? layout.heroToPanelTight : layout.heroToPanel;
  const { c } = useTheme();
  const hour12 = useSettings((state) => state.hour12);
  const aqiScale = useSettings((state) => state.aqiScale);
  const placeName = useSettings((state) => state.place.name);
  const now = useNow();
  const { data, error, isLoading, isError, refetch, fromSnapshot } = useScreen();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [uvOpen, setUvOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [seenTips, setSeenTips] = useState<string[]>([]);
  const [tipReady, setTipReady] = useState(false);
  const listRef = useRef<FlashListRef<WeatherDetailKind>>(null);
  const sceneRef = useRef<ComponentRef<typeof View>>(null);
  const analysisRef = useRef<ComponentRef<typeof View>>(null);
  const refresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  useEffect(() => {
    void readSeenAlertTips().then((ids) => {
      setSeenTips(ids);
      setTipReady(true);
    });
  }, []);

  const todayHours = data?.todayHours ?? data?.hours ?? [];
  const temperatures = useMemo(() => todayHours.map((hour) => hour.temperature), [todayHours]);
  const nowIndex = useMemo(() => nowIndexAt(todayHours, now), [todayHours, now]);

  if (isError && !data) {
    return <WeatherErrorState city={placeName} error={error} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  }

  if (isLoading || !data) {
    return <CloudySkeleton insets={insets.top} safeBottom={12} />;
  }

  const chartW = width - layout.pageMarginHero * 2 - layout.panelPadX * 2;
  const detailWidth = columns === 2 ? (width - layout.panelGap) / 2 : width;
  const today = data.days[0];
  const todayHigh = resolveTodayHigh({
    dailyMax: today?.max,
    currentTemperature: data.current.temperature,
    hours: todayHours,
  });
  const todayLow = todayHours.length ? Math.min(...todayHours.map((hour) => hour.temperature)) : today?.min;
  const peak = data.hours.reduce<(typeof data.hours)[number] | undefined>((best, hour) => hour.pop !== undefined && (!best || hour.pop > (best.pop ?? -1)) ? hour : best, undefined);
  const liveAlerts = activeAlerts(data.alerts, now);
  const tone = alertTone(liveAlerts.reduce<typeof liveAlerts[number]['level'] | null>((best, alert) => {
    const rank = { red: 4, orange: 3, yellow: 2, blue: 1, unknown: 0 };
    if (!best) return alert.level;
    return rank[alert.level] > rank[best] ? alert.level : best;
  }, null));
  const accent = tone === 'blue' ? c.alertBlue : tone === 'yellow' ? c.alertYellow : tone === 'orange' ? c.alertOrange : tone === 'red' ? c.alertRed : c.ink;
  const tip = tipReady ? pickIssueTip(data.alerts, now, new Set(seenTips)) : null;
  const notices = buildNoticeTicker(data, now);
  const analysis = buildWeatherAnalysis(data, `${formatClock(data.updatedAt, data.place.tz, hour12)} 更新`);
  const openAlert = (id: string) => {
    setAlertsOpen(false);
    router.push({ pathname: '/alert/[id]', params: { id } });
  };
  const openAlerts = () => setAlertsOpen(true);
  const dismissTip = (id: string) => {
    setSeenTips((current) => current.includes(id) ? current : [...current, id]);
    void markAlertTipSeen(id);
  };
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
    peakPop: peak?.pop, uvIndex: data.current.uvIndex, aqi: data.air?.aqi, units: data.units,
  });
  const detailItems = weatherDetailItems(data);
  const scrollToAir = () => {
    const index = detailItems.indexOf('air');
    if (index >= 0) {
      void listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0,
        // FlashList 的 viewOffset 正数会把目标继续往上推；取负值才能让卡片顶边停在工具栏下方。
        viewOffset: -toolbarContentTop(insets.top),
      });
    }
  };
  const quickActions = [
    ...(data.air ? [{ key: 'air', icon: 'air' as const, label: '空气质量', accessibilityLabel: '空气质量，查看详情', accent: data.air.aqi >= 100, onPress: scrollToAir }] : []),
    { key: 'rain', icon: 'umbrella' as const, label: '逐时天气', accessibilityLabel: '逐时天气，查看未来气温与降水', onPress: () => router.push('/hourly') },
    { key: 'sun', icon: 'sunrise' as const, label: '日出日落', onPress: () => router.push('/sun') },
    { key: 'analysis', icon: 'chart' as const, label: '天气分析', accessibilityLabel: '天气分析', onPress: () => setAnalysisOpen(true) },
  ];
  const toolbarActions = [
    { icon: 'bell' as const, label: notificationCenterLabel(liveAlerts.length), onPress: openAlerts, color: liveAlerts.length ? accent : c.lgLabel, badge: liveAlerts.length > 0, tint: liveAlerts.length ? withAlpha(accent, 0.28) : undefined },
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
        renderItem={({ item }) => <WeatherDetailCard kind={item} data={data} width={detailWidth} hour12={hour12} aqiScale={aqiScale} />}
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: toolbarContentTop(insets.top), paddingBottom: (navigation === 'rail' ? layout.panelGap : layout.scrollBottomInset) + insets.bottom }}
        numColumns={columns}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.ink3} progressViewOffset={toolbarContentTop(insets.top)} />}
        ListHeaderComponent={<>
        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} />

        {tip ? (
          <AlertTipCard
            alert={tip}
            opensCenter={liveAlerts.length > 1}
            onOpen={() => {
              dismissTip(tip.id);
              if (liveAlerts.length > 1) setAlertsOpen(true);
              else openAlert(tip.id);
            }}
            onDismiss={() => dismissTip(tip.id)}
          />
        ) : null}

        <View style={[styles.hero, tightFold && { marginTop: 14 }]} accessible accessibilityLabel={`现在 ${Math.round(data.current.temperature)} 度，${data.current.text}，体感 ${Math.round(data.current.feelsLike)} 度。${notices[0]?.text ?? ''}`}>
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
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <WeatherMotion condition={data.current.condition} width={artWidth} active={!uvOpen && !alertsOpen && !analysisOpen} />
            </View>
          </View>
          <View style={{ marginTop: 6 }}>
            <NoticeTicker items={notices} />
          </View>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: heroToPanel }}>
          <Panel variant="hero">
            {todayHours.length > 0 ? (
              <TodayCurve
                key={data.place.tz + todayHours[0]!.at}
                hours={todayHours}
                timezone={data.place.tz}
                hour12={hour12}
                fontScale={fontScale}
                summary={todayLow !== undefined ? `${Math.round(todayLow)}° – ${Math.round(todayHigh.value)}°` : undefined}
                values={temperatures}
                nowIndex={nowIndex}
                width={chartW}
                height={tightFold ? 82 : 96}
                accessibilityLabel={`今日温度曲线，最低 ${Math.round(todayLow ?? todayHigh.value)} 度，最高 ${Math.round(todayHigh.value)} 度，现在 ${Math.round(data.current.temperature)} 度。`}
              />
            ) : <T role="note">今日气温 · 逐时数据暂缺</T>}
            <Stamps
              items={[
                { label: uvPlan.stampLabel, value: uvPlan.value === undefined ? '暂缺' : String(Math.round(uvPlan.value)), accent: planUvValue !== undefined && planUvValue >= 6, onPress: () => setUvOpen(true), accessibilityHint: '查看防晒建议' },
                { label: todayHigh.hour ? `最高 ${formatClock(todayHigh.hour.at, data.place.tz, hour12)}` : '今日最高', value: `${Math.round(todayHigh.value)}°` },
              ]}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: sectionGap }}>
          <QuickActions items={quickActions} />
        </View>

        {smartInsights.length ? <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: sectionGap }}>
          <InsightCarousel items={smartInsights} onAction={(insight) => insight.id === 'air' ? scrollToAir() : router.push('/hourly')} />
        </View> : null}

        </>}
        ListFooterComponent={
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} prefix={`${formatClock(data.updatedAt, data.place.tz, hour12)} 更新`} />
        </View>
        }
      />
      </View>
      <StatusBarVeil />
      <FloatingToolbar
        width={width}
        city={placeName}
        onCityPress={() => router.push('/cities')}
        actions={toolbarActions}
      />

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
            <T role="rowTitle">这一带暂时没有紫外线数据。</T>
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

      <Sheet visible={alertsOpen} onClose={() => setAlertsOpen(false)} blurTarget={sceneRef} title="通知中心" summary={liveAlerts.length ? `${liveAlerts.length} 条预警` : data.place.name}>
        <View>
          {liveAlerts.length ? (
            <View>
              {liveAlerts.map((item, index) => <AlertListRow
                key={item.id}
                first={index === 0}
                alert={item}
                timezone={data.place.tz}
                hour12={hour12}
                onPress={() => openAlert(item.id)}
              />)}
            </View>
          ) : (
            <View style={{ paddingHorizontal: layout.panelPadX }}><T role="note">{isError || fromSnapshot ? '暂无已保存的有效预警。请刷新天气后确认。' : '当前暂无生效的天气预警。'}</T></View>
          )}
        </View>
      </Sheet>

      <Sheet visible={analysisOpen} onClose={() => setAnalysisOpen(false)} blurTarget={sceneRef} title="天气分析" summary={data.place.name}>
        <View style={{ paddingHorizontal: 20 }}>
          <View ref={analysisRef} collapsable={false}>
            <WeatherAnalysisCard analysis={analysis} />
          </View>
          <View style={{ marginTop: 16 }}>
            <PrimaryButton
              label={sharing ? '正在准备…' : '分享'}
              icon="share"
              disabled={sharing}
              onPress={() => {
                setSharing(true);
                void shareAnalysisCard(analysisRef, `${analysis.location} · ${analysis.headline}。${analysis.slogan}`).finally(() => setSharing(false));
              }}
            />
          </View>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: layout.pageMarginHero, marginTop: 22 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
