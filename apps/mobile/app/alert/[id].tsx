import { useEffect, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Alert } from '@day24/contract';
import { layout } from '@/design/tokens';
import { Atmosphere } from '@/components/Atmosphere';
import { PrimaryButton, Toolbar } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useScreen } from '@/data/queries';
import { formatDateTime } from '@/lib/format';
import { alertGuidance, alertLevelText } from '@/lib/alertGuidance';
import { useSettings } from '@/data/store';
import { WeatherDataState } from '@/components/WeatherDataState';
import { BottomSafeVeil, StatusBarVeil } from '@/components/Immersive';
import { provider } from '@/data/providers';

export default function AlertPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const router = useRouter();
  const { data, isLoading, isError, refetch, fromSnapshot } = useScreen();
  const hour12 = useSettings((state) => state.hour12);
  const place = useSettings((state) => state.place);
  const units = useSettings((state) => state.units);
  const aqiScale = useSettings((state) => state.aqiScale);
  const summary = data?.alerts.find((item) => item.id === id);
  const [detail, setDetail] = useState<Alert | null>(null);
  const alert = detail ?? summary;
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);

  useEffect(() => {
    setDetail(null);
    if (!id || !provider.getAlert) return;
    const ctrl = new AbortController();
    void provider.getAlert({
      place, hours: 48, days: 7, units, aqiScale, id, signal: ctrl.signal,
    }).then(setDetail).catch(() => undefined);
    return () => ctrl.abort();
  }, [id, place, units, aqiScale]);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[]} />
        {data ? <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} /> : null}
        {isLoading ? (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}><T role="statement">正在取回预警信息…</T></View>
        ) : isError && !data ? (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}>
            <T role="statement">预警暂时没取回来</T>
            <T role="note" style={{ marginTop: 8 }}>先确认网络是否正常，再试一次；也可以返回今日，换个城市看看。</T>
            <View style={{ marginTop: 18 }}><PrimaryButton label="再试一次" onPress={() => void refetch()} /></View>
          </View>
        ) : !alert ? (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}><T role="statement">这条预警已经结束或更新了。</T><T role="note" style={{ marginTop: 8 }}>返回今日查看最新天气与预警。</T></View>
        ) : (
          <View style={{ paddingTop: 22, paddingHorizontal: layout.pageMarginHero, gap: layout.panelGap }}>
            <View><T role="eyebrow">{alertLevelText(alert.level)}预警 · {alert.type || '天气预警'}</T><T role="largeTitle" style={{ marginTop: 8 }}>{alert.title}</T></View>
            <Panel>
              <T role="panelTitle">预警原文</T>
              <T role="note" style={{ marginTop: 8 }}>{alert.description || '发布方未提供正文。'}</T>
            </Panel>
            <Panel>
              <T role="panelTitle">发布信息</T>
              <T role="note" style={{ marginTop: 8 }}>发布台站：{alert.source || '发布方暂未注明'}</T>
              <T role="note" style={{ marginTop: 6 }}>发布时间：{formatDateTime(alert.issuedAt, data!.place.tz, hour12)}</T>
              <T role="note" style={{ marginTop: 6 }}>有效期至：{alert.expiresAt ? formatDateTime(alert.expiresAt, data!.place.tz, hour12) : '以发布方后续信息为准'}</T>
            </Panel>
            <Panel>
              <T role="panelTitle">可以做什么</T>
              {alertGuidance(alert.type, alert.level).map((line) => <T key={line} role="note" style={{ marginTop: 8 }}>{line}</T>)}
            </Panel>
            <T role="note">预警信息来自{alert.source || '发布台站'}，廿四时不修改预警内容。请以气象主管部门发布为准。</T>
          </View>
        )}
      </ScrollView>
      <StatusBarVeil />
      <BottomSafeVeil />
    </View>
  );
}
