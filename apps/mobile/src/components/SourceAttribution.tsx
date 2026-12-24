import { Text, View } from 'react-native';
import type { ScreenBundle, WeatherInsights } from '@day24/contract';
import { font } from '@/design/typography';
import { useTheme } from '@/design/theme';
import { MAIN_PAGE_ATTRIBUTION } from '@/lib/alertCenter';

export function SourceAttribution({ prefix }: {
  data?: ScreenBundle;
  prefix?: string;
  coverage?: WeatherInsights['coverage'];
}) {
  const { c } = useTheme();
  return (
    <View>
      <Text style={[font('caption'), { color: c.ink2, textAlign: 'center' }]}>
        {prefix ? `${prefix} · ` : ''}
        {MAIN_PAGE_ATTRIBUTION}
      </Text>
    </View>
  );
}
