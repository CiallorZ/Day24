import { memo, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ScreenBundle } from '@day24/contract';
import { layout, motion } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Icon } from '@/design/icons';
import { Panel, PanelHead, T } from '@/components/primitives';
import { Sheet } from '@/components/chrome';
import { AirQualityPanel } from './AirQualityPanel';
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
  const chartWidth = width - layout.panelPadX * 2;
  const { fontScale } = useWindowDimensions();
  const available = chartWidth / Math.max(1, fontScale);

  if (kind === 'air') {
    if (!data.air) return null;
    const trend = airTrendForChart(data);
    return <AirQualityPanel
      air={data.air} scale={aqiScale ?? data.air.scale} width={chartWidth} available={available}
      trend={trend.length ? trend : data.insights?.airTrend.length ? null : undefined}
      timeZone={data.place.tz} hour12={hour12} attribution={data.attribution?.text}
    />;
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
