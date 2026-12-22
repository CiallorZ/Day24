import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { Atmosphere } from '@/components/Atmosphere';
import { PrimaryButton, Toolbar } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useScreen } from '@/data/queries';
import { formatClock, formatDateTime } from '@/lib/format';
import { alertGuidance, alertLevelText } from '@/lib/alertGuidance';
import { useSettings } from '@/data/store';
import { WeatherDataState } from '@/components/WeatherDataState';

export default function AlertPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data, isLoading, isError, refetch, fromSnapshot } = useScreen();
  const hour12 = useSettings((state) => state.hour12);
  const alert = data?.alerts.find((item) => item.id === id);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <View style={{ flex: 1, paddingTop: insets.top, paddingHorizontal: layout.pageMarginHero }}>
        <Toolbar back={() => router.back()} actions={[]} />
        {data ? <WeatherDataState data={data} fromSnapshot={fromSnapshot} refreshFailed={isError} hour12={hour12} /> : null}
        {isLoading ? (
          <View style={{ marginTop: 36 }}><T role="statement">正在读取预警…</T></View>
        ) : isError && !data ? (
          <View style={{ marginTop: 36 }}>
            <T role="statement">暂时无法读取预警</T>
            <T role="note" style={{ marginTop: 8 }}>检查网络后重试，或返回今日查看已保存的天气。</T>
            <View style={{ marginTop: 18 }}><PrimaryButton label="重试" onPress={() => void refetch()} /></View>
          </View>
        ) : !alert ? (
          <View style={{ marginTop: 36 }}><T role="statement">这条预警已不在当前数据中。</T><T role="note" style={{ marginTop: 8 }}>返回今日查看最新天气与预警。</T></View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingTop: 22, paddingBottom: insets.bottom + 24, gap: layout.panelGap }}>
            <View><T role="eyebrow">{alertLevelText(alert.level)}预警 · {alert.type || '天气预警'}</T><T role="largeTitle" style={{ marginTop: 8 }}>{alert.title}</T></View>
            <Panel>
              <T role="panelTitle">预警原文</T>
              <T role="note" style={{ marginTop: 8 }}>{alert.description || '发布方未提供正文。'}</T>
            </Panel>
            <Panel>
              <T role="panelTitle">发布信息</T>
              <T role="note" style={{ marginTop: 8 }}>发布台站：{alert.source || '发布方未提供'}</T>
              <T role="note" style={{ marginTop: 6 }}>发布时间：{formatDateTime(alert.issuedAt, data!.place.tz, hour12)}</T>
              <T role="note" style={{ marginTop: 6 }}>有效期至：{alert.expiresAt ? formatDateTime(alert.expiresAt, data!.place.tz, hour12) : '以发布方后续信息为准'}</T>
            </Panel>
            <Panel>
              <T role="panelTitle">可以做什么</T>
              {alertGuidance(alert.type, alert.level).map((line) => <T key={line} role="note" style={{ marginTop: 8 }}>{line}</T>)}
            </Panel>
            <T role="note">预警信息来自{alert.source || '发布台站'}，廿四时不修改预警内容。请以气象主管部门发布为准。</T>
            <T role="note">当前数据更新于 {formatClock(data!.updatedAt, data!.place.tz, hour12)}</T>
          </ScrollView>
        )}
      </View>
    </View>
  );
}
