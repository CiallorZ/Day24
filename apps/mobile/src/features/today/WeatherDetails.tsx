import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { ScreenBundle } from '@day24/contract';
import { layout } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { type IconName } from '@/design/icons';
import { Panel, PanelHead, Row, T } from '@/components/primitives';
import { Curve } from '@/components/charts';
import { aqiScaleCaption, formatDateTime, formatPercent, formatVisibility, formatWind, formatWindFull } from '@/lib/format';
import { quietAirSuggestion } from '@/lib/insights';
import type { AqiScale } from '@day24/contract';
import { lifeAdvice } from '@/lib/lifeAdvice';
import type { WeatherDetailKind } from './weatherDetailItems';

const lifeIcons: Record<string, IconName> = { ultraviolet: 'sun', comfort: 'thermometer', dressing: 'layers', carWashing: 'drop', coldRisk: 'air' };

export const WeatherDetailCard = memo(function WeatherDetailCard({ kind, data, width, hour12, aqiScale }: {
  kind: WeatherDetailKind;
  data: ScreenBundle;
  width: number;
  hour12: boolean;
  aqiScale?: AqiScale;
}) {
  const { c } = useTheme();
  const focused = useIsFocused();
  const insights = data.insights;
  const chartWidth = width - layout.pageMarginHero * 2 - layout.panelPadX * 2;
  const trend = insights?.airTrend ?? [];

  if (kind === 'minutely' && insights?.minutely) {
    const minutely = insights.minutely;
    const stepMinutes = minutely.stepMinutes ?? 1;
    const spanMinutes = Math.max(stepMinutes, (minutely.precipitation.length - 1) * stepMinutes);
    const axisLabels = spanMinutes >= 90
      ? ['现在', '1 小时后', '2 小时后']
      : ['现在', `${Math.round(spanMinutes / 2)} 分钟后`, `${spanMinutes} 分钟后`];
    return <View style={styles.item}><Panel>
      <PanelHead title="短时降水" />
      <T role="statement">{minutely.description ?? '未来两小时的雨情已经在这里了，出门前看一眼。'}</T>
      {minutely.precipitation.length > 4 ? <View style={{ marginTop: 10 }}>
        {focused ? <Curve
          values={minutely.precipitation}
          nowIndex={0}
          width={chartWidth}
          height={58}
          accessibilityLabel={`未来两小时降水强度曲线${stepMinutes > 1 ? `，${stepMinutes} 分钟粒度` : ''}`}
        /> : <View style={{ height: 58 }} />}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
          {axisLabels.map((label) => <T key={label} role="axis">{label}</T>)}
        </View>
        {stepMinutes > 1 ? <T role="caption" style={{ marginTop: 6 }}>按 {stepMinutes} 分钟粒度预估，适合看趋势；短时阵雨可能晚一步。</T> : null}
      </View> : null}
    </Panel></View>;
  }

  if (kind === 'air' && data.air) {
    const airSuggestion = quietAirSuggestion(data.air.aqi);
    return <View style={styles.item}><Panel>
      <PanelHead title="空气质量" summary={`${data.air.aqi} ${data.air.category} · ${aqiScaleCaption(aqiScale ?? data.air.scale, data.air.scale)}`} />
      {airSuggestion ? <T role="statement">{airSuggestion}</T> : null}
      <T role="caption" style={{ marginTop: 6 }}>
        {data.air.primary ? `首要污染物 ${data.air.primary} · ` : ''}监测数据 {formatDateTime(data.air.at, data.place.tz, hour12)}
      </T>
      {trend.length > 1 ? <View style={{ marginTop: 12 }}>
        {focused ? <Curve values={trend.map((point) => point.aqi)} nowIndex={0} width={chartWidth} height={76} accessibilityLabel={`未来 ${trend.length} 小时空气质量趋势，现在 ${data.air.aqi}。`} /> : <View style={{ height: 76 }} />}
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
    </Panel></View>;
  }

  const lifeIndices = insights?.lifeIndices.filter((item) => item.key !== 'ultraviolet') ?? [];
  if (kind === 'life' && lifeIndices.length) {
    return <View style={styles.item}><Panel variant="list" padded={false}>
      <View style={{ paddingHorizontal: layout.panelPadX, paddingTop: layout.panelPadY, paddingBottom: 4 }}><T role="panelTitle">今天的生活建议</T></View>
      {lifeIndices.map((item, index) => <Row
        key={item.key}
        first={index === 0}
        icon={lifeIcons[item.key] ?? 'sun'}
        title={item.title}
        sub={lifeAdvice(item)}
        value={item.index}
      />)}
    </Panel></View>;
  }

  return <View style={styles.item}><Panel>
    <PanelHead title="此刻的天气细节" />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {[
        ['相对湿度', data.current.humidity === undefined ? '暂缺' : formatPercent(data.current.humidity)],
        ['风', `${formatWindFull(data.current.wind.compass, data.current.wind.scale)} · ${formatWind(data.current.wind.speed, data.units)}`],
        ['阵风', data.current.wind.gust === undefined ? '暂缺' : formatWind(data.current.wind.gust, data.units)],
        ['海平面气压', data.current.pressure === undefined ? '暂缺' : `${Math.round(data.current.pressure)} hPa`],
        ['能见度', data.current.visibility === undefined ? '暂缺' : formatVisibility(data.current.visibility, data.units)],
        ['云量', data.current.cloudCover === undefined ? '暂缺' : formatPercent(data.current.cloudCover)],
        ['露点', data.current.dewPoint === undefined ? '暂缺' : `${Math.round(data.current.dewPoint)}°`],
        ...(data.current.precip.mmPerHour !== undefined && data.current.precip.mmPerHour > 0
          ? [['降水强度', `${data.current.precip.mmPerHour.toFixed(1)} ${data.units === 'metric' ? 'mm/h' : 'in/h'}`]]
          : []),
      ].map(([label, value]) => <View key={label} style={{ width: '50%', paddingVertical: 10 }}>
        <T role="caption" color={c.ink2}>{label}</T>
        <T role="rowValue" style={{ marginTop: 3 }}>{value}</T>
      </View>)}
    </View>
  </Panel></View>;
});

const styles = StyleSheet.create({ item: { paddingHorizontal: layout.pageMarginHero, marginBottom: layout.panelGap } });
