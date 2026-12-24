import { ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { Atmosphere } from '@/components/Atmosphere';
import { Toolbar } from '@/components/chrome';
import { Panel, Row, T } from '@/components/primitives';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { provider } from '@/data/providers';
import { dataFreshness } from '@/lib/format';
import { useNow } from '@/lib/now';
import { BottomSafeVeil, StatusBarVeil } from '@/components/Immersive';

export default function DebugPage() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const router = useRouter();
  const now = useNow();
  const { place } = useSettings();
  const { data, dataUpdatedAt, error, isFetching } = useScreen();
  const freshness = data ? dataFreshness(data.updatedAt, now, data.place.tz) : null;
  const width = Math.min(windowWidth - insets.left - insets.right, layout.contentMaxWidthTablet);

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[]} />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}><T role="largeTitle">数据状态</T><T role="note" style={{ marginTop: 4 }}>天气来源、更新时间和融合结果，方便你反馈问题时对照。</T></View>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18, gap: layout.panelGap }}>
          <Panel variant="list" padded={false}>
            <Row first title="数据源" value={provider.id === 'mock' ? '本地示例' : 'BFF'} />
            <Row title="网格" value={`${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`} />
            <Row title="城市时区" value={place.tz} />
            <Row title="请求状态" value={isFetching ? '刷新中' : error ? '失败' : '正常'} />
            <Row title="本地查询时间" value={dataUpdatedAt ? new Date(dataUpdatedAt).toLocaleTimeString() : '尚无'} />
          </Panel>
          <Panel variant="list" padded={false}>
            <Row first title="数据时间" value={data?.updatedAt ?? '尚无'} />
            <Row title="数据年龄" value={freshness ? `${freshness.ageMinutes} 分钟` : '尚无'} />
            <Row title="精度档位" value={data?.precision?.grade ?? '未提供'} />
            <Row title="温度误差带" value={data?.precision ? `±${data.precision.sigmaC.toFixed(1)}℃` : '未提供'} />
            <Row title="地形修正" value={data?.precision ? (data.precision.corrected ? '已应用' : '未应用') : '未提供'} />
          </Panel>
          <Panel variant="list" padded={false}>
            <Row first title="融合状态" value={data?.insights?.fusion?.confidence ?? '单源或未提供'} />
            <Row title="源温差" value={data?.insights?.fusion?.temperatureSpreadC != null ? `${data.insights.fusion.temperatureSpreadC.toFixed(1)}℃` : '未提供'} />
            <Row title="有效温度样本" value={String(data?.insights?.fusion?.sourceCount ?? 0)} />
            <Row title="剔除异常样本" value={String(data?.insights?.fusion?.rejectedCount ?? 0)} />
          </Panel>
          {data?.insights?.sources?.length ? <Panel variant="list" padded={false}>
            {data.insights.sources.map((source, index) => <Row
              key={source.id}
              first={index === 0}
              title={source.name}
              sub={source.detail ?? (source.status === 'unavailable' ? '不可用' : source.status === 'used' ? '主来源或独立兜底' : '参与补充与交叉校验')}
              value={source.status === 'unavailable' ? '不可用' : source.status === 'used' ? '主来源' : '已接入'}
            />)}
          </Panel> : null}
          <T role="note">这里只展示已经确认的数据；更多上游耗时信息还在接入中，不会用推测值填充。</T>
        </View>
      </ScrollView>
      <StatusBarVeil />
      <BottomSafeVeil />
    </View>
  );
}
