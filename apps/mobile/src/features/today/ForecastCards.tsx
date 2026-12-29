import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import type { Alert, ScreenBundle } from '@day24/contract';
import { windForce } from '@day24/core';
import { Panel, T } from '@/components/primitives';
import { GlassPressable } from '@/components/glass';
import { Icon, weatherIcon } from '@/design/icons';
import { useTheme } from '@/design/theme';
import { layout, motion, radius } from '@/design/tokens';
import { formatClock, forecastDayName, localDay } from '@/lib/format';
import { temperatureRange } from '@/lib/weekOutlook';
import { withAlpha } from '@/lib/color';
import { alertAge, hourlyPlot } from './homeForecast';

type Props = { data: ScreenBundle; now: Date };

export function WarningCard({ alert, now }: { alert: Alert; now: Date }) {
  const router = useRouter();
  const { c } = useTheme();
  const color = { yellow: c.alertYellow, orange: c.alertOrange, blue: c.alertBlue, red: c.alertRed, unknown: c.tint }[alert.level];
  return (
    <Pressable accessibilityRole="button" accessibilityHint="查看预警原文"
      onPress={() => router.push({ pathname: '/alert/[id]', params: { id: alert.id } })}
      style={({ pressed }) => pressed && styles.pressed}>
      <Panel padded={false}>
        <LinearGradient colors={[withAlpha(color, 0.14), withAlpha(color, 0.025)]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.warning}>
          <View style={styles.row}>
            <Icon name="warning" color={color} size={23} />
            <T role="panelTitle" numberOfLines={2} style={styles.grow}>{alert.title.length > 60 && alert.type ? alert.type : alert.title || alert.type}</T>
            <Icon name="chevron" color={c.ink2} size={16} />
          </View>
          {alert.description ? <T role="note" numberOfLines={2} color={c.ink}>{alert.description.replace(/\s+/g, ' ').trim()}</T> : null}
          <T role="note" color={c.ink2}>{alertAge(alert.issuedAt, now)}</T>
        </LinearGradient>
      </Panel>
    </Pressable>
  );
}

export function MoreForecastButton() {
  const router = useRouter();
  const { c } = useTheme();
  return (
    <GlassPressable accessibilityLabel="查看近14日天气" onPress={() => router.push('/forecast')}
      containerStyle={{ marginTop: 8 }} style={styles.link}>
      <T role="button" color={c.lgLabel}>查看近14日天气</T>
      <Icon name="chevron" color={c.ink2} size={14} />
    </GlassPressable>
  );
}

function ForecastHeader({ title, summary, label, route }: {
  title: string; summary?: string; label: string; route: '/forecast' | '/hourly';
}) {
  const router = useRouter();
  const { c } = useTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(route)}
    style={({ pressed }) => [styles.row, styles.header, pressed && styles.pressed]}>
    <View style={styles.heading}>
      <T role="panelTitle">{title}</T>
      {summary && <T role="note">{summary}</T>}
    </View>
    <Icon name="chevron" size={16} color={c.ink2} />
  </Pressable>;
}

export function DailyCard({ data, now }: Props) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const today = localDay(now, data.place.tz);
  const days = data.days.filter(d => d.date >= today).slice(0, 3);
  const min = Math.min(...days.map(d => d.min));
  const max = Math.max(...days.map(d => d.max));
  const scale = Math.max(1, fontScale);
  const narrow = width > 0 && width < 282 * scale;
  return (
    <Panel>
      <View onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        <ForecastHeader title="未来三天" summary="14 日预报" label="查看近14日天气" route="/forecast" />
        {days.length === 0 && <T role="note">暂无多日预报</T>}
        {days.map(day => {
          const name = forecastDayName(day.date, now, data.place.tz);
          const range = temperatureRange(day.min, day.max, min, max);
          const low = Math.round(day.min);
          const high = Math.round(day.max);
          return <View key={day.date} accessible accessibilityLabel={name + '，' + day.text + '，最低 ' + low + ' 度，最高 ' + high + ' 度'}
            style={[styles.row, { minHeight: 48, paddingVertical: 8 }, narrow && styles.stacked]}>
            <View style={[styles.row, !narrow && { width: Math.max(122 * scale, width * 0.43) }]}>
              <T role={name === '今天' ? 'rowTitleCurrent' : 'rowTitle'} style={{ minWidth: 36 * scale }}>{name}</T>
              <Icon name={weatherIcon[day.condition]} size={22} color={day.condition === 'clear' ? c.tint : c.ink2} />
              <T role="note" color={c.ink} style={styles.grow}>{day.text}</T>
            </View>
            <View style={[styles.row, !narrow && styles.grow]}>
              <T role="rowValue" tabularNums style={{ minWidth: 38 * scale, textAlign: 'right' }}>{low}°</T>
              <View style={[styles.track, { backgroundColor: c.hairline }]}>
                <LinearGradient colors={[c.glow, c.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', left: range.left + '%' as `${number}%`, width: range.width + '%' as `${number}%`, height: '100%', borderRadius: radius.progress }} />
              </View>
              <T role="rowTitle" tabularNums style={{ minWidth: 38 * scale }}>{high}°</T>
            </View>
          </View>;
        })}
      </View>
    </Panel>
  );
}

export function HourlyCard({ data, now, hour12, dry }: Props & { hour12: boolean; dry: boolean }) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const points = useMemo(() => hourlyPlot(data.hours, now), [data.hours, now]);
  const minimum = Math.max(1, fontScale) * (hour12 ? 96 : 62);
  const cell = Math.max(minimum, width / Math.max(1, Math.floor(width / minimum)));
  const chartWidth = points.length * cell;
  const height = 62;
  const x = (i: number) => cell * (i + 0.5);
  const y = (fraction: number) => 9 + fraction * (height - 18);
  const line = points.map((p, i) => (p.connected ? 'L' : 'M') + x(i) + ' ' + y(p.fraction)).join(' ');
  const clock = useMemo(() => points.map(p => formatClock(p.hour.at, data.place.tz, hour12)), [points, data.place.tz, hour12]);
  return (
    <Panel>
      <ForecastHeader title="逐小时预报" summary={dry ? '短时无降水' : undefined} label="查看逐时天气" route="/hourly" />
      <View onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        {!points.length ? <T role="note">暂无逐时数据</T> :
        <ScrollView key={points[0]!.hour.at} horizontal showsHorizontalScrollIndicator={false} directionalLockEnabled>
          <View style={{ width: chartWidth }}>
            <View style={{ flexDirection: 'row', marginBottom: 6 }}>
              {points.map(({ hour }, i) => <View key={hour.at} style={{ width: cell, alignItems: 'center', gap: 8 }}>
                <T role="note" tabularNums color={i === 0 ? c.ink : c.ink2}>{clock[i]}</T>
                <Icon name={weatherIcon[hour.condition]} color={hour.condition === 'clear' ? c.tint : c.ink} size={23} />
                <T role={i === 0 ? 'rowValueCurrent' : 'rowValue'} color={c.ink} tabularNums>{Math.round(hour.temperature)}°</T>
              </View>)}
            </View>
            <View pointerEvents="none">
              <Svg width={chartWidth} height={height}>
                <Path d={line} fill="none" stroke={c.tint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                {points.map(({ hour, fraction }, i) =>
                  <Circle key={hour.at} cx={x(i)} cy={y(fraction)} r={i === 0 ? 4.5 : 3}
                    fill={i === 0 ? c.tint : c.canvas} stroke={c.tint} strokeWidth={1.6} />)}
              </Svg>
            </View>
            <View style={{ flexDirection: 'row', marginTop: 6 }}>
              {points.map(({ hour }) => <T key={hour.at} role="note" color={c.ink2}
                style={{ width: cell, textAlign: 'center' }}>{windForce(hour.windSpeed, data.units)} 级</T>)}
            </View>
          </View>
        </ScrollView>}
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: layout.controlMinTarget, marginTop: -6, marginBottom: 6 },
  heading: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8, rowGap: 4 },
  pressed: { opacity: motion.pressOpacity },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  warning: { paddingHorizontal: layout.panelPadX, paddingVertical: layout.panelPadY, gap: 8 },
  link: { minHeight: layout.controlMinTarget, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  track: { flex: 1, height: 6, borderRadius: radius.progress, overflow: 'hidden' },
});
