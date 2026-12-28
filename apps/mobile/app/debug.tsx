import { useState } from 'react';
import { Alert, Linking, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout } from '@/design/tokens';
import { useAdaptiveLayout } from '@/design/adaptive';
import { Atmosphere } from '@/components/Atmosphere';
import { StatusBarVeil } from '@/components/Immersive';
import { Toolbar } from '@/components/chrome';
import { Panel, Row, SectionLabel, T, TextButton } from '@/components/primitives';
import { SourceLogo } from '@/components/SourceAttribution';
import { useScreen } from '@/data/queries';
import { useSettings } from '@/data/store';
import { provider } from '@/data/providers';
import { getLastWeatherDiagnostic, type BffDiagnosticStage } from '@/data/providers/bff';
import { deviceTimeZone } from '@/data/location';
import { dataFreshness, formatClock, formatDateTime } from '@/lib/format';
import { useNow } from '@/lib/now';
import { BottomSafeVeil } from '@/components/Immersive';

const precisionLabels = { street: '街道级', district: '区县级', grid: '网格级' };
const confidenceLabels = { high: '高', medium: '中等', review: '待复核', 'single-source': '单一来源', fallback: '备用来源' };
const sourceRoles = {
  caiyun: '实况、短时降水与生活指数',
  qweather: '实况、预报、空气质量与预警',
  'open-meteo': '全球天气预报',
  'met-norway': '全球天气预报',
  cams: '空气质量与紫外线',
  nws: '美国部分地区的观测、预报与预警',
};
const unavailableReasons = {
  'out-of-coverage': '暂未覆盖此地',
  'not-configured': '服务尚未开通',
  'request-failed': '未能获取数据',
  partial: '部分数据缺失',
};
const sourceStatus = { used: '主要', fallback: '补充', unavailable: '不可用' };
const diagnosticStageLabels: Record<BffDiagnosticStage, string> = {
  fetch: '网络请求',
  http: 'HTTP 响应',
  json: 'JSON 解析',
  zod: '数据校验',
  ok: '已返回',
};

function sourceLink(name: string, url: string) {
  if (!url.startsWith('https://')) return undefined;
  return () => {
    void Linking.openURL(url).catch((error) => {
      console.warn('无法打开数据来源', name, error);
      Alert.alert('无法打开链接', '请稍后再试。');
    });
  };
}

export default function DebugPage() {
  const insets = useSafeAreaInsets();
  const { readingWidth: width } = useAdaptiveLayout();
  const router = useRouter();
  const now = useNow();
  const { place, hour12, units } = useSettings();
  const temperatureDifference = (celsius: number) => units === 'imperial'
    ? (celsius * 1.8).toFixed(1) + '℉'
    : celsius.toFixed(1) + '℃';
  const { data, dataUpdatedAt, error, isFetching, fromSnapshot } = useScreen();
  const sources = data?.insights?.sources;
  const isExample = provider.id === 'mock';
  const attribution = data?.attribution;
  const attributionLink = attribution && !sources?.length ? sourceLink(attribution.text, attribution.url) : undefined;
  const refreshStatus = isFetching ? '刷新中' : error ? (data ? '刷新失败，显示缓存' : '刷新失败') : fromSnapshot ? '使用缓存' : data ? '已完成' : '尚未刷新';
  const fusion = data?.insights?.fusion;
  const station = fusion?.temperatureObservation;
  const freshness = data ? dataFreshness(data.updatedAt, now, data.place.tz, hour12) : null;
  const [showDetails, setShowDetails] = useState(false);
  const diagnostic = getLastWeatherDiagnostic();

  return (
    <View style={{ flex: 1 }}>
      <Atmosphere variant="quiet" />
      <ScrollView
        style={{ flex: 1, marginLeft: insets.left, marginRight: insets.right }}
        contentContainerStyle={{ width, alignSelf: 'center', paddingTop: insets.top, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Toolbar back={() => router.back()} actions={[]} />
        <View style={{ paddingHorizontal: layout.pageMarginHero, marginTop: 22 }}>
          <T role="largeTitle">数据说明</T>
          <T role="note" style={{ marginTop: 4 }}>{place.name}</T>
        </View>
        <View style={{ paddingHorizontal: layout.pageMarginList, marginTop: 18, gap: layout.panelGap }}>
          <View style={{ gap: 6 }}>
            <SectionLabel>数据来源</SectionLabel>
            {!isExample && sources?.length ? (
              <Panel variant="list" padded={false}>
                {sources.map((source, index) => {
                  const onPress = sourceLink(source.name, source.url);
                  const detail = source.status === 'unavailable'
                    ? source.reason ? unavailableReasons[source.reason] : source.detail
                    : source.detail?.replace('按 15 分钟粒度兜底', '每 15 分钟一条') ?? sourceRoles[source.id];
                  return (
                    <Row
                      key={source.id}
                      first={index === 0}
                      titleIcon={source.id === 'caiyun' || source.id === 'qweather' ? <SourceLogo id={source.id} /> : undefined}
                      title={source.name}
                      sub={detail === sourceStatus[source.status] ? undefined : detail}
                      value={sourceStatus[source.status]}
                      chevron={!!onPress}
                      onPress={onPress}
                    />
                  );
                })}
              </Panel>
            ) : !isExample && attribution?.text ? (
              <Panel variant="list" padded={false}>
                <Row first title={attribution.text} chevron={!!attributionLink} onPress={attributionLink} />
              </Panel>
            ) : (
              <T role="note">{isExample ? '本地示例，仅用于预览天气动效。' : '暂时没有来源信息。'}</T>
            )}
          </View>
          <Panel variant="list" padded={false}>
            <Row
              first
              title="天气更新（当地时间）"
              sub={data ? formatDateTime(data.updatedAt, data.place.tz, hour12) : '尚无'}
              value={freshness ? (freshness.ageMinutes ? `${freshness.ageMinutes} 分钟前` : '刚刚') : undefined}
            />
            <Row title="上次查询（设备时间）" value={dataUpdatedAt ? formatClock(new Date(dataUpdatedAt), deviceTimeZone(), hour12) : '尚无'} />
            {!isExample ? <Row title="刷新状态" value={refreshStatus} /> : null}
          </Panel>
          <Panel variant="list" padded={false}>
            <Row first title="取整坐标" sub={`${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`} />
            <Row title="城市时区" sub={place.tz} />
            {data?.precision ? (
              <>
                <Row title="空间精度" value={precisionLabels[data.precision.grade]} />
                <Row title="温度可能偏差" value={'±' + temperatureDifference(data.precision.sigmaC)} />
                <Row title="地形修正" value={data.precision.corrected ? '已应用' : '未应用'} />
              </>
            ) : null}
          </Panel>
          {fusion ? <Panel variant="list" padded={false}>
            <Row first title="多来源一致性" value={confidenceLabels[fusion.confidence]} />
            {station && data ? <Row title="附近温度观测"
              value={units === 'imperial' ? (station.distanceKm * 0.621371).toFixed(1) + ' mi' : station.distanceKm + ' km'}
              sub={(station.source === 'metar' ? '机场观测' : 'NOAA NWS') + ' · ' + formatDateTime(station.observedAt, data.place.tz, hour12)}
            /> : null}
            <Row title="来源间温差" value={fusion.temperatureSpreadC != null ? temperatureDifference(fusion.temperatureSpreadC) : '未提供'} />
            <Row title="实况温度样本数" value={fusion.sourceCount?.toString() ?? '未提供'} />
            <Row title="排除的实况读数" value={fusion.rejectedCount?.toString() ?? '未提供'} />
          </Panel> : null}
          <T role="note">地形和观测站距离会影响读数，街区实况可能略有不同。</T>
          {diagnostic ? (
            <TextButton label={showDetails ? '收起请求详情' : '查看请求详情'} onPress={() => setShowDetails(value => !value)} />
          ) : null}
          {diagnostic && showDetails ? <Panel variant="list" padded={false}>
            <Row
              first
              title="最近天气请求"
              value={diagnosticStageLabels[diagnostic.stage]}
              sub={`${diagnostic.host}${diagnostic.path}`}
            />
            <Row title="耗时 / 请求次数" value={`${diagnostic.elapsedMs} ms · ${diagnostic.attempt}/${diagnostic.totalAttempts}`} />
            {diagnostic.timedOut || diagnostic.callerAborted ? (
              <Row title="中断原因" value={diagnostic.timedOut ? '超时' : '已取消'} />
            ) : null}
            {diagnostic.errorType ? <Row title="错误类型" value={diagnostic.errorType} /> : null}
            {diagnostic.status !== undefined ? <Row title="HTTP 状态码" value={String(diagnostic.status)} /> : null}
            {diagnostic.errorMessage ? <Row title="错误摘要" sub={diagnostic.errorMessage} /> : null}
            {diagnostic.issues?.length ? (
              <Row
                title="校验问题"
                sub={diagnostic.issues.map((issue) => `${issue.path} · ${issue.code} · ${issue.message}`).join('\n')}
              />
            ) : null}
          </Panel> : null}
          {diagnostic && showDetails ? <T role="note">请求诊断不记录搜索词、城市名或坐标。</T> : null}
        </View>
      </ScrollView>
      <StatusBarVeil />
      <BottomSafeVeil />
    </View>
  );
}
