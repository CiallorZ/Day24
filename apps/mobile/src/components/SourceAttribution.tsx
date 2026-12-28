import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { ScreenBundle, WeatherInsights } from '@day24/contract';
import { layout, radius } from '@/design/tokens';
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
  const router = useRouter();
  const caption = [font('caption'), { color: c.ink2 }, styles.caption];
  return (
    <View>
      {prefix ? <Text style={caption}>{prefix}</Text> : null}
      <Pressable accessibilityRole="link" accessibilityLabel={MAIN_PAGE_ATTRIBUTION}
        accessibilityHint="查看数据来源详情" onPress={() => router.push('/debug')}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
        <Text style={caption} numberOfLines={1} adjustsFontSizeToFit>部分气象数据来自</Text>
        <SourceLogo id="caiyun" />
        <Text style={caption} numberOfLines={1} adjustsFontSizeToFit>彩云天气、</Text>
        <SourceLogo id="qweather" />
        <Text style={caption} numberOfLines={1} adjustsFontSizeToFit>和风天气</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 3, minHeight: layout.lgButtonHeight },
  // 固定图标尺寸，窄屏时仅让三段文字按比例收缩。
  caption: { flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.65 },
});
