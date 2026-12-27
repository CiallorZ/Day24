import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { FloatingToolbar, toolbarContentTop } from '@/components/chrome';
import { Panel, Row, T } from '@/components/primitives';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { provider } from '@/data/providers';
import { getLastBffDiagnostic, type BffDiagnosticStage } from '@/data/providers/bff';
import { deviceTimeZone } from '@/data/location';
import { dataFreshness, formatClock, formatDateTime } from '@/lib/format';
import { useNow } from '@/lib/now';
import { BottomSafeVeil } from '@/components/Immersive';

const precisionLabels = { street: '街道级', district: '区县级', grid: '网格级' };
const confidenceLabels = { high: '高', medium: '中等', review: '待复核', 'single-source': '单一来源', fallback: '备用来源' };
const diagnosticStageLabels: Record<BffDiagnosticStage, string> = {
  fetch: '网络请求',
  http: 'HTTP 响应',
  json: 'JSON 解析',
  zod: '数据校验',
  ok: '已返回',
};

export default function DebugPage() {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const now = useNow();
  const { place, hour12 } = useSettings();
  const { data, dataUpdatedAt, error, isFetching } = useScreen();
  const fusion = data?.insights?.fusion;
  const station = fusion?.temperatureObservation;
  const freshness = data ? dataFreshness(data.updatedAt, now, data.place.tz, hour12) : null;
  const diagnostic = getLastBffDiagnostic();

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: toolbarContentTop(insets.top), paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}><T role="largeTitle">数据说明</T><T role="note" style={{ marginTop: 4 }}>查看天气何时更新，以及各来源的观测结果是否一致。</T></View>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18, gap: layout.panelGap }}>
          <Panel variant="list" padded={false}>
            <Row first title="数据源" value={provider.id === 'mock' ? '本地示例' : '在线天气服务'} />
            <Row title="位置（取整）" value={`${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`} />
            <Row title="城市时区" value={place.tz} />
            <Row title="请求状态" value={isFetching ? '刷新中' : error ? '失败' : '正常'} />
            <Row title="本地查询时间" value={dataUpdatedAt ? formatClock(new Date(dataUpdatedAt), deviceTimeZone(), hour12) : '尚无'} />
          </Panel>
          <Panel variant="list" padded={false}>
            <Row
              first
              title="最近请求阶段"
              value={diagnostic ? diagnosticStageLabels[diagnostic.stage] : '尚无'}
              sub={diagnostic ? `${diagnostic.host}${diagnostic.path}` : '尚未发出天气请求'}
            />
            <Row title="耗时 / 尝试序号" value={diagnostic ? `${diagnostic.elapsedMs} ms · ${diagnostic.attempt}/${diagnostic.totalAttempts}` : '尚无'} />
            <Row
              title="超时 / 调用方取消"
              value={diagnostic ? diagnostic.timedOut ? '超时' : diagnostic.callerAborted ? '已取消' : '否' : '尚无'}
            />
            <Row title="原始错误类型" value={diagnostic ? diagnostic.errorType ?? '无错误' : '尚无'} />
            {diagnostic?.status !== undefined ? <Row title="HTTP 状态码" value={String(diagnostic.status)} /> : null}
            {diagnostic?.errorMessage ? <Row title="错误摘要" sub={diagnostic.errorMessage} /> : null}
            {diagnostic?.issues?.length ? (
              <Row
                title="校验问题（最多 3 项）"
                sub={diagnostic.issues.map((issue) => `${issue.path} · ${issue.code} · ${issue.message}`).join('\n')}
              />
            ) : null}
          </Panel>
          <Panel variant="list" padded={false}>
            <Row first title="城市当地更新时间" sub={data ? formatDateTime(data.updatedAt, data.place.tz, hour12) : '尚无'} />
            <Row title="距上次更新" value={freshness ? `${freshness.ageMinutes} 分钟` : '尚无'} />
            <Row title="空间精度" value={data?.precision ? precisionLabels[data.precision.grade] : '未提供'} />
            <Row title="温度可能偏差" value={data?.precision ? `±${data.precision.sigmaC.toFixed(1)}℃` : '未提供'} />
            <Row title="地形修正" value={data?.precision ? (data.precision.corrected ? '已应用' : '未应用') : '未提供'} />
          </Panel>
          <Panel variant="list" padded={false}>
            <Row first title="多来源一致性" value={fusion ? confidenceLabels[fusion.confidence] : '未提供'} />
            {station && data ? <Row title="附近温度观测"
              value={station.distanceKm + ' km'}
              sub={(station.source === 'metar' ? '机场观测' : 'NOAA NWS') + ' · ' + formatDateTime(station.observedAt, data.place.tz, hour12)}
            /> : null}
            <Row title="来源间温差" value={data?.insights?.fusion?.temperatureSpreadC != null ? `${data.insights.fusion.temperatureSpreadC.toFixed(1)}℃` : '未提供'} />
            <Row title="实况温度样本数" value={fusion?.sourceCount?.toString() ?? '未提供'} />
            <Row title="排除的实况读数" value={fusion?.rejectedCount?.toString() ?? '未提供'} />
          </Panel>
          {data?.insights?.sources?.length ? <Panel variant="list" padded={false}>
            {data.insights.sources.map((source, index) => <Row
              key={source.id}
              first={index === 0}
              title={source.name}
              sub={source.detail ?? (source.status === 'unavailable' ? '不可用' : source.status === 'used' ? '提供主要天气数据' : '参与补充与交叉校验')}
              value={source.status === 'unavailable' ? '不可用' : source.status === 'used' ? '主来源' : '已接入'}
            />)}
          </Panel> : null}
          <T role="note">空间精度表示预报覆盖的地理范围。多来源一致性反映不同来源之间的差异。请求诊断仅保留阶段、域名、路径模板与截断后的错误摘要，不记录查询词、城市名或坐标。</T>
        </View>
      </ScrollView>
      <StatusBarVeil />
      <FloatingToolbar width={width} back={() => router.back()} actions={[]} respectHorizontalInsets />
      <BottomSafeVeil />
    </View>
  );
}
