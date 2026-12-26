import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ScreenBundle } from '@day24/contract';
import { useTheme } from '@/design/theme';
import { layout, radius } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { dataFreshness } from '@/lib/format';
import { useNow } from '@/lib/now';
import { weatherErrorDetail } from '@/lib/weatherErrorCopy';
import { getBffDiagnosticForError } from '@/data/providers/bff';
import { T } from './primitives';
import { Atmosphere } from './Atmosphere';
import { FloatingToolbar, PrimaryButton, toolbarContentTop } from './chrome';
import { StatusBarVeil } from './Immersive';

export function WeatherErrorState({ city, error, onCityPress, onRetry }: {
  city: string;
  error?: unknown;
  onCityPress: () => void;
  onRetry: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { contentWidth: width } = useAdaptiveLayout({ navigationRail: true });
  const detail = weatherErrorDetail(error, getBffDiagnosticForError(error));
  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <View style={{ flex: 1, width, alignSelf: 'center', paddingTop: toolbarContentTop(insets.top) }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            paddingHorizontal: layout.pageMarginHero,
            paddingTop: 24,
            paddingBottom: 32 + insets.bottom,
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 360, alignSelf: 'center', alignItems: 'center' }}>
            <T role="statement" style={{ textAlign: 'center' }}>暂时无法加载天气</T>
            <T role="note" style={{ marginTop: 8, textAlign: 'center' }}>{detail}</T>
            <View style={{ width: '100%', marginTop: 24 }}>
              <PrimaryButton label="重新加载" onPress={onRetry} />
            </View>
          </View>
        </ScrollView>
      </View>
      <StatusBarVeil />
      <FloatingToolbar width={width} city={city} onCityPress={onCityPress} actions={[]} />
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
