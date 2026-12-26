import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Bars } from '@/components/charts';
import { Panel, PanelHead, T } from '@/components/primitives';
import { rainIndex, rainSeries, rainSummary, type RainHour } from '@/lib/forecastWindow';

type Props = {
  hours: readonly RainHour[];
  width: number;
  labels: string[];
  time: (at: string) => string;
};

export function RainPanel({ hours, width, labels, time }: Props) {
  const series = useMemo(() => rainSeries(hours), [hours]);
  const { values, flat, known, complete, peak } = series;
  const [selected, select] = useState<number | null>(null);
  const index = selected === null ? peak : Math.min(selected, hours.length - 1);
  const hour = hours[index];
  const summary = rainSummary(hours, time, series);
  const reading = selected !== null && hour
    ? time(hour.at) + ' · ' + (values[index] == null ? '暂无数据' : values[index] + '%')
    : summary;
  const showChart = known > 1 && !(flat && complete);
  const inspect = (x: number) => select(rainIndex(x, width, hours.length));

  return (
    <Panel>
      <PanelHead title="降水概率" summary={reading} />
      {showChart ? (
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="逐小时降水概率"
          accessibilityValue={{ text: reading }}
          accessibilityHint="上下轻扫切换小时，激活返回摘要"
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
          onAccessibilityAction={({ nativeEvent: { actionName } }) => {
            if (actionName === 'activate') select(null);
            else select(Math.min(hours.length - 1, Math.max(0, index + (actionName === 'increment' ? 1 : -1))));
          }}
          onStartShouldSetResponder={() => true}
          onResponderGrant={event => inspect(event.nativeEvent.locationX)}
          onResponderMove={event => inspect(event.nativeEvent.locationX)}
          onResponderRelease={() => select(null)}
          onResponderTerminationRequest={() => true}
          onResponderTerminate={() => select(null)}
        >
          <View pointerEvents="none">
            <Bars values={values} width={width} height={74} selected={selected === null && flat ? -1 : index} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 7 }}>
              {labels.map(label => <T key={label} role="axis">{label}</T>)}
            </View>
          </View>
        </View>
      ) : null}
      {!known ? <T role="note">暂无逐时降水概率。</T> : null}
      {known === 1 && !complete ? <T role="note">仅有一个时段的数据。</T> : null}
      {showChart ? <T role="caption" style={{ marginTop: 8 }}>
        {complete ? '每柱代表一小时，按住滑动查看。' : '空白时段暂无数据，按住滑动查看。'}
      </T> : null}
    </Panel>
  );
}
