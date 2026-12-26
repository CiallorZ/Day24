import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Alert } from '@day24/contract';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Atmosphere } from '@/components/Atmosphere';
import { FloatingToolbar, PrimaryButton, toolbarContentTop } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useScreen } from '@/data/queries';
import { formatDateTime } from '@/lib/format';
import { alertGuidance } from '@/lib/alertGuidance';
import { useSettings } from '@/data/store';
import { WeatherDataState } from '@/components/WeatherDataState';
import { BottomSafeVeil, StatusBarVeil } from '@/components/Immersive';
import { alertDetailHeading, alertShortTitle, resolveAlertForDisplay } from '@/lib/alertCenter';
import { provider } from '@/data/providers';

type DetailState = {
  id: string;
  status: 'loading' | 'ready' | 'error';
  alert: Alert | null;
};

export default function AlertPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const { data, isLoading, isError, refetch, fromSnapshot } = useScreen();
  const hour12 = useSettings((state) => state.hour12);
  const place = useSettings((state) => state.place);
  const units = useSettings((state) => state.units);
  const aqiScale = useSettings((state) => state.aqiScale);
  const alertId = Array.isArray(id) ? id[0] ?? '' : id ?? '';
  const summary = data?.alerts.find((item) => item.id === alertId);
  const [detailRetry, setDetailRetry] = useState(0);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const currentDetail = detail?.id === alertId ? detail : null;
  const detailStatus = provider.getAlert ? currentDetail?.status ?? 'loading' : 'ready';
  const detailAlert = currentDetail?.status === 'ready' ? currentDetail.alert : null;
  const alert = resolveAlertForDisplay(Boolean(provider.getAlert), detailStatus, detailAlert, summary);
  const heading = alert ? alertDetailHeading(alert) : null;
  const shortTitle = alert ? alertShortTitle(alert) : '';
  const timeZone = data?.place.tz ?? place.tz;

  useEffect(() => {
    if (!alertId || !provider.getAlert) {
      setDetail({ id: alertId, status: 'ready', alert: null });
      return;
    }
    let active = true;
    const ctrl = new AbortController();
    setDetail({ id: alertId, status: 'loading', alert: null });
    void provider.getAlert({
      place, hours: 48, days: 7, units, aqiScale, id: alertId, signal: ctrl.signal,
    }).then((nextAlert) => {
      if (active) setDetail({ id: alertId, status: 'ready', alert: nextAlert });
    }).catch(() => {
      if (active && !ctrl.signal.aborted) setDetail({ id: alertId, status: 'error', alert: null });
    });
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [alertId, place, units, aqiScale, detailRetry]);

  const retry = () => {
    if (!data) void refetch();
    setDetailRetry((count) => count + 1);
  };

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: toolbarContentTop(insets.top), paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {data ? <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} /> : null}
        {alert ? (
          <View style={{ paddingTop: 22, paddingHorizontal: layout.pageMarginHero, gap: layout.panelGap }}>
            <View><T role="eyebrow">{heading?.eyebrow}</T><T role="largeTitle" style={{ marginTop: 8 }}>{heading?.title}</T></View>
            <Panel>
              <T role="panelTitle">预警原文</T>
              {alert.title && alert.title !== shortTitle ? <T role="note" style={{ marginTop: 8 }}>发布标题：{alert.title}</T> : null}
              {alert.description ? <T role="note" style={{ marginTop: 8 }}>{alert.description}</T> : null}
              {detailStatus === 'loading' && !detailAlert ? (
                <T role="note" style={{ marginTop: alert.description ? 10 : 8 }}>正在加载完整正文…</T>
              ) : null}
              {detailStatus === 'error' && !detailAlert ? (
                <>
                  <T role="note" style={{ marginTop: alert.description ? 10 : 8 }}>
                    {alert.description ? '完整正文暂未加载。' : '完整正文暂时无法加载，请稍后重试。'}
                  </T>
                  <View style={{ marginTop: 12 }}><PrimaryButton label="重新加载正文" onPress={retry} /></View>
                </>
              ) : null}
              {detailStatus === 'ready' && !alert.description ? (
                <T role="note" style={{ marginTop: 8 }}>发布方未提供正文。</T>
              ) : null}
            </Panel>
            <Panel>
              <T role="panelTitle">发布信息</T>
              <T role="note" style={{ marginTop: 8 }}>发布台站：{alert.source || '发布方暂未注明'}</T>
              <T role="note" style={{ marginTop: 6 }}>发布时间：{formatDateTime(alert.issuedAt, timeZone, hour12)}</T>
              <T role="note" style={{ marginTop: 6 }}>有效期至：{alert.expiresAt ? formatDateTime(alert.expiresAt, timeZone, hour12) : '以发布方后续信息为准'}</T>
            </Panel>
            <Panel>
              <T role="panelTitle">可以做什么</T>
              {alertGuidance(`${alert.type} ${alert.title}`, alert.level).map((line) => <T key={line} role="note" style={{ marginTop: 8 }}>{line}</T>)}
            </Panel>
            <T role="note">预警信息来自{alert.source || '发布台站'}，廿四时不修改预警内容。请以气象主管部门发布为准。</T>
          </View>
        ) : isError && !data ? (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}>
            <T role="statement">暂时无法加载预警</T>
            <T role="note" style={{ marginTop: 8 }}>请检查网络连接，或稍后重试。</T>
            <View style={{ marginTop: 18 }}><PrimaryButton label="重新加载" onPress={retry} /></View>
          </View>
        ) : !data || isLoading ? (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}><T role="statement">正在加载预警…</T></View>
        ) : detailStatus === 'loading' ? (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}><T role="statement">正在加载预警…</T></View>
        ) : detailStatus === 'error' ? (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}>
            <T role="statement">暂时无法加载预警详情</T>
            <T role="note" style={{ marginTop: 8 }}>请检查网络连接，或稍后重试。</T>
            <View style={{ marginTop: 18 }}><PrimaryButton label="重新加载" onPress={retry} /></View>
          </View>
        ) : (
          <View style={{ marginTop: 36, paddingHorizontal: layout.pageMarginHero }}><T role="statement">这条预警已结束或更新。</T><T role="note" style={{ marginTop: 8 }}>返回今日查看最新天气与预警。</T></View>
        )}
      </ScrollView>
      <StatusBarVeil />
      <FloatingToolbar width={width} back={() => router.back()} actions={[]} respectHorizontalInsets />
      <BottomSafeVeil />
    </View>
  );
}
