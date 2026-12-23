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
          <T role="statement">天气暂时没取回来</T>
          <T role="note" style={{ marginTop: 8, textAlign: 'center' }}>先看看网络是否正常，也可以换个城市试试。网络恢复后，再点一次就好。</T>
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginHero, paddingBottom: layout.scrollBottomInset + insets.bottom }}>
          <PrimaryButton label="再试一次" onPress={onRetry} />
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

  const message = staleData
    ? `更新暂时没成功，先把上次的天气留在这里。${freshness.stale ? '它可能已经有变化，网络恢复后会自动再试。' : '网络恢复后会自动再试。'}`
    : '这份天气是上次更新的，可能已经有变化。下拉可以再试一次。';

  return (
    <View style={{ marginHorizontal: layout.pageMarginList, marginTop: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.ribbon, backgroundColor: c.well }} accessibilityLiveRegion="polite">
      <T role="caption" color={freshness.severe ? c.tint : c.ink2}>
        {message}
      </T>
    </View>
  );
}
