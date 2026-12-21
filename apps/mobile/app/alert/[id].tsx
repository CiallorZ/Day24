import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { Atmosphere } from '@/components/Atmosphere';
import { Toolbar } from '@/components/chrome';
import { Panel, T } from '@/components/primitives';
import { useScreen } from '@/data/queries';
import { formatClock } from '@/lib/format';

const LEVEL_TEXT = { blue: '蓝色', yellow: '黄色', orange: '橙色', red: '红色', unknown: '未分级' } as const;

function guidance(type: string, level: string) {
  if (level === 'red' || level === 'orange') return ['尽量减少外出，避开危险区域。', '关注主管部门后续发布，按现场指引行动。', '如处于危险环境，及时联系当地应急部门。'];
  if (/雷|雨|暴|洪|台风/.test(type)) return ['减少户外活动，避开积水与高空坠物。', '出行前确认交通与天气变化。', '持续关注发布台站的后续信息。'];
  return ['留意天气变化，合理安排出行。', '关注发布台站的后续信息。', '如遇危险情况，以现场指引为准。'];
}

export default function AlertPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { data } = useScreen();
  const alert = data?.alerts.find((item) => item.id === id);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <View style={{ flex: 1, paddingTop: insets.top, paddingHorizontal: layout.pageMarginHero }}>
        <Toolbar back={() => router.back()} actions={[]} />
        {!alert ? (
          <View style={{ marginTop: 36 }}><T role="statement">这条预警已不在当前数据中。</T><T role="note" style={{ marginTop: 8 }}>返回今日查看最新天气与预警。</T></View>
        ) : (
          <ScrollView contentContainerStyle={{ paddingTop: 22, paddingBottom: insets.bottom + 24, gap: layout.panelGap }}>
            <View><T role="eyebrow">{LEVEL_TEXT[alert.level]}预警 · {alert.type || '天气预警'}</T><T role="largeTitle" style={{ marginTop: 8 }}>{alert.title}</T></View>
            <Panel>
              <T role="panelTitle">预警原文</T>
              <T role="note" style={{ marginTop: 8 }}>{alert.description || '发布方未提供正文。'}</T>
            </Panel>
            <Panel>
              <T role="panelTitle">发布信息</T>
              <T role="note" style={{ marginTop: 8 }}>发布台站：{alert.source || '发布方未提供'}</T>
              <T role="note" style={{ marginTop: 6 }}>发布时间：{formatClock(alert.issuedAt, data!.place.tz)}</T>
              <T role="note" style={{ marginTop: 6 }}>有效期至：{alert.expiresAt ? formatClock(alert.expiresAt, data!.place.tz) : '以发布方后续信息为准'}</T>
            </Panel>
            <Panel>
              <T role="panelTitle">可以做什么</T>
              {guidance(alert.type, alert.level).map((line) => <T key={line} role="note" style={{ marginTop: 8 }}>{line}</T>)}
            </Panel>
            <T role="note">预警信息来自{alert.source || '发布台站'}，廿四时不修改预警内容。请以气象主管部门发布为准。</T>
            <T role="note">当前数据更新于 {formatClock(data!.updatedAt, data!.place.tz)}</T>
          </ScrollView>
        )}
      </View>
    </View>
  );
}
