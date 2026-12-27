import { Image, Text, View } from 'react-native';
import type { ScreenBundle, WeatherInsights } from '@day24/contract';
import { radius } from '@/design/tokens';
import { font } from '@/design/typography';
import { useTheme } from '@/design/theme';
import { MAIN_PAGE_ATTRIBUTION } from '@/lib/alertCenter';

export function SourceAttribution({ prefix }: {
  data?: ScreenBundle;
  prefix?: string;
  coverage?: WeatherInsights['coverage'];
}) {
  const { c } = useTheme();
  const logo = { width: 16, height: 16, borderRadius: radius.circle };
  return (
    <View style={{ gap: 6 }}>
      {prefix ? <Text style={[font('caption'), { color: c.ink2, textAlign: 'center' }]}>{prefix}</Text> : null}
      <Text accessibilityLabel={MAIN_PAGE_ATTRIBUTION} style={[font('caption'), { color: c.ink2, textAlign: 'center' }]}>
        部分气象数据来自 <Image style={logo} source={require('../../assets/847764912.jpg')} /> 彩云天气、<Image style={logo} source={require('../../assets/1461458147.jpg')} /> 和风天气
      </Text>
    </View>
  );
}
