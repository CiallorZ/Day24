import { Image, Text, View } from 'react-native';
import type { ScreenBundle, WeatherInsights } from '@day24/contract';
import { radius } from '@/design/tokens';
import { font } from '@/design/typography';
import { useTheme } from '@/design/theme';
import { MAIN_PAGE_ATTRIBUTION } from '@/lib/alertCenter';

export function SourceLogo({ id }: { id: 'caiyun' | 'qweather' }) {
  return <Image accessible={false} style={{ width: 16, height: 16, borderRadius: radius.circle }}
    source={id === 'caiyun' ? require('../../assets/847764912.jpg') : require('../../assets/1461458147.jpg')} />;
}

export function SourceAttribution({ prefix }: {
  data?: ScreenBundle;
  prefix?: string;
  coverage?: WeatherInsights['coverage'];
}) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {prefix ? <Text style={[font('caption'), { color: c.ink2, textAlign: 'center' }]}>{prefix}</Text> : null}
      <Text accessibilityLabel={MAIN_PAGE_ATTRIBUTION} style={[font('caption'), { color: c.ink2, textAlign: 'center' }]}>
        部分气象数据来自 <SourceLogo id="caiyun" /> 彩云天气、<SourceLogo id="qweather" /> 和风天气
      </Text>
    </View>
  );
}
