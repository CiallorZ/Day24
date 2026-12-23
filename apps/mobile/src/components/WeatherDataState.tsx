import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenBundle } from '@day24/contract';
import { useTheme } from '@/design/theme';
import { layout, radius } from '@/design/tokens';
import { dataFreshness, formatClock } from '@/lib/format';
import { useNow } from '@/lib/now';
import { T } from './primitives';
import { Atmosphere } from './Atmosphere';
import { PrimaryButton, Toolbar } from './chrome';

export function WeatherErrorState({ city, onCityPress, onRetry }: { city: string; onCityPress: () => void; onRetry: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <Toolbar city={city} onCityPress={onCityPress} actions={[]} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.pageMarginHero }}>
          <T role="statement">没拿到天气</T>
          <T role="note" style={{ marginTop: 8, textAlign: 'center' }}>检查网络后再试一次，或手动换个城市。</T>
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginHero, paddingBottom: layout.scrollBottomInset + insets.bottom }}>
          <PrimaryButton label="重试" onPress={onRetry} />
        </View>
      </View>
    </View>
  );
}

export function WeatherDataState({ data, fromSnapshot, refreshFailed = false, hour12 = false }: {
  data: ScreenBundle;
  fromSnapshot: boolean;
  refreshFailed?: boolean;
  hour12?: boolean;
}) {
  const { c } = useTheme();
  const now = useNow();
  const freshness = dataFreshness(data.updatedAt, now, data.place.tz, hour12);
  const staleData = fromSnapshot || refreshFailed;
  const clock = Number.isFinite(Date.parse(data.updatedAt)) ? formatClock(data.updatedAt, data.place.tz, hour12) : '时间未知';
  const sources = data.insights?.sources ?? [];
  const active = sources.filter((source) => source.status !== 'unavailable' && source.id !== 'cams');
  const failed = sources.filter((source) => source.status === 'unavailable' && (source.reason === 'request-failed' || source.reason === 'not-configured'));
  const review = data.insights?.fusion?.confidence === 'review';
  const singleSource = sources.length > 0 && active.length === 1;
  if (!staleData && !freshness.stale && !failed.length && !review && !singleSource) return null;

  const sourceMessage = failed.length
    ? `部分来源暂不可用 · 当前使用 ${active.length} 个天气来源`
    : review ? '来源差异较大 · 已剔除异常值并保留可信数据'
      : singleSource ? `当前仅${active[0]?.name ?? '单一来源'}可用 · 未进行多源交叉校验` : '';
  const message = staleData
    ? `更新暂不可用 · 显示 ${clock} 的数据${freshness.stale ? ' · 可能已过期' : ''}`
    : freshness.stale ? freshness.label : sourceMessage;

  return (
    <View style={{ marginHorizontal: layout.pageMarginList, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.ribbon, backgroundColor: c.well }} accessibilityLiveRegion="polite">
      <T role="caption" color={freshness.severe || failed.length || review ? c.tint : c.ink2}>
        {message}
      </T>
    </View>
  );
}
