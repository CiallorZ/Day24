import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenBundle } from '@day24/contract';
import { useTheme } from '@/design/theme';
import { layout, radius } from '@/design/tokens';
import { dataFreshness } from '@/lib/format';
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
          <T role="statement">暂时无法加载天气</T>
          <T role="note" style={{ marginTop: 8, textAlign: 'center' }}>请检查网络连接，或稍后重试。</T>
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginHero, paddingBottom: layout.scrollBottomInset + insets.bottom }}>
          <PrimaryButton label="重新加载" onPress={onRetry} />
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
  if (!staleData && !freshness.stale) return null;

  const status = refreshFailed ? '刷新失败 · ' : fromSnapshot ? '上次保存的天气 · ' : '';
  const message = status + freshness.label + '。下拉可刷新。';

  return (
    <View style={{ marginHorizontal: layout.pageMarginList, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.ribbon, backgroundColor: c.well }} accessibilityLiveRegion="polite">
      <T role="caption" color={freshness.severe ? c.tint : c.ink2}>
        {message}
      </T>
    </View>
  );
}
