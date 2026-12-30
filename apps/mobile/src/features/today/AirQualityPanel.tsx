import { memo, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { AirQuality, AqiScale, WeatherInsights } from '@day24/contract';
import { Curve } from '@/components/charts';
import { Panel, PanelHead, T } from '@/components/primitives';
import { useTheme } from '@/design/theme';
import { layout, stroke } from '@/design/tokens';
import { aqiScaleCaption, formatDateTime } from '@/lib/format';
import { quietAirSuggestion } from '@/lib/insights';

type Trend = WeatherInsights['airTrend'];
type Props = {
  air: AirQuality;
  scale: AqiScale;
  width: number;
  available: number;
  // 未提供趋势时不占空间，返回了不连续的序列时说明缺测。
  trend?: Trend | null;
  timeZone: string;
  hour12: boolean;
  attribution?: string;
};

const chartHeight = 68;

/** 只让曲线订阅页面焦点。静态起点避免屏外的呼吸光晕持续刷新画布。 */
const AirTrend = memo(function AirTrend({ points, width, available }: {
  points: Trend; width: number; available: number;
}) {
  const focused = useIsFocused();
  const values = useMemo(() => points.map(point => point.aqi), [points]);
  const hours = values.length - 1;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const range = low === high ? String(low) : low + ' – ' + high;
  const label = '未来 ' + hours + ' 小时空气质量指数，' +
    (low === high ? '均为 ' + low : '最低 ' + low + '，最高 ' + high + '，结束时 ' + values[hours]);
  return <View>
    <View style={styles.line}>
      <T role="sectionLabel">AQI 趋势</T>
      <T role="note" tabularNums>{range}</T>
    </View>
    {focused ? <Curve values={values} nowIndex={0} selectedIndex={0} showArea={false}
      width={width} height={chartHeight} accessibilityLabel={label} /> : <View style={styles.placeholder} />}
    <View style={styles.line}>
      <T role="caption">现在</T>
      {hours > 1 && hours % 2 === 0 && available >= 226 && <T role="caption">{hours / 2} 小时后</T>}
      <T role="caption">{hours} 小时后</T>
    </View>
  </View>;
});

const Pollutants = memo(function Pollutants({ items, available }: {
  items: AirQuality['pollutants']; available: number;
}) {
  const { c } = useTheme();
  const column = available >= 300 ? styles.third : available >= 200 ? styles.half : styles.single;
  return <View style={styles.section}>
    <T role="sectionLabel">污染物浓度</T>
    <View style={styles.grid}>
      {items.map(({ key, value, unit }) => {
        const name = key === 'pm2_5' ? 'PM2.5' : key.toUpperCase();
        return <View key={key} accessible accessibilityLabel={name + '，' + value + ' ' + unit}
          style={[styles.cell, column]}>
          <T role="note">{name}</T>
          <View style={styles.measurement}>
            <T role="rowTitle" tabularNums>{value}</T>
            <T role="caption" color={c.ink2}>{unit}</T>
          </View>
        </View>;
      })}
    </View>
  </View>;
});

export const AirQualityPanel = memo(function AirQualityPanel({
  air, scale, width, available, trend, timeZone, hour12, attribution,
}: Props) {
  const { c } = useTheme();
  const standard = aqiScaleCaption(scale, air.scale);
  const suggestion = quietAirSuggestion(air.aqi);
  const timestamp = useMemo(() => formatDateTime(air.at, timeZone, hour12), [air.at, timeZone, hour12]);
  return <Panel>
    <PanelHead title="空气质量" summary={'AQI · ' + standard} separateSummary={available < 210} />
    <View style={styles.content}>
      <View style={styles.section}>
        <View accessible accessibilityLabel={'空气质量指数 ' + air.aqi + '，' + air.category +
          (air.primary ? '，首要污染物 ' + air.primary : '')}
          style={[styles.primary, available < 210 && styles.stacked]}>
          <T role="tileFigure" tabularNums>{air.aqi}</T>
          <View style={styles.status}>
            <T role="statement">{air.category}</T>
            {air.primary ? <T role="note">首要污染物 {air.primary}</T> : null}
          </View>
        </View>
        {suggestion ? <T role="note" color={c.ink}>{suggestion}</T> : null}
      </View>
      {trend ? <AirTrend points={trend} width={width} available={available} />
        : trend === null ? <T role="note">空气质量趋势暂缺</T> : null}
      {air.pollutants.length > 0 && <Pollutants items={air.pollutants} available={available} />}
      <View style={[styles.footer, { borderTopColor: c.hairline }]}>
        <T role="caption" tabularNums>监测时间 {timestamp}</T>
        {attribution ? <T role="caption">天气数据来源 {attribution.replace(/^数据\s+/, '')}</T> : null}
      </View>
    </View>
  </Panel>;
});

const styles = StyleSheet.create({
  content: { gap: layout.panelPadX },
  section: { gap: layout.panelGapTight },
  primary: { flexDirection: 'row', alignItems: 'center', gap: layout.panelGap },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 4 },
  status: { flexShrink: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 4 },
  placeholder: { height: chartHeight },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: layout.panelGap },
  cell: { gap: 4 },
  third: { width: '33.333%', paddingRight: 6 },
  half: { width: '50%', paddingRight: 6 },
  single: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between' },
  measurement: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', maxWidth: '100%', gap: 4 },
  footer: { borderTopWidth: stroke.hairline, paddingTop: layout.panelGapTight, gap: 4 },
});
