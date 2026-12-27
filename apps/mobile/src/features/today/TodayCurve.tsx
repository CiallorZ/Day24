import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Curve } from '@/components/charts';
import { useTheme } from '@/design/theme';
import { font } from '@/design/typography';
import { formatClock } from '@/lib/format';
import { hourAtX, hourTicks } from '@/lib/hourAxis';

type Props = {
  hours: readonly { at: string }[];
  values: number[];
  timezone: string;
  hour12: boolean;
  fontScale: number;
  width: number;
  height: number;
  nowIndex: number;
  accessibilityLabel: string;
};

export function TodayCurve({ hours, values, timezone, hour12, fontScale, width, height, nowIndex, accessibilityLabel }: Props) {
  const { c } = useTheme();
  const [selected, select] = useState<number | null>(null);
  const clocks = useMemo(() => hours.map(hour => formatClock(hour.at, timezone, hour12)), [hours, timezone, hour12]);
  const last = values.length - 1;
  const index = selected === null ? null : Math.min(last, selected);
  const ticks = hourTicks(values.length, width, fontScale, hour12);
  const x = (i: number) => 10 + i * (width - 20) / Math.max(1, last);
  const reading = index === null ? undefined : clocks[index] + ' · ' + Math.round(values[index]!) + '°';
  const inspect = (position: number) => select(hourAtX(position, width, values.length));

  return (
    <>
      <View accessible accessibilityRole="adjustable" accessibilityLabel={accessibilityLabel}
        accessibilityHint="上下轻扫逐小时查看，激活返回当前气温"
        accessibilityValue={{ text: reading ?? '现在' }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === 'activate') select(null);
          else select(Math.max(0, Math.min(last, (index ?? Math.round(nowIndex)) + (actionName === 'increment' ? 1 : -1))));
        }}
        onStartShouldSetResponder={() => true}
        onResponderGrant={event => inspect(event.nativeEvent.locationX)}
        onResponderMove={event => inspect(event.nativeEvent.locationX)}
        onResponderRelease={() => select(null)}
        onResponderTerminationRequest={() => true}
        onResponderTerminate={() => select(null)}
      >
        <View pointerEvents="none">
          <Curve values={values} width={width} height={height} nowIndex={nowIndex} />
          {reading && <Text style={[font('caption'), { position: 'absolute', top: 0, zIndex: 1, color: c.ink, backgroundColor: c.canvas, paddingHorizontal: 6,
            ...(index! > last / 2 ? { left: 0 } : { right: 0 }) }]}>{reading}</Text>}
          {index !== null && <View style={{ position: 'absolute', top: 4, height: height - 12, left: x(index), width: 1, backgroundColor: c.tint }} />}
          {ticks.length > 0 && <View style={{ height: 19 * Math.max(1, fontScale) }}>
            {ticks.map(i => {
              const size = (hour12 ? 94 : 60) * Math.max(1, fontScale);
              return <Text key={i} numberOfLines={1} style={[font('caption'), {
                position: 'absolute', width: size, left: Math.max(0, Math.min(width - size, x(i) - size / 2)),
                textAlign: i === 0 ? 'left' : i === last ? 'right' : 'center',
                color: c.ink2, fontVariant: ['tabular-nums'],
              }]}>{clocks[i]}</Text>;
            })}
          </View>}
        </View>
      </View>
    </>
  );
}
