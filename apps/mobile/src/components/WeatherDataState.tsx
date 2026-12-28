import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useIsFetching } from '@tanstack/react-query';
import { useSettings } from '@/data/store';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useMotionPreference } from '@/lib/useMotionPreference';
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
import { Toolbar, PrimaryButton } from './chrome';
import { StatusBarVeil } from './Immersive';

export function WeatherErrorState({ city, error, onCityPress, onRetry, onBack }: {
  onBack?: () => void;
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
      <View style={{ flex: 1, width, alignSelf: 'center' }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            paddingTop: insets.top,
            paddingBottom: 32 + insets.bottom,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Toolbar back={onBack} city={city} onCityPress={onCityPress} actions={[]} />
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: layout.pageMarginHero, width: '100%', maxWidth: 360, alignSelf: 'center', alignItems: 'center' }}>
            <T role="statement" style={{ textAlign: 'center' }}>暂时无法加载天气</T>
            <T role="note" style={{ marginTop: 8, textAlign: 'center' }}>{detail}</T>
            <View style={{ width: '100%', marginTop: 24 }}>
              <PrimaryButton label="重新加载" onPress={onRetry} />
            </View>
          </View>
        </ScrollView>
      </View>
      <StatusBarVeil />
    </View>
  );
}

function RefreshStatus({ saved }: { saved: boolean }) {
  const { c } = useTheme();
  const reduced = useMotionPreference();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 320);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <Animated.View pointerEvents="none" accessibilityLiveRegion="polite"
      entering={reduced ? undefined : FadeIn.duration(180)} exiting={reduced ? undefined : FadeOut.duration(140)}
      style={{ position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {!reduced && <ActivityIndicator size="small" color={c.tint} />}
      <T role="caption" color={c.ink2}>{saved ? '正在获取最新天气' : '正在更新天气'}</T>
    </Animated.View>
  );
}

export function WeatherDataState({ data, fromSnapshot, refreshFailed = false, hour12 = false, showRefresh = false }: {
  showRefresh?: boolean;
  data: ScreenBundle;
  fromSnapshot: boolean;
  refreshFailed?: boolean;
  hour12?: boolean;
}) {
  const { c } = useTheme();
  const now = useNow();
  // 服务端会取整网格，加载状态按请求坐标匹配，避免把正在更新的快照误报为离线。
  const place = useSettings(state => state.place);
  const fetching = useIsFetching({
    queryKey: ['screen', place.id, place.lat.toFixed(3), place.lon.toFixed(3)],
    predicate: query => query.queryKey[7] === 7,
  });
  if (showRefresh && fetching > 0) return <View style={{ height: 0 }}><RefreshStatus saved={fromSnapshot} /></View>;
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
