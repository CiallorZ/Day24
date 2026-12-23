/**
 * 今日（docs/04 §2）
 * 首屏突出当前气温、天气场景和紧急通知，后续空气与生活信息向下展开。
 * 正文拥有独立滚动区域，顶部安全区与底部导航不覆盖内容。
 */
import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { FlashList } from '@shopify/flash-list';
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
import { aqiAdvice, formatClock, formatDateTime } from '@/lib/format';
import { withAlpha } from '@/lib/color';
import { CloudySkeleton } from './Skeleton';
import { WeatherDataState } from '@/components/WeatherDataState';
import { WeatherMotion } from '@/components/WeatherMotion';
import { TabHeading } from '@/components/TabHeading';
import { WeatherDetailCard } from './WeatherDetails';
import { weatherDetailItems } from './weatherDetailItems';
import { InsightCarousel } from '@/components/InsightCarousel';
import { buildHeroLine, buildSmartInsights, uvGuidance } from '@/lib/insights';
import { tapLight } from '@/lib/haptics';
import { SourceAttribution } from '@/components/SourceAttribution';
import { useReducedMotion } from 'react-native-reanimated';
import { alertLevelText } from '@/lib/alertGuidance';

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
  const { data, isLoading, isError, refetch, isFetching, fromSnapshot } = useScreen();
  const [airOpen, setAirOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [uvOpen, setUvOpen] = useState(false);
  const [weatherReplay, setWeatherReplay] = useState(0);
  const reducedMotion = useReducedMotion();
  const openAir = useCallback(() => setAirOpen(true), []);

  const todayHours = data?.todayHours ?? data?.hours ?? [];
  const temperatures = useMemo(() => todayHours.map((hour) => hour.temperature), [todayHours]);
  const nowIndex = useMemo(() => nowIndexAt(todayHours, now), [todayHours, now]);

  if (isError && !data) {
    return (
      <View style={{ flex: 1 }}>
        <Atmosphere variant="scenic" />
        <View style={{ flex: 1, paddingTop: insets.top, paddingHorizontal: layout.pageMarginHero }}>
          <Toolbar city={placeName} onCityPress={() => router.push('/cities')} actions={[]} />
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <T role="statement">没拿到天气</T>
            <T role="note" style={{ marginTop: 8 }}>检查网络后再试一次，或手动换个城市。</T>
          </View>
          <View style={{ paddingBottom: layout.scrollBottomInset + insets.bottom }}>
            <Pressable accessibilityRole="button" onPress={() => void refetch()} style={{ minHeight: layout.primaryButtonHeight, alignItems: 'center', justifyContent: 'center', backgroundColor: c.glow, borderRadius: radius.capsule }}>
              <T role="button">重试</T>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (isLoading || !data) {
    return <CloudySkeleton insets={insets.top} safeBottom={12} />;
  }

  const chartW = width - layout.pageMarginHero * 2 - layout.panelPadX * 2;
  const maxTemp = Math.max(data.current.temperature, ...todayHours.map((h) => h.temperature));
  const hottestHour = todayHours.find((h) => h.temperature === maxTemp);
  const today = data.days[0];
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
  const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: data.place.tz });
  const peakTime = peak ? `${dateFormat.format(new Date(peak.at)) === dateFormat.format(now) ? '' : '明日 '}${formatClock(peak.at, data.place.tz, hour12)}` : '';
  const heroLine = buildHeroLine({
    now, timezone: data.place.tz, feelsLike: data.current.feelsLike, temperature: data.current.temperature,
    minTemp: today?.min ?? data.current.temperature, maxTemp: today?.max ?? data.current.temperature,
    summary: data.insights?.summary, placeName: data.place.name, conditionText: data.current.text, upcoming: data.hours,
  });
  const statement = heroLine.text;
  const shareWeather = () => void Share.share({ message: `${data.place.name} ${Math.round(data.current.temperature)}° ${data.current.text} · ${statement}` });
  const temperature = Math.round(data.current.temperature);
  const artWidth = Math.min(156, Math.max(90, (width - layout.pageMarginHero * 2) * 0.43));
  const figureSize = compact || fontScale > 1.35 ? 'panel' : 'hero';
  const nextDay = data.days[1];
  const uv = data.current.uvIndex;
  const uvPeak = data.days[0]?.uvIndexMax;
  const localClock = new Intl.DateTimeFormat('en-GB', { timeZone: data.place.tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  // 日落后当前紫外线必然接近 0，这时用户要规划的是明天，改用明日最高值给出建议
  const afterSunset = localClock >= data.sun.sunset || localClock < data.sun.sunrise;
  const tomorrowUv = data.days[1]?.uvIndexMax;
  const planningTomorrow = afterSunset && tomorrowUv !== undefined;
  const planUv = planningTomorrow ? tomorrowUv : uv;
  const planLabel = planningTomorrow ? '明日最高' : '现在';
  const planGuidance = planUv === undefined ? undefined : uvGuidance(planUv);
  const smartInsights = buildSmartInsights({
    now, timezone: data.place.tz, minTemp: today?.min ?? data.current.temperature, maxTemp: today?.max ?? data.current.temperature,
    feelsLike: data.current.feelsLike, upcoming: data.hours, humidity: data.current.humidity,
    nextDayPop: nextDay?.pop ?? peak?.pop, nextDayMin: nextDay?.min, nextDayMax: nextDay?.max, nextDayText: nextDay?.text,
    peakPop: peak?.pop, peakLabel: peakTime || undefined, aqi: data.air?.aqi, uvIndex: data.current.uvIndex, alertTitle: alert?.title,
  });
  const detailItems = weatherDetailItems(data);


  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="scenic" condition={data.current.condition} />
      <FlashList
        data={detailItems}
        maxItemsInRecyclePool={0}
        keyExtractor={(item) => item}
        getItemType={(item) => item}
        renderItem={({ item }) => <WeatherDetailCard kind={item} data={data} width={width} onAir={openAir} />}
        style={{ marginTop: insets.top }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingBottom: layout.scrollBottomInset + insets.bottom }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} tintColor={c.ink3} />}
        ListHeaderComponent={<>
        <Toolbar
          city={placeName}
          onCityPress={() => router.push('/cities')}
          actions={[
            { icon: 'bell', label: '天气提醒', onPress: () => router.push('/settings') },
          ]}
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
              <WeatherMotion key={`${data.current.condition}-${weatherReplay}`} condition={data.current.condition} width={artWidth} active={!airOpen && !uvOpen && !alertsOpen} />
            </Pressable>
          </View>
          <T role="statement" numberOfLines={1} style={{ marginTop: 6 }}>{statement}</T>
          <T role="note" numberOfLines={1} style={{ marginTop: 3 }}>
            {heroLine.detail ?? `体感 ${Math.round(data.current.feelsLike)}°`}
          </T>
        </View>

        {/* 温度面板：96–104pt 高的曲线 + 两枚 stamp，无坐标轴 */}
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: heroToPanel }}>
          <Panel variant="hero">
            <PanelHead title="今日气温" summary={today ? `${Math.round(today.min)}° – ${Math.round(today.max)}°` : undefined} />
            {todayHours.length > 0 ? <Curve values={temperatures} nowIndex={nowIndex} width={chartW} height={tightFold ? 82 : 96} accessibilityLabel={`今日温度曲线，最低 ${Math.round(Math.min(...todayHours.map((hour) => hour.temperature)))} 度，最高 ${Math.round(maxTemp)} 度，现在 ${Math.round(data.current.temperature)} 度。`} /> : <T role="note">暂无逐时温度</T>}
            <Stamps
              items={[
                { label: planningTomorrow ? '明日紫外线' : '紫外线', value: planUv === undefined ? '暂缺' : String(Math.round(planUv)), accent: planUv !== undefined && planUv >= 6, onPress: () => setUvOpen(true) },
                { label: hottestHour ? `最高 ${formatClock(hottestHour.at, data.place.tz, hour12)}` : '最高', value: `${Math.round(maxTemp)}°` },
              ]}
            />
          </Panel>
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: sectionGap }}>
          <QuickActions
            items={[
              { key: 'air', icon: 'air', label: data.air ? `空气 ${data.air.aqi}` : '空气质量', accent: true, onPress: openAir },
              { key: 'rain', icon: 'umbrella', label: '降水提醒', onPress: () => router.push('/hourly') },
              { key: 'uv', icon: 'uv', label: planUv === undefined ? '紫外线' : `紫外线 ${Math.round(planUv)}`, accent: planUv !== undefined && planUv >= 6, onPress: () => setUvOpen(true) },
              { key: 'share', icon: 'share', label: '分享', onPress: shareWeather },
            ]}
          />
        </View>

        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: sectionGap }}>
          <InsightCarousel items={smartInsights} onAction={(insight) => {
            if (insight.action === 'hourly') router.push('/hourly');
            else if (insight.action === 'alert' && alert) openAlerts();
            else if (insight.action === 'uv') setUvOpen(true);
            else setAirOpen(true);
          }} />
        </View>

        </>}
        ListFooterComponent={
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <SourceAttribution data={data} prefix={`${formatClock(data.updatedAt, data.place.tz, hour12)} 更新`} />
        </View>
        }
      />

      {/* 紫外线详情：防晒建议，并保留日出日落入口 */}
      <Sheet
        visible={uvOpen}
        onClose={() => setUvOpen(false)}
        title="紫外线"
        summary={planGuidance && planUv !== undefined ? `${planLabel} ${Math.round(planUv)} · ${planGuidance.level}` : undefined}
      >
        <View style={{ paddingHorizontal: 20 }}>
          {planGuidance && planUv !== undefined ? (
            <>
              <Figure size="panel" pairs={[{ n: Math.round(planUv), u: 'UVI', animate: true }]} />
              <T role="statement" style={{ marginTop: 4 }}>{planGuidance.advice}</T>
            </>
          ) : (
            <T role="rowTitle">这一带暂未提供紫外线数据</T>
          )}
          {uvPeak !== undefined || tomorrowUv !== undefined ? <View style={{ marginTop: 14 }}>
            {uvPeak !== undefined ? <Row first title="今日最高" value={`${Math.round(uvPeak)} · ${uvGuidance(uvPeak).level}`} /> : null}
            {tomorrowUv !== undefined ? <Row first={uvPeak === undefined} title="明日最高" value={`${Math.round(tomorrowUv)} · ${uvGuidance(tomorrowUv).level}`} /> : null}
          </View> : null}
          <Panel variant="list" padded={false} style={{ marginTop: 14 }}>
            <Row icon="sunrise" title="查看日出日落" chevron onPress={() => { setUvOpen(false); router.push('/sun'); }} />
          </Panel>
          <View style={{ marginTop: 18 }}>
            <PrimaryButton label="好" onPress={() => setUvOpen(false)} />
          </View>
        </View>
      </Sheet>

      {/* 空气质量详情 */}
      <Sheet
        visible={airOpen}
        onClose={() => setAirOpen(false)}
        title="空气质量"
        summary={data.air ? `${data.air.category} · ${data.air.scale === 'cn' ? '国标' : '美标'}` : '暂无'}
      >
        <View style={{ paddingHorizontal: 20 }}>
          {data.air ? (
            <>
              <Figure size="panel" pairs={[{ n: data.air.aqi, u: 'AQI', animate: true }]} />
              <T role="note" style={{ marginTop: 4 }}>
                {aqiAdvice(data.air.aqi)}
              </T>
              <T role="caption" style={{ marginTop: 4 }}>监测数据 {formatDateTime(data.air.at, data.place.tz, hour12)}</T>
              <View style={{ marginTop: 14 }}>
                {data.air.pollutants.map((p, i) => (
                  <Row
                    key={p.key}
                    first={i === 0}
                    title={p.key.replace('pm2_5', 'PM2.5').toUpperCase()}
                    value={`${p.value} ${p.unit}`}
                  />
                ))}
              </View>
            </>
          ) : (
            <T role="rowTitle">这一带暂未覆盖监测站</T>
          )}
          {data.air ? <View style={{ marginTop: 18 }}><PrimaryButton label="好" onPress={() => setAirOpen(false)} /></View> : null}
        </View>
      </Sheet>

      <Sheet visible={alertsOpen} onClose={() => setAlertsOpen(false)} title="天气预警" summary={`${data.alerts.length} 条`}>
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
