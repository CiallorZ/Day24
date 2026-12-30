/**
 * 今日（docs/04 §2）
 * 首屏突出当前气温、天气场景和通知中心，后续空气与生活信息向下展开。
 */
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, RefreshControl, StyleSheet, View } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { useAdaptiveLayout } from '@/design/adaptive';
import { GlassPressable } from '@/components/glass';
import { Icon } from '@/design/icons';
import { Figure, QuickActions, Row, T } from '@/components/primitives';
import { PrimaryButton, Sheet, toolbarContentTop } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { useTodayDockScroll } from '@/lib/useTodayDockScroll';
import { WeatherToolbar } from '@/components/WeatherToolbar';
import { TodayCurve } from './TodayCurve';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { useNow, nowIndexAt } from '@/lib/now';
import { formatClock } from '@/lib/format';
import { CloudySkeleton } from './Skeleton';
import { WeatherDataState, WeatherErrorState } from '@/components/WeatherDataState';
import { WeatherHorizon } from '@/components/WeatherLandscape';
import { WeatherMotion } from '@/components/WeatherMotion';
import { solarReading } from '@/lib/sunDetail';
import { WeatherDetailCard } from './WeatherDetails';
import { createRadarVisibility } from '@/lib/radar';
import { WeatherPager } from './WeatherPager';
import { travelInsights, weatherDetailItems, type WeatherDetailKind } from './weatherDetailItems';
import { InsightCarousel } from '@/components/InsightCarousel';
import { buildSmartInsights, buildUvPlan, uvGuidance, type UvSource } from '@/lib/insights';
import { SourceAttribution } from '@/components/SourceAttribution';
import { resolveTodayHigh } from '@/lib/todayHigh';
import { activeAlerts } from '@/lib/alertCenter';
import { DailyCard, HourlyCard, WarningCard } from './ForecastCards';
import { localDay } from '@/lib/format';
import { forecastTop, rainNotice, rainWindow } from './homeForecast';
import { MetricGrid } from './MetricGrid';
import { WeatherAnalysisCard } from '@/components/WeatherAnalysisCard';
import { buildWeatherAnalysis } from '@/lib/weatherAnalysis';
import { shareWeatherCard } from '@/lib/shareAnalysis';

type HomeCard = 'advice' | WeatherDetailKind | 'days' | 'hours' | 'rain' | 'metrics' | 'actions';

export function TodayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { contentWidth: width, availableHeight, columns, fontScale, navigation } = useAdaptiveLayout({ navigationRail: true });
  const compact = width < 365;
  const tightFold = availableHeight < 865;
  const sectionGap = layout.panelGap;
  const { c } = useTheme();
  const hour12 = useSettings((state) => state.hour12);
  const aqiScale = useSettings((state) => state.aqiScale);
  const placeId = useSettings((state) => state.place.id);
  const placeName = useSettings((state) => state.nearbyLabel ?? state.place.name);
  const now = useNow();
  const { data, error, isLoading, isError, refetch, fromSnapshot, enriching } = useScreen();
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [uvOpen, setUvOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const weatherVisibility = useRef<((visible: boolean) => void) | null>(null);
  const radarVisibility = useMemo(createRadarVisibility, []);
  const heroBottom = useRef(300);
  const listRef = useRef<FlashListRef<HomeCard>>(null);
  const onTodayScroll = useTodayDockScroll(listRef, !!data && navigation === 'bar', placeId, heroBottom, weatherVisibility);
  const shareCardRef = useRef<ComponentRef<typeof View>>(null);
  const sceneRef = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    weatherVisibility.current?.(true);
    setAlertsOpen(false);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [placeId]);

  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };

  const todayHours = useMemo(() => {
    if (!data) return [];
    const day = localDay(now, data.place.tz);
    const source = day === localDay(new Date(data.updatedAt), data.place.tz) ? data.todayHours ?? data.hours : data.hours;
    const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: data.place.tz });
    const today = formatter.format(now);
    return source.filter(hour => formatter.format(new Date(hour.at)) === today);
  }, [data, now]);
  const temperatures = useMemo(() => todayHours.map((hour) => hour.temperature), [todayHours]);
  const nowIndex = useMemo(() => nowIndexAt(todayHours, now), [todayHours, now]);

  if (isError && !data) {
    return <WeatherErrorState city={placeName} error={error} onCityPress={() => router.push('/cities')} onRetry={() => void refetch()} />;
  }

  if (isLoading || !data) {
    return <CloudySkeleton insets={insets.top} safeBottom={12} />;
  }

  const detailWidth = (width - 2 * layout.pageMarginHero - (columns - 1) * sectionGap) / columns;
  const chartW = detailWidth - 2 * layout.panelPadX;
  const day = localDay(now, data.place.tz);
  const today = data.days.find(d => d.date === day);
  const todayHigh = resolveTodayHigh({
    dailyMax: today?.max,
    currentTemperature: data.current.temperature,
    hours: todayHours,
  });
  const todayLow = today?.min ?? (todayHours.length ? Math.min(...todayHours.map((hour) => hour.temperature)) : undefined);
  const warning = activeAlerts(data.alerts, now)[0];
  const rain = rainWindow(data, now);
  const analysis = buildWeatherAnalysis(data, `${formatClock(data.updatedAt, data.place.tz, hour12)} 更新`);
  const temperature = Math.round(data.current.temperature);
  const figureSize = compact || fontScale > 1.25 || String(temperature).length >= 3 ? 'panel' : 'hero';
  const artWidth = Math.min(310, (width - 2 * layout.pageMarginHero) * (String(temperature).length > 2 ? 0.52 : 0.60));
  const nextDay = data.days.find(d => d.date > day);
  const uvNow = data.current.uvIndex;
  const todayUvPeak = today?.uvIndexMax;
  const tomorrowUv = nextDay?.uvIndexMax;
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
    nextDayPop: nextDay?.pop, nextDayMin: nextDay?.min, nextDayMax: nextDay?.max, nextDayText: nextDay?.text,
    uvIndex: data.current.uvIndex, aqi: data.air?.aqi, units: data.units,
  });
  const advice = fromSnapshot || isError ? [] : travelInsights(data, now, smartInsights);
  const detailItems: HomeCard[] = ['days', ...(advice.length ? ['advice' as const] : []), 'hours', 'rain', 'metrics', 'life', 'actions',
    ...weatherDetailItems(data).filter(kind => kind !== 'life')];
  const notice = !warning && !fromSnapshot && !isError ? rainNotice(rain, data) : null;
  const headerHeight = forecastTop(availableHeight, navigation === 'rail' ? layout.panelGap : layout.scrollBottomInset);
  const night = solarReading(data, now, hour12).night ?? (data.current.condition === 'clearNight');
  const scrollToAir = () => {
    const index = detailItems.indexOf('air');
    if (index >= 0) {
      void listRef.current?.scrollToIndex({
        index,
        animated: true,
        viewPosition: 0,
        viewOffset: insets.top + layout.panelGap,
      });
    }
  };
  const quickActions = [
    ...(data.air ? [{ key: 'air', icon: 'air' as const, label: '空气质量', accessibilityLabel: '空气质量，查看详情', accent: data.air.aqi >= 100, onPress: scrollToAir }] : []),
    { key: 'rain', icon: 'umbrella' as const, label: '逐时天气', accessibilityLabel: '逐时天气，查看未来气温与降水', onPress: () => router.push('/hourly') },
    { key: 'sun', icon: 'sunrise' as const, label: '日出日落', onPress: () => router.push('/sun') },
    { key: 'analysis', icon: 'share' as const, label: '天气分享', accessibilityLabel: '天气分享', onPress: () => setAnalysisOpen(true) },
  ];

  const renderCard = (item: HomeCard) => {
    switch (item) {
      case 'days': return <DailyCard data={data} now={now} />;
      case 'advice':
        return <InsightCarousel key={placeId} items={advice} onAction={item => {
          if (item.action === 'air') scrollToAir();
          else router.push(item.action === 'week' ? '/week' : '/hourly');
        }} />;
      case 'hours': return <HourlyCard data={data} now={now} hour12={hour12} dry={rain.dry} />;
      case 'rain':
        return (
          <WeatherPager visibility={radarVisibility} key={data.place.lat + ',' + data.place.lon} data={data} now={now} rain={rain} hour12={hour12}>
            {todayHours.length > 0 ? (
              <TodayCurve
                key={data.place.tz + todayHours[0]!.at}
                hours={todayHours}
                timezone={data.place.tz}
                hour12={hour12}
                fontScale={fontScale}
                values={temperatures}
                nowIndex={nowIndex}
                width={chartW}
                height={tightFold ? 82 : 96}
                accessibilityLabel={`今日温度曲线，最低 ${Math.round(todayLow ?? todayHigh.value)} 度，最高 ${Math.round(todayHigh.value)} 度，现在 ${Math.round(data.current.temperature)} 度。`}
              />
            ) : <T role="note">逐时气温暂缺</T>}
          </WeatherPager>
        );
      case 'metrics': return <MetricGrid data={data} now={now} hour12={hour12} onUv={() => setUvOpen(true)} onSun={() => router.push('/sun')} />;
      case 'actions':
        return <View style={{ gap: sectionGap }}>
          <QuickActions items={quickActions} />
        </View>;
      default: return <WeatherDetailCard kind={item} data={data} width={detailWidth} hour12={hour12} aqiScale={aqiScale} />;
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View ref={sceneRef} collapsable={false} style={{ flex: 1 }}>
      <Atmosphere variant="scenic" isNight={night} condition={data.current.condition} />
      <FlashList
        ref={listRef}
        data={detailItems}
        onViewableItemsChanged={radarVisibility.onViewableItemsChanged}
        maxItemsInRecyclePool={4}
        keyExtractor={(item) => item}
        getItemType={(item) => item}
        renderItem={({ item }) => (
          <View style={{ width: detailWidth, alignSelf: 'center', marginBottom: sectionGap }}>{renderCard(item)}</View>
        )}
        onScroll={onTodayScroll}
        scrollEventThrottle={16}
        masonry={columns === 2}
        optimizeItemArrangement={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ width: columns === 2 ? width - layout.pageMarginHero * 2 + sectionGap : width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: (navigation === 'rail' ? layout.panelGap : layout.scrollBottomInset) + insets.bottom }}
        numColumns={columns}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing && !enriching} onRefresh={refresh} colors={[c.tint]} progressBackgroundColor={c.canvas} tintColor={c.tint} progressViewOffset={toolbarContentTop(insets.top)} />}
        ListHeaderComponent={<View style={{ width, minHeight: headerHeight, alignSelf: 'center' }}>
        <WeatherToolbar
          width={width} city={placeName} data={data} now={now} hour12={hour12}
          stale={isError || fromSnapshot} open={alertsOpen} onOpenChange={setAlertsOpen}
        />
        <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} showRefresh={!refreshing && !enriching} />

        <View onLayout={({ nativeEvent: { layout: box } }) => {
          // 仅按实况区域判断可见性，预警、降水提示和首屏留白不延长动画运行时间。
          heroBottom.current = insets.top + box.y + box.height;
        }} style={[styles.hero, { paddingTop: Math.max(8, Math.min(48, (headerHeight - 300) * 0.22)) }]}>
          <View pointerEvents="none" style={styles.horizon}>
            <WeatherHorizon width={width} isNight={night} />
          </View>
          <View style={styles.heroRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T role="statement" color={c.ink2}>{data.current.text}</T>
              <Figure size={figureSize} pairs={[{ n: temperature, u: '°' }]} />
            </View>
            <WeatherMotion isNight={night} condition={data.current.condition} width={artWidth} visibilityRef={weatherVisibility} active={!uvOpen && !alertsOpen && !analysisOpen} />
          </View>
          <View style={styles.summary}>
            <T role="rowValue" tabularNums color={c.ink}>{today ? '最高 ' + Math.round(todayHigh.value) + '°' : '今日预报暂缺'}{!today || todayLow === undefined ? '' : '   最低 ' + Math.round(todayLow) + '°'}</T>
            {data.air && <GlassPressable accessibilityLabel={'空气质量' + data.air.category + '，指数 ' + data.air.aqi}
              onPress={scrollToAir} style={styles.air}>
              <Icon name="air" size={18} color={c.lgLabel} />
              <T role="callout" tabularNums color={c.lgLabel}>空气{data.air.category} {data.air.aqi}</T>
            </GlassPressable>}
          </View>
        </View>
        <View style={{ flexGrow: 1, minHeight: layout.panelGap }} />
        {warning || notice ? (
          <View style={{ paddingHorizontal: layout.pageMarginHero, marginBottom: sectionGap }}>
            {warning ? <WarningCard alert={warning} now={now} /> : (
              <GlassPressable accessibilityLabel={notice + '，查看降水雷达'} onPress={() => router.push('/radar')}
                style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: layout.panelPadX, minHeight: layout.controlMinTarget + 12 }}>
                <Icon name="rain" size={22} color={c.alertBlue} />
                <T role="rowTitle" style={{ flex: 1 }}>{notice}</T>
                <T role="caption" color={c.ink2}>降水雷达</T>
                <Icon name="chevron" size={14} color={c.ink2} />
              </GlassPressable>
            )}
          </View>
        ) : null}
        </View>}
        ListFooterComponent={
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 6 }}>
          <SourceAttribution data={data} prefix={`${formatClock(data.updatedAt, data.place.tz, hour12)} 更新`} />
        </View>
        }
      />
      </View>
      <StatusBarVeil />

      <Sheet
        visible={uvOpen}
        onClose={() => setUvOpen(false)}
        blurTarget={sceneRef}
        title="紫外线"
        summary={planGuidance && planUvValue !== undefined ? `${uvPlan.label} · ${planGuidance.level}` : undefined}
      >
        <View style={{ paddingHorizontal: layout.pageMarginHero }}>
          {planGuidance && planUvValue !== undefined ? (
            <>
              <Figure size="panel" pairs={[{ n: planUvValue, u: 'UVI', animate: true }]} />
              <T role="statement" style={{ marginTop: 4 }}>{planGuidance.advice}</T>
              {uvPlan.note ? <T role="note" style={{ marginTop: 6 }}>{uvPlan.note}</T> : null}
            </>
          ) : (
            <T role="rowTitle">这一带暂时没有紫外线数据。</T>
          )}
          <View style={{ marginTop: layout.panelGap }}>
            {[
              { source: 'now' as UvSource, label: '现在', value: uvNow },
              { source: 'todayMax' as UvSource, label: '今日最高', value: todayUvPeak },
              { source: 'tomorrowMax' as UvSource, label: '明日最高', value: tomorrowUv },
            ].filter((item): item is { source: UvSource; label: string; value: number } => item.value !== undefined && item.source !== uvPlan.source).map((item, index) => (
              <Row key={item.label} first={index === 0} title={item.label} value={`${Math.round(item.value)} · ${uvGuidance(Math.round(item.value)).level}`} />
            ))}
          </View>
        </View>
      </Sheet>

      <Sheet visible={analysisOpen} onClose={() => setAnalysisOpen(false)} blurTarget={sceneRef} title="天气分享" summary={data.place.name}>
        <View style={{ paddingHorizontal: layout.pageMarginHero }}>
          <View ref={shareCardRef} collapsable={false}>
            <WeatherAnalysisCard analysis={analysis} />
          </View>
          <View style={{ marginTop: layout.panelPadY }}>
            <PrimaryButton
              label={sharing ? '正在生成…' : '分享天气卡片'}
              icon="share"
              disabled={sharing}
              onPress={() => {
                setSharing(true);
                void shareWeatherCard(shareCardRef, `${analysis.location} · ${analysis.headline}。 ${analysis.advice}`)
                  .catch(error => {
                    console.warn('生成天气卡片失败', error);
                    Alert.alert('天气卡片暂未生成', '请稍后再试。');
                  }).finally(() => setSharing(false));
              }}
            />
          </View>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: layout.pageMarginHero, paddingBottom: layout.panelPadX },
  horizon: { position: 'absolute', left: 0, bottom: -76 },
  heroRow: { flexDirection: 'row', alignItems: 'center' },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 4 },
  air: { minHeight: layout.controlMinTarget, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
});
