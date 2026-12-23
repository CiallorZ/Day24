import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ScreenBundle } from '@day24/contract';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { type IconName } from '@/design/icons';
import { Panel, PanelHead, Row, T } from '@/components/primitives';
import { Curve } from '@/components/charts';
import { aqiAdvice, formatPercent, formatVisibility, formatWind, uvAdvice } from '@/lib/format';
import type { WeatherDetailKind } from './weatherDetailItems';

const lifeIcons: Record<string, IconName> = { ultraviolet: 'sun', comfort: 'thermometer', dressing: 'layers', carWashing: 'drop', coldRisk: 'air' };

export const WeatherDetailCard = memo(function WeatherDetailCard({ kind, data, width, onAir }: {
  kind: WeatherDetailKind;
  data: ScreenBundle;
  width: number;
  onAir: () => void;
}) {
  const { c } = useTheme();
  const insights = data.insights;
  const chartWidth = width - layout.pageMarginHero * 2 - layout.panelPadX * 2;
  const trend = insights?.airTrend ?? [];

  if (kind === 'minutely' && insights?.minutely) {
    return <View style={styles.item}><Panel>
      <PanelHead title="短时降水" />
      <T role="statement">{insights.minutely.description ?? '未来两小时降水趋势已更新'}</T>
      {insights.minutely.probability.length ? <T role="note" style={{ marginTop: 6 }}>分钟级降水概率与强度来自彩云天气。</T> : null}
    </Panel></View>;
  }

  if (kind === 'air' && data.air) {
    return <View style={styles.item}><Panel>
      <PanelHead title="空气质量" summary={`${data.air.aqi} ${data.air.category} · ${data.air.scale === 'cn' ? '国标' : '美标'}`} />
      <T role="statement">{aqiAdvice(data.air.aqi)}</T>
      {trend.length > 1 ? <View style={{ marginTop: 12 }}>
        <Curve values={trend.map((point) => point.aqi)} nowIndex={0} width={chartWidth} height={76} accessibilityLabel={`未来 ${trend.length} 小时空气质量趋势，现在 ${data.air.aqi}。`} />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T role="axis">现在</T><T role="axis">{Math.floor(trend.length / 2)} 小时后</T><T role="axis">{trend.length - 1} 小时后</T>
        </View>
      </View> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 14 }}>
        {data.air.pollutants.map((item) => <View key={item.key} style={{ width: '33.333%', paddingVertical: 8 }}>
          <T role="caption" color={c.ink2}>{item.key.replace('pm2_5', 'PM2.5').toUpperCase()}</T>
          <T role="rowValue">{item.value} <T role="caption" color={c.ink2}>{item.unit}</T></T>
        </View>)}
      </View>
      <Pressable onPress={onAir} accessibilityRole="button" style={{ paddingVertical: 10 }}><T role="note">查看空气质量详情</T></Pressable>
    </Panel></View>;
  }

  if (kind === 'life' && insights?.lifeIndices.length) {
    return <View style={styles.item}><Panel variant="list" padded={false}>
      <View style={{ paddingHorizontal: layout.panelPadX, paddingTop: layout.panelPadY }}><T role="panelTitle">生活建议</T></View>
      {insights.lifeIndices.map((item, index) => <Row key={item.key} first={index === 0} icon={lifeIcons[item.key] ?? 'sun'} title={item.title} value={item.description} />)}
    </Panel></View>;
  }

  if (kind === 'coverage' && insights) {
    return <View style={[styles.item, { paddingHorizontal: layout.pageMarginHero + 4 }]}>
      <T role="note">实况 · {insights.coverage.hourlyCount} 小时预报 · {insights.coverage.dailyCount} 天预报</T>
      {!insights.coverage.minutelyAvailable ? <T role="caption" color={c.ink2} style={{ marginTop: 4 }}>分钟级降水暂未开通，短时预报以逐小时数据为准。</T> : null}
      {!insights.coverage.alertsAvailable ? <T role="caption" color={c.ink2} style={{ marginTop: 4 }}>预警数据暂未开通，请同时关注当地官方气象信息。</T> : null}
    </View>;
  }

  return <View style={styles.item}><Panel>
    <PanelHead title="此刻的天气细节" />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {[
        ['体感温度', `${Math.round(data.current.feelsLike)}°`],
        ['相对湿度', data.current.humidity === undefined ? '暂缺' : formatPercent(data.current.humidity)],
        ['风速', `${data.current.wind.compass} ${formatWind(data.current.wind.speed, data.units)}`],
        ['阵风', data.current.wind.gust === undefined ? '暂缺' : formatWind(data.current.wind.gust, data.units)],
        ['气压', data.current.pressure === undefined ? '暂缺' : `${Math.round(data.current.pressure)} hPa`],
        ['能见度', data.current.visibility === undefined ? '暂缺' : formatVisibility(data.current.visibility, data.units)],
        ['云量', data.current.cloudCover === undefined ? '暂缺' : formatPercent(data.current.cloudCover)],
        ['露点', data.current.dewPoint === undefined ? '暂缺' : `${Math.round(data.current.dewPoint)}°`],
        ['紫外线', data.current.uvIndex === undefined ? '暂缺' : `${Math.round(data.current.uvIndex)} · ${uvAdvice(data.current.uvIndex)}`],
        ['降水强度', data.current.precip.mmPerHour === undefined ? '暂缺' : `${data.current.precip.mmPerHour.toFixed(1)} ${data.units === 'metric' ? 'mm/h' : 'in/h'}`],
      ].map(([label, value]) => <View key={label} style={{ width: '50%', paddingVertical: 10 }}>
        <T role="caption" color={c.ink2}>{label}</T>
        <T role="rowValue" style={{ marginTop: 3 }}>{value}</T>
      </View>)}
    </View>
  </Panel></View>;
});

const styles = StyleSheet.create({ item: { paddingHorizontal: layout.pageMarginHero, marginBottom: layout.panelGap } });
