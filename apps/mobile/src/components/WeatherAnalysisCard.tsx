import { View } from 'react-native';
import { layout, radius } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import type { WeatherAnalysis } from '@/lib/weatherAnalysis';
import { T } from './primitives';
import { GlassSurface } from './glass';

export function WeatherAnalysisCard({ analysis }: { analysis: WeatherAnalysis }) {
  const { c } = useTheme();
  return (
    <View collapsable={false}>
      <GlassSurface tone="sheet" material="regular" shapeRadius={radius.panel} style={{ paddingHorizontal: layout.panelPadX, paddingVertical: layout.panelPadY }}>
        <T role="caption" color={c.ink2}>{analysis.location} · {analysis.timestamp}</T>
        <T role="keyWord" style={{ marginTop: 8 }}>{analysis.headline}</T>
        {analysis.sections.map((section) => (
          <View key={section.title} style={{ marginTop: 12 }}>
            <T role="label">{section.title}</T>
            <T role="note" style={{ marginTop: 3 }}>{section.body}</T>
          </View>
        ))}
        <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 0.5, borderTopColor: c.lgSeparator }}>
          <T role="note">{analysis.advice}</T>
        </View>
        <View style={{ marginTop: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <T role="caption" color={c.ink2}>{analysis.brand}</T>
          <T role="caption">{analysis.slogan}</T>
        </View>
      </GlassSurface>
    </View>
  );
}
