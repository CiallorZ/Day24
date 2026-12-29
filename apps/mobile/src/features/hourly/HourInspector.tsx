import type { ReactNode } from 'react';
import { View } from 'react-native';

type Props = {
  label: string;
  reading?: string;
  count: number;
  index: number;
  select: (index: number | null) => void;
  inspect: (x: number) => void;
  children: ReactNode;
};

/** 气温和降水共用触摸与读屏操作，松手或取消手势后恢复摘要。 */
export function HourInspector({ label, reading, count, index, select, inspect, children }: Props) {
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: reading }}
      accessibilityHint="上下轻扫切换小时，激活返回摘要"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        if (actionName === 'activate') select(null);
        else if (actionName === 'increment') select(Math.min(count - 1, index + 1));
        else if (actionName === 'decrement') select(Math.max(0, index - 1));
      }}
      onStartShouldSetResponder={() => true}
      onResponderGrant={event => inspect(event.nativeEvent.locationX)}
      onResponderMove={event => inspect(event.nativeEvent.locationX)}
      onResponderRelease={() => select(null)}
      onResponderTerminationRequest={() => true}
      onResponderTerminate={() => select(null)}
    >
      <View pointerEvents="none">{children}</View>
    </View>
  );
}
