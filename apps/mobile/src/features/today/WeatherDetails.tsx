import { memo, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { ScreenBundle } from '@day24/contract';
import { layout, motion } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon } from '@/design/icons';
import { Panel, PanelHead, T } from '@/components/primitives';
import { Sheet } from '@/components/chrome';
import { Curve } from '@/components/charts';
import { aqiScaleCaption, formatDateTime } from '@/lib/format';
import { quietAirSuggestion } from '@/lib/insights';
import { lifeTileCopy } from '@/lib/lifeAdvice';
import { useNow } from '@/lib/now';
import type { AqiScale } from '@day24/contract';
import { airTrendForChart, lifeTiles, weatherFactDetails, type WeatherDetailKind } from './weatherDetailItems';


export const WeatherDetailCard = memo(function WeatherDetailCard({ kind, data, width, hour12, aqiScale }: {
  kind: WeatherDetailKind;
  data: ScreenBundle;
  width: number;
  hour12: boolean;
  aqiScale?: AqiScale;
}) {
  const { c } = useTheme();
  const focused = useIsFocused();
  const chartWidth = width - layout.panelPadX * 2;
  const { fontScale } = useWindowDimensions();
  const available = chartWidth / Math.max(1, fontScale);
  const column = available >= 288 ? styles.third : available >= 192 ? styles.half : styles.full;

  if (kind === 'air' && data.air) {
    const trend = airTrendForChart(data);
    const airSuggestion = quietAirSuggestion(data.air.aqi);
    return <Panel>
      <PanelHead title="空气质量" summary={`AQI ${data.air.aqi} ${data.air.category} · ${aqiScaleCaption(aqiScale ?? data.air.scale, data.air.scale)}`} />
      {airSuggestion ? <T role="statement">{airSuggestion}</T> : null}
      <T role="note" style={{ marginTop: 6 }}>
        {data.air.primary ? `首要污染物 ${data.air.primary} · ` : ''}监测时间 {formatDateTime(data.air.at, data.place.tz, hour12)}
      </T>
      {trend.length > 1 ? <View style={{ marginTop: layout.panelGapTight, gap: 6 }}>
        {focused ? <Curve values={trend.map((point) => point.aqi)} nowIndex={0} width={chartWidth} height={76} accessibilityLabel={`未来 ${trend.length - 1} 小时空气质量趋势，现在 ${data.air.aqi}。`} /> : <View style={{ height: 76 }} />}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T role="note">现在</T>
          {trend.length > 2 && available >= 220 && <T role="note">{(trend.length - 1) / 2} 小时后</T>}
          <T role="note">{trend.length - 1} 小时后</T>
        </View>
      </View> : data.insights?.airTrend.length ? <T role="note" style={{ marginTop: 6 }}>空气质量趋势暂缺</T> : null}
      <View style={styles.readings}>
        {data.air.pollutants.map((item) => <View key={item.key} style={[styles.reading, column]}>
          <T role="note" color={c.ink2}>{item.key.replace('pm2_5', 'PM2.5').toUpperCase()}</T>
          <T role="rowValue" color={c.ink} tabularNums style={{ flexShrink: 1 }}>{item.value} <T role="note" color={c.ink2}>{item.unit}</T></T>
        </View>)}
      </View>
    </Panel>;
  }

  if (kind === 'life') return <LifeGrid data={data} available={available} />;

  const facts = weatherFactDetails(data);
  return <Panel>
    <PanelHead title="天气实况" />
    <View style={styles.readings}>
      {facts.metrics.filter(item => item.label !== '相对湿度' && item.label !== '海平面气压').map(({ label, value }) => <View key={label} style={[styles.reading, available < 210 ? styles.full : styles.half]}>
        <T role="note" color={c.ink2}>{label}</T>
        <T role="rowValue" color={c.ink} tabularNums style={{ flexShrink: 1 }}>{value}</T>
      </View>)}
    </View>
  </Panel>;
});

function LifeGrid({ data, available }: { data: ScreenBundle; available: number }) {
  const { c } = useTheme();
  const now = useNow();
  const tiles = useMemo(() => lifeTiles(data, now), [data, now]);
  // 关闭动画结束前保留当前内容，天气更新时仍按选中的格子重新取值。
  const [selection, setSelection] = useState({ index: 0, visible: false });
  const selectedTile = useRef<ComponentRef<typeof View>>(null);
  const [, title, advice, detail] = tiles[selection.index]!;
  const close = () => setSelection({ ...selection, visible: false });
  return <>
    <Panel>
      <PanelHead title="生活建议" />
      <View style={styles.lifeGrid}>
        {tiles.map(([icon, label, summary], index) => {
          const { text, accessibilityLabel } = lifeTileCopy(label, summary);
          return (
            <Pressable key={label} ref={selection.index === index ? selectedTile : undefined}
              accessibilityRole="button" accessibilityLabel={accessibilityLabel}
              accessibilityState={{ expanded: selection.visible && selection.index === index }}
              accessibilityHint="查看天气依据和具体建议" onPress={() => setSelection({ index, visible: true })}
              style={({ pressed }) => [styles.lifeTile, available < 228 ? styles.lifeRow : styles.third, pressed && !selection.visible && styles.pressed]}>
              <Icon name={icon} size={32} strokeWidth={1.6} color={c.tint} />
              <T role="note" color={c.ink} style={styles.lifeText}>{text}</T>
            </Pressable>
          );
        })}
      </View>
    </Panel>
    <Sheet returnFocusRef={selectedTile} visible={selection.visible} onClose={close} title={title} summary={lifeTileCopy(title, advice).text}>
      <View style={styles.lifeDetail}>
        <T role="note">{detail.reason}</T>
        <T role="statement">{detail.action}</T>
      </View>
    </Sheet>
  </>;
}

const styles = StyleSheet.create({
  readings: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6, rowGap: layout.panelPadY },
  reading: { gap: 5, paddingRight: 6 },
  third: { width: '33.333%' },
  half: { width: '50%' },
  full: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  lifeRow: { width: '100%', flexDirection: 'row', justifyContent: 'flex-start' },
  lifeGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: layout.panelPadX, paddingVertical: 4 },
  lifeTile: { minHeight: layout.controlMinTarget, alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  lifeText: { textAlign: 'center', flexShrink: 1 },
  pressed: { opacity: motion.pressOpacity, transform: [{ scale: 0.97 }] },
  lifeDetail: { gap: layout.panelGapTight, paddingHorizontal: layout.panelPadX },
});
