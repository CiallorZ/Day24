import { Linking, Text, View } from 'react-native';
import type { ScreenBundle } from '@day24/contract';
import { font } from '@/design/typography';
import { useTheme } from '@/design/theme';

export function SourceAttribution({ data, prefix }: { data: ScreenBundle; prefix?: string }) {
  const { c } = useTheme();
  const sources = data.insights?.sources?.filter((source) => source.status !== 'unavailable') ?? [{ name: data.attribution.text, url: data.attribution.url }];
  const failed = data.insights?.sources?.filter((source) => source.status === 'unavailable' && (source.reason === 'request-failed' || source.reason === 'not-configured')) ?? [];
  return (
    <View>
      <Text style={[font('note'), { color: c.ink2, textAlign: 'center' }]}>
        {prefix ? `${prefix} · ` : ''}
        {sources.map((source, index) => (
          <Text key={`${source.name}-${index}`}>
            {index > 0 ? ' · ' : ''}
            <Text accessibilityRole="link" onPress={() => { if (source.url) void Linking.openURL(source.url); }} style={{ textDecorationLine: 'underline' }}>{source.name}</Text>
          </Text>
        ))}
      </Text>
      {failed.length ? <Text style={[font('caption'), { color: c.ink2, textAlign: 'center', marginTop: 4 }]}>暂不可用：{failed.map((source) => source.name).join('、')}。其余真实来源继续提供服务。</Text> : null}
    </View>
  );
}
