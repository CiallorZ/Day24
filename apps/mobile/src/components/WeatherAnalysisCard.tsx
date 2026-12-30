import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import type { WeatherAnalysis } from '@/lib/weatherAnalysis';
import { Icon } from '@/design/icons';
import { T } from './primitives';

export function WeatherAnalysisCard({ analysis }: { analysis: WeatherAnalysis }) {
  const { c } = useTheme();
  return (
    <View collapsable={false} style={[styles.card, { backgroundColor: c.canvas, borderColor: c.hairline }]}>
      <LinearGradient pointerEvents="none" colors={[c.mistMid, c.canvas]} style={styles.sky} />
      <View style={styles.header}>
        <T role="label" color={c.ink2}>廿四时 · 天气分享</T>
        <Icon name="sun" color={c.tint} size={21} />
      </View>
      <T role="statement">{analysis.location}</T>
      <T role="caption" color={c.ink2}>{analysis.timestamp}</T>
      <T role="keyWord" style={styles.headline}>{analysis.headline}</T>
      <View style={[styles.readings, { borderTopColor: c.hairline }]}>
        {analysis.sections.map(section => (
          <View key={section.title} style={styles.reading}>
            <T role="label" color={c.ink}>{section.title}</T>
            <T role="note" color={c.ink2}>{section.body}</T>
          </View>
        ))}
      </View>
      <View style={[styles.advice, { backgroundColor: c.well }]}>
        <T role="label" color={c.ink}>出行建议</T>
        <T role="note" color={c.ink2}>{analysis.advice}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden', borderRadius: radius.panel, borderWidth: StyleSheet.hairlineWidth, padding: layout.panelPadX },
  sky: { position: 'absolute', top: 0, left: 0, right: 0, height: 188 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  headline: { marginTop: 8, marginBottom: 16 },
  readings: { gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  reading: { gap: 3 },
  advice: { marginTop: 16, padding: 12, borderRadius: radius.ribbon, gap: 4 },
});
