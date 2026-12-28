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
import { layout, radius } from '@/design/tokens';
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
      style={({ pressed }) => pressed && { opacity: 0.8 }}>
      <Panel padded={false}>
        <LinearGradient colors={[withAlpha(color, 0.14), withAlpha(color, 0.025)]}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.warning}>
          <View style={styles.row}>
            <Icon name="warning" color={color} size={23} />
            <T role="panelTitle" numberOfLines={2} style={styles.grow}>{alert.title.length > 60 && alert.type ? alert.type : alert.title || alert.type}</T>
            <Icon name="chevron" color={c.ink2} size={16} />
          </View>
          {alert.description ? <T role="note" numberOfLines={2} color={c.ink}>{alert.description.replace(/\s+/g, ' ').trim()}</T> : null}
          <T role="caption" color={c.ink2}>{alertAge(alert.issuedAt, now)}</T>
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

export function DailyCard({ data, now }: Props) {
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const today = localDay(now, data.place.tz);
  const days = data.days.filter(d => d.date >= today).slice(0, 3);
  const min = Math.min(...days.map(d => d.min));
  const max = Math.max(...days.map(d => d.max));
  const narrow = width > 0 && width < 275 * fontScale;
  return (
    <Panel>
      <View onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        <T role="panelTitle" style={{ marginBottom: 6 }}>未来三天</T>
        {days.length === 0 && <T role="note">暂无多日预报</T>}
        {days.map(day => {
          const name = forecastDayName(day.date, now, data.place.tz);
          const range = temperatureRange(day.min, day.max, min, max);
          const low = Math.round(day.min);
          const high = Math.round(day.max);
          return <View key={day.date} accessible accessibilityLabel={name + '，' + day.text + '，最低 ' + low + ' 度，最高 ' + high + ' 度'}
            style={[styles.row, { minHeight: 46, paddingVertical: 6 }, narrow && styles.stacked]}>
            <View style={[styles.row, !narrow && { width: Math.max(115, width * 0.4) }]}>
              <T role={name === '今天' ? 'rowTitleCurrent' : 'rowTitle'} style={{ minWidth: 36 * fontScale }}>{name}</T>
              <Icon name={weatherIcon[day.condition]} size={22} color={day.condition === 'clear' ? c.tint : c.ink2} />
              <T role="note" color={c.ink} style={styles.grow}>{day.text}</T>
            </View>
            <View style={[styles.row, !narrow && styles.grow]}>
              <T role="rowValue" tabularNums style={{ minWidth: 34 * fontScale, textAlign: 'right' }}>{low}°</T>
              <View style={[styles.track, { backgroundColor: c.hairline }]}>
                <LinearGradient colors={[c.glow, c.tint]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  style={{ position: 'absolute', left: range.left + '%' as `${number}%`, width: range.width + '%' as `${number}%`, height: '100%', borderRadius: radius.progress }} />
              </View>
              <T role="rowTitle" tabularNums style={{ minWidth: 34 * fontScale, textAlign: 'right' }}>{high}°</T>
            </View>
          </View>;
        })}
      </View>
      <MoreForecastButton />
    </Panel>
  );
}

export function HourlyCard({ data, now, hour12, dry }: Props & { hour12: boolean; dry: boolean }) {
  const router = useRouter();
  const { c } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const points = useMemo(() => hourlyPlot(data.hours, now), [data.hours, now]);
  const minimum = Math.max(1, fontScale) * (hour12 ? 90 : 51);
  const cell = Math.max(minimum, width / Math.max(1, Math.floor(width / minimum)));
  const chartWidth = points.length * cell;
  const top = 30 * Math.max(1, fontScale);
  const height = top + 56;
  const x = (i: number) => cell * (i + 0.5);
  const y = (fraction: number) => top + fraction * 44;
  const line = points.map((p, i) => (p.connected ? 'L' : 'M') + x(i) + ' ' + y(p.fraction)).join(' ');
  const clock = useMemo(() => points.map(p => formatClock(p.hour.at, data.place.tz, hour12)), [points, data.place.tz, hour12]);
  return (
    <Panel>
      <Pressable accessibilityRole="button" accessibilityLabel="查看逐时天气" onPress={() => router.push('/hourly')}
        style={({ pressed }) => [styles.row, { minHeight: layout.controlMinTarget, marginTop: -6, opacity: pressed ? 0.65 : 1 }]}>
        <T role="panelTitle" style={styles.grow}>逐小时预报</T>
        {dry && <T role="caption" color={c.ink2}>近期无降水</T>}
        <Icon name="chevron" size={16} color={c.ink2} />
      </Pressable>
      <View onLayout={e => setWidth(e.nativeEvent.layout.width)}>
        {!points.length ? <T role="note">暂无逐时数据</T> :
        <ScrollView key={points[0]!.hour.at} horizontal showsHorizontalScrollIndicator={false} directionalLockEnabled>
          <View style={{ width: chartWidth }}>
            <View style={{ flexDirection: 'row', marginBottom: 6 }}>
              {points.map(({ hour }, i) => <View key={hour.at} style={{ width: cell, alignItems: 'center', gap: 6 }}>
                <T role="caption" tabularNums color={i === 0 ? c.ink : c.ink2}>{clock[i]}</T>
                <Icon name={weatherIcon[hour.condition]} color={hour.condition === 'clear' ? c.tint : c.ink} size={23} />
              </View>)}
            </View>
            <View pointerEvents="none">
              <Svg width={chartWidth} height={height}>
                <Path d={line} fill="none" stroke={c.tint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
                {points.map(({ hour, fraction }, i) =>
                  <Circle key={hour.at} cx={x(i)} cy={y(fraction)} r={i === 0 ? 4.5 : 3}
                    fill={i === 0 ? c.tint : c.canvas} stroke={c.tint} strokeWidth={1.6} />)}
              </Svg>
              {points.map(({ hour, fraction }, i) =>
                <T key={hour.at} role="rowValue" color={c.ink} tabularNums
                  style={{ position: 'absolute', left: i * cell, width: cell, textAlign: 'center', top: y(fraction) - top }}>{Math.round(hour.temperature)}°</T>)}
            </View>
            <View style={{ flexDirection: 'row', marginTop: 6 }}>
              {points.map(({ hour }) => <T key={hour.at} role="caption" color={c.ink2}
                style={{ width: cell, textAlign: 'center' }}>{windForce(hour.windSpeed, data.units)} 级</T>)}
            </View>
          </View>
        </ScrollView>}
      </View>
    </Panel>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  stacked: { flexDirection: 'column', alignItems: 'stretch' },
  warning: { paddingHorizontal: layout.panelPadX, paddingVertical: layout.panelPadY, gap: 8 },
  link: { minHeight: layout.controlMinTarget, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  track: { flex: 1, height: 6, borderRadius: radius.progress, overflow: 'hidden' },
});
