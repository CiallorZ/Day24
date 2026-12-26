/** 每 6 小时预报行：时间与温度一行，降水量、湿度、紫外线各自独立成组，避免被拆字。 */
import { StyleSheet, View } from 'react-native';
import type { HourPoint, Units } from '@day24/contract';
import { layout, stroke } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { WeatherText } from '@day24/contract';
import { Icon, weatherIcon } from '@/design/icons';
import { formatPercent, formatPrecipAmount, formatTemp } from '@/lib/format';
import { T } from './primitives';

export function SixHourRow({
  hour,
  unit,
  localTime,
  first,
}: {
  hour: HourPoint;
  unit: Units;
  localTime: (at: string) => string;
  first: boolean;
}) {
  const { c } = useTheme();
  const facts = [
    { label: '降水量', value: hour.precipMm === undefined ? '暂缺' : formatPrecipAmount(hour.precipMm, unit) },
    { label: '湿度', value: hour.humidity === undefined ? '暂缺' : formatPercent(hour.humidity) },
    { label: '紫外线', value: hour.uvIndex === undefined ? '暂缺' : String(Math.round(hour.uvIndex)) },
  ];
  return (
    <View style={{ paddingHorizontal: layout.panelPadX, paddingVertical: layout.panelGapTight, gap: 4 }} accessible
      accessibilityLabel={`${localTime(hour.at)}，${WeatherText[hour.condition]}，${formatTemp(hour.temperature, unit)}，${facts.map((f) => `${f.label} ${f.value}`).join('，')}`}>
      {!first ? <View style={{ position: 'absolute', top: 0, left: layout.panelPadX, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: c.hairline }} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: layout.rowIconGap }}>
        <View style={{ width: layout.rowIconColumn, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={weatherIcon[hour.condition]} size={layout.rowIconSize} color={c.ink2} />
        </View>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <T role="rowTitle" tabularNums>{localTime(hour.at)}</T>
          <T role="note" numberOfLines={1} style={{ flexShrink: 1 }}>{WeatherText[hour.condition]}</T>
        </View>
        <T role="rowValue" tabularNums numberOfLines={1}>{formatTemp(hour.temperature, unit)}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: layout.panelGapTight, paddingLeft: layout.rowIconColumn + layout.rowIconGap }}>
        {facts.map((fact) => (
          <View key={fact.label} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, flexShrink: 0 }}>
            <T role="caption">{fact.label}</T>
            <T role="caption" tabularNums color={c.ink}>{fact.value}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
