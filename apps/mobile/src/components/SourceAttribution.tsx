import { Linking, Text, View } from 'react-native';
import type { ScreenBundle, WeatherInsights } from '@day24/contract';
import { font } from '@/design/typography';
import { useTheme } from '@/design/theme';

export function SourceAttribution({ data, prefix, coverage }: {
  data: ScreenBundle;
  prefix?: string;
  coverage?: WeatherInsights['coverage'];
}) {
  const { c } = useTheme();
  const sources = data.insights?.sources?.filter((source) => source.status !== 'unavailable') ?? [{ name: data.attribution.text, url: data.attribution.url }];
  const failed = data.insights?.sources?.filter((source) => source.status === 'unavailable' && (source.reason === 'request-failed' || source.reason === 'not-configured')) ?? [];
  const review = data.insights?.fusion?.confidence === 'review';
  const singleSource = (data.insights?.sources?.length ?? 0) > 1 && sources.length === 1;
  const effectiveCoverage = coverage ?? data.insights?.coverage;
  const coverageText = effectiveCoverage ? `实况 · ${effectiveCoverage.hourlyCount} 小时 · ${effectiveCoverage.dailyCount} 天` : undefined;
  const stepMinutes = data.insights?.minutely?.stepMinutes;
  const notes = [
    effectiveCoverage && !effectiveCoverage.minutelyAvailable ? '分钟级降水暂未覆盖，短时雨情以逐小时预报为准。' : undefined,
    effectiveCoverage?.minutelyAvailable && stepMinutes !== undefined && stepMinutes > 1 ? `短时降水按 ${stepMinutes} 分钟一段估算，能看趋势，不能精确到某一分钟。` : undefined,
    effectiveCoverage && !effectiveCoverage.alertsAvailable ? '这一地区的官方预警暂未接入，请同时留意当地气象台。' : undefined,
    failed.length ? `${failed.map((source) => source.name).join('、')}暂时没回应，其余来源继续为你汇总。` : undefined,
    review ? '来源之间有些分歧，已按可信度保留了更可靠的数据。' : undefined,
    singleSource ? `目前主要使用${sources[0]?.name ?? '单一来源'}，其他来源恢复后会自动加入校验。` : undefined,
  ].filter((note): note is string => Boolean(note));
  const keepName = (name: string) => Array.from(name.replace(/\s+/g, '\u00A0')).join('\u2060');
  return (
    <View>
      <Text
        style={[font('caption'), { color: c.ink2, textAlign: 'center', lineHeight: 18 }]}
      >
        {prefix ? `${prefix} · ` : ''}
        {coverageText ? `${coverageText} · ` : ''}
        {sources.map((source, index) => (
          <Text key={`${source.name}-${index}`}>
            {index > 0 ? ' · ' : ''}
            <Text accessibilityRole="link" onPress={() => { if (source.url) void Linking.openURL(source.url); }} style={{ textDecorationLine: 'underline' }}>{keepName(source.name)}</Text>
          </Text>
        ))}
      </Text>
      {notes.map((note) => (
        <Text
          key={note}
          style={[font('caption'), { color: c.ink2, textAlign: 'center', marginTop: 4, lineHeight: 18 }]}
        >
          {note}
        </Text>
      ))}
    </View>
  );
}
