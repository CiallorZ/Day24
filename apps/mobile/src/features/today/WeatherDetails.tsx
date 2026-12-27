import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { ScreenBundle } from '@day24/contract';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon } from '@/design/icons';
import { Panel, PanelHead, T } from '@/components/primitives';
import { Curve } from '@/components/charts';
import { aqiScaleCaption, formatDateTime } from '@/lib/format';
import { quietAirSuggestion } from '@/lib/insights';
import { lifeTileCopy } from '@/lib/lifeAdvice';
import type { AqiScale } from '@day24/contract';
import { lifeTiles, weatherFactDetails, type WeatherDetailKind } from './weatherDetailItems';


export const WeatherDetailCard = memo(function WeatherDetailCard({ kind, data, width, hour12, aqiScale }: {
  kind: WeatherDetailKind;
  data: ScreenBundle;
  width: number;
  hour12: boolean;
  aqiScale?: AqiScale;
}) {
  const { c } = useTheme();
  const focused = useIsFocused();
  const insights = data.insights;
  const chartWidth = width - layout.pageMarginHero * 2 - layout.panelPadX * 2;
  const trend = insights?.airTrend ?? [];

  if (kind === 'air' && data.air) {
    const airSuggestion = quietAirSuggestion(data.air.aqi);
    return <View style={styles.item}><Panel>
      <PanelHead title="空气质量" summary={`${data.air.aqi} ${data.air.category} · ${aqiScaleCaption(aqiScale ?? data.air.scale, data.air.scale)}`} />
      {airSuggestion ? <T role="statement">{airSuggestion}</T> : null}
      <T role="caption" style={{ marginTop: 6 }}>
        {data.air.primary ? `首要污染物 ${data.air.primary} · ` : ''}监测数据 {formatDateTime(data.air.at, data.place.tz, hour12)}
      </T>
      {trend.length > 1 ? <View style={{ marginTop: 12 }}>
        {focused ? <Curve values={trend.map((point) => point.aqi)} nowIndex={0} width={chartWidth} height={76} accessibilityLabel={`未来 ${trend.length} 小时空气质量趋势，现在 ${data.air.aqi}。`} /> : <View style={{ height: 76 }} />}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T role="axis">现在</T><T role="axis">{Math.floor(trend.length / 2)} 小时后</T><T role="axis">{trend.length - 1} 小时后</T>
        </View>
      </View> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 }}>
        {data.air.pollutants.map((item) => <View key={item.key} style={{ width: '33.333%', paddingVertical: 8 }}>
          <T role="caption" color={c.ink2}>{item.key.replace('pm2_5', 'PM2.5').toUpperCase()}</T>
          <T role="rowValue">{item.value} <T role="caption" color={c.ink2}>{item.unit}</T></T>
        </View>)}
      </View>
    </Panel></View>;
  }

  if (kind === 'life') {
    return <View style={styles.item}><Panel>
      <PanelHead title="生活建议" />
      <View style={styles.lifeGrid}>
        {lifeTiles(data).map(([icon, label, advice]) => {
          const { text, accessibilityLabel } = lifeTileCopy(label, advice);
          return (
            <View key={label} accessible accessibilityRole="text" accessibilityLabel={accessibilityLabel}
              style={styles.lifeTile}>
              <Icon name={icon} size={40} strokeWidth={1.6} color={c.tint} />
              <T role="callout" style={styles.lifeText}>{text}</T>
            </View>
          );
        })}
      </View>
    </Panel></View>;
  }

  const facts = weatherFactDetails(data);
  return <View style={styles.item}><Panel>
    <PanelHead title="此刻的天气细节" />
    <View style={[styles.windRow, { borderBottomColor: c.hairline }]}>
      <T role="caption" color={c.ink2}>{facts.wind.label}</T>
      <T role="rowValue" style={{ marginTop: 3 }}>{facts.wind.value}</T>
    </View>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 }}>
      {facts.metrics.map(({ label, value }) => <View key={label} style={{ width: '50%', paddingVertical: 10 }}>
        <T role="caption" color={c.ink2}>{label}</T>
        <T role="rowValue" style={{ marginTop: 3 }}>{value}</T>
      </View>)}
    </View>
  </Panel></View>;
});

const styles = StyleSheet.create({
  item: { paddingHorizontal: layout.pageMarginHero, marginBottom: layout.panelGap },
  lifeGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: layout.panelPadX, paddingVertical: 4 },
  lifeTile: { width: '33.333%', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  lifeText: { textAlign: 'center' },
  windRow: { paddingBottom: 11, borderBottomWidth: StyleSheet.hairlineWidth },
});
