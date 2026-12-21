/**
 * 今日（docs/04 §2）
 * 结构固定：工具栏 → hero → 温度面板 → 四宫格 → 单行面板 → 署名。
 * 一屏之内不滚动也成立；852 高度上滚动不超过一屏半。
 */
import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import Animated, { Easing, FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, motion, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { Icon, weatherIcon } from '@/design/icons';
import { Panel, PanelHead, Figure, QuickActions, Row, SingleRowPanel, Stamps, T } from '@/components/primitives';
import { Toolbar } from '@/components/chrome';
import { Atmosphere } from '@/components/Atmosphere';
import { Curve } from '@/components/charts';
import { Sheet } from '@/components/chrome';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { useNow, nowIndexAt } from '@/lib/now';
import { aqiAdvice, formatClock, formatPercent, formatUpdatedAt, formatWind } from '@/lib/format';
import { withAlpha } from '@/lib/color';
import { CloudySkeleton } from './Skeleton';

export function TodayScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { c } = useTheme();
  const { hour12 } = useSettings();
  const now = useNow();
  const { data, isLoading, isError, refetch, isFetching } = useScreen();
  const [airOpen, setAirOpen] = useState(false);

  const todayHours = data?.todayHours ?? data?.hours ?? [];
  const nowIndex = useMemo(() => nowIndexAt(todayHours, now), [todayHours, now]);

  if (isLoading || !data) {
    return <CloudySkeleton insets={insets.top} safeBottom={insets.bottom} />;
  }

  const chartW = width - layout.pageMarginHero * 2 - layout.panelPadX * 2;
  const maxTemp = Math.max(data.current.temperature, ...todayHours.map((h) => h.temperature));
  const hottestHour = todayHours.find((h) => h.temperature === maxTemp);
  const today = data.days[0];
  const peak = data.hours.reduce<(typeof data.hours)[number] | undefined>((best, hour) => !best || hour.pop > best.pop ? hour : best, undefined);
  const umbrella = peak !== undefined && peak.pop > 0.5;
  const precipitationLabel = peak?.condition === 'snow' ? '雪' : peak?.condition === 'sleet' ? '雨夹雪' : '雨';
  const dateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: data.place.tz });
  const peakTime = peak ? `${dateFormat.format(new Date(peak.at)) === dateFormat.format(now) ? '' : '明日 '}${formatClock(peak.at, data.place.tz, hour12)}` : '';
  const statement = umbrella ? `${peakTime} 前后降水概率最高` : peak ? '接下来降水概率较低' : '逐时天气数据暂缺';
  const shareWeather = () => void Share.share({ message: `${data.place.name} ${Math.round(data.current.temperature)}° ${data.current.text} · ${statement}` });
  const entrance = (index: number) => {
    const animation = reducedMotion ? FadeIn.createInstance() : FadeInDown.withInitialValues({ opacity: 0, transform: [{ translateY: motion.panelEnterRise }] });
    return animation.duration(motion.duration.base).delay(index * motion.panelEnterStagger).easing(Easing.bezier(0.32, 0.72, 0, 1));
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="scenic" condition={data.current.condition} active={focused && !airOpen} />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: layout.tabBarInsetBottom + layout.tabBarHeight + 28 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} tintColor={c.ink3} />}
      >
        <Toolbar
          city={data.place.name}
          onCityPress={() => router.push('/cities')}
          actions={[
            { icon: 'bell', label: '天气提醒', onPress: () => router.push('/settings') },
          ]}
        />

        {/* hero：城市已在工具栏，这里只留「现在」与现象 */}
        <Animated.View entering={entrance(0)} style={styles.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={weatherIcon[data.current.condition]} size={18} color={c.ink2} />
            <Text style={[font('eyebrow'), { color: c.ink2 }]}>现在 · {data.current.text}</Text>
          </View>
          <Figure size="hero" pairs={[{ n: Math.round(data.current.temperature), u: '°', animate: true }]} />
          <T role="statement" style={{ marginTop: 6 }}>{statement}</T>
          <T role="note" style={{ marginTop: 3 }}>体感 {Math.round(data.current.feelsLike)}° · 湿度 {formatPercent(data.current.humidity)} · {data.current.wind.compass}风 {formatWind(data.current.wind.speed, data.units)} · 日落 {data.sun.sunset}</T>
        </Animated.View>

        {data.alerts.length > 0 ? (
          <View style={[styles.ribbon, { backgroundColor: withAlpha(c.tint, 0.12) }]}>
            <Icon name="bell" size={16} color={c.tint} />
            <Text style={[font('caption'), { color: c.tint, marginLeft: 8, flex: 1 }]} numberOfLines={1}>
              {data.alerts[0]!.title}
            </Text>
            <Text style={[font('note'), { color: c.tint }]}>{formatClock(data.alerts[0]!.issuedAt, data.place.tz, hour12)}</Text>
          </View>
        ) : null}

        {/* 温度面板：96–104pt 高的曲线 + 三枚 stamp，无坐标轴 */}
        <Animated.View entering={entrance(1)} style={{ paddingHorizontal: layout.pageMarginHero, marginTop: layout.heroToPanelTight }}>
          <Panel variant="hero">
            <PanelHead title="今日气温" summary={today ? `${Math.round(today.min)}° – ${Math.round(today.max)}°` : undefined} />
            {todayHours.length > 0 ? <Curve values={todayHours.map((h) => h.temperature)} nowIndex={nowIndex} width={chartW} height={104} /> : <T role="note">暂无逐时温度</T>}
            <Stamps
              items={[
                { label: '日出', value: data.sun.sunrise },
                { label: hottestHour ? `最高 ${formatClock(hottestHour.at, data.place.tz, hour12)}` : '最高', value: `${Math.round(maxTemp)}°` },
                { label: '日落', value: data.sun.sunset },
              ]}
            />
          </Panel>
        </Animated.View>

        <Animated.View entering={entrance(2)} style={{ paddingHorizontal: layout.pageMarginHero, marginTop: layout.panelGap }}>
          <QuickActions
            items={[
              { key: 'air', icon: 'air', label: data.air ? `空气 ${data.air.aqi}` : '空气质量', accent: true, onPress: () => setAirOpen(true) },
              { key: 'rain', icon: 'umbrella', label: '降水提醒', onPress: () => router.push('/hourly') },
              { key: 'sun', icon: 'sunrise', label: '日出日落', onPress: () => router.push('/sun') },
              { key: 'share', icon: 'share', label: '分享', onPress: shareWeather },
            ]}
          />
        </Animated.View>

        <Animated.View entering={entrance(3)} style={{ paddingHorizontal: layout.pageMarginHero, marginTop: layout.panelGap }}>
          <SingleRowPanel
            icon={umbrella ? (precipitationLabel === '雨' ? 'umbrella' : 'snow') : 'air'}
            title={umbrella ? `${peakTime} 前后可能有${precipitationLabel}` : data.air ? `空气 ${data.air.aqi} ${data.air.category}` : '空气数据暂缺'}
            sub={
              umbrella
                ? `降水概率 ${formatPercent(peak!.pop)} · ${precipitationLabel === '雨' ? '记得带伞' : '注意保暖'}`
                : data.air
                  ? `${aqiAdvice(data.air.aqi)} · 首要污染物 ${data.air.primary ?? '—'}`
                  : '稍后自动重试'
            }
            onPress={() => (umbrella ? router.push('/hourly') : setAirOpen(true))}
          />
        </Animated.View>

        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 6 }}>
          <T role="note" style={{ textAlign: 'center' }}>
            {formatUpdatedAt(data.updatedAt, data.place.tz, hour12)} · {data.attribution.text}
          </T>
        </View>
      </ScrollView>

      {/* 空气质量详情 */}
      <Sheet
        visible={airOpen}
        onClose={() => setAirOpen(false)}
        title="空气质量"
        summary={data.air ? `${data.air.category} · ${data.air.scale === 'cn' ? '国标' : 'AQI'}` : '暂无'}
      >
        <View style={{ paddingHorizontal: 20 }}>
          {data.air ? (
            <>
              <Figure size="panel" pairs={[{ n: data.air.aqi, u: 'AQI', animate: true }]} />
              <T role="note" style={{ marginTop: 4 }}>
                {aqiAdvice(data.air.aqi)}
              </T>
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
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: layout.pageMarginHero, marginTop: 18 },
  ribbon: {
    marginHorizontal: layout.pageMarginList,
    marginTop: 12,
    height: 36,
    borderRadius: radius.ribbon, // 唯一允许的小圆角：ribbon
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
});
